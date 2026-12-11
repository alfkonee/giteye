import { useEffect, useMemo, useRef } from "react";
import { useQueries } from "@tanstack/react-query";
import { Circle, Loader2, TerminalSquare, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { gitQueries } from "../../lib/git-data";
import { useAppStore } from "../../stores/app-store";
import { useJobStore } from "../../stores/job-store";
import { SidebarSection } from "./sidebar/SidebarNav";
import { useSidebarSection } from "../../lib/sidebar-sections";

export function RepositoryTabs({ collapsed = false }: { collapsed?: boolean }) {
  const [repositoriesExpanded, toggleRepositories] = useSidebarSection("repository-dock");
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const openRepoPaths = useAppStore((s) => s.openRepoPaths);
  const setActiveRepoPath = useAppStore((s) => s.setActiveRepoPath);
  const closeRepoPath = useAppStore((s) => s.closeRepoPath);
  const jobsById = useJobStore((s) => s.jobsById);
  const setCommandLogOpen = useJobStore((s) => s.setCommandLogOpen);
  const setRepoFilter = useJobStore((s) => s.setRepoFilter);
  const activeRepositoryRef = useRef<HTMLButtonElement>(null);
  const infoQueries = useQueries({
    queries: openRepoPaths.map((repoPath) => gitQueries.repositoryInfo(repoPath, repoPath === activeRepoPath)),
  });
  const runningJobsByRepo = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const job of Object.values(jobsById)) {
      if (job.status !== "queued" && job.status !== "running") continue;
      counts[job.repoPath] = (counts[job.repoPath] ?? 0) + 1;
    }
    return counts;
  }, [jobsById]);

  useEffect(() => {
    activeRepositoryRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeRepoPath, collapsed, repositoriesExpanded]);

  if (openRepoPaths.length === 0) {
    return null;
  }

  const openCommandLog = (repoPath: string) => {
    setRepoFilter(repoPath);
    setCommandLogOpen(true);
  };

  return (
    <nav
      aria-label="Open repositories"
      className={cn(
        "giteye-repository-dock mt-auto flex max-h-[min(24vh,10rem)] min-h-0 shrink flex-col border-t border-[var(--menu-line)] py-1",
        collapsed ? "w-full px-1" : "px-2",
      )}
    >
      {!collapsed && (
        <SidebarSection
          title="Open repositories"
          count={openRepoPaths.length}
          expanded={repositoriesExpanded}
          onToggle={toggleRepositories}
        />
      )}
      {(collapsed || repositoriesExpanded) && (
        <div className="min-h-0 space-y-0.5 overflow-y-auto overscroll-contain">
        {openRepoPaths.map((repoPath, index) => {
          const repoInfo = infoQueries[index]?.data;
          const repoName = repoInfo?.name ?? basename(repoPath);
          const branchName = repoInfo?.currentBranch;
          const isActive = activeRepoPath === repoPath;
          const runningJobCount = runningJobsByRepo[repoPath] ?? 0;
          const status = repoInfo
            ? `${isActive ? "" : "Last checked: "}${repoInfo.isClean ? "Clean" : "Dirty"}`
            : isActive ? "Loading status" : "Status not checked";
          const description = `${repoName} · ${repoPath}${branchName ? ` · ${branchName}` : ""} · ${status}`;

          return (
            <div
              key={repoPath}
              className={cn(
                "flex min-w-0 rounded-md border text-left text-xs transition-colors",
                collapsed ? "items-stretch" : "min-h-[var(--size-ref-row)] items-center",
                isActive
                  ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)] text-[var(--menu-text)]"
                  : "border-transparent text-[var(--menu-text)] hover:bg-[var(--menu-hover)]",
              )}
              title={description}
            >
              <button
                type="button"
                ref={isActive ? activeRepositoryRef : undefined}
                onClick={() => setActiveRepoPath(repoPath)}
                aria-current={isActive ? "page" : undefined}
                aria-label={`Switch to ${description}`}
                title={description}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)]",
                  collapsed ? "justify-center" : "h-6 px-1",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[var(--menu-hover)] text-[10px] font-medium uppercase text-[var(--menu-muted)]",
                    isActive && "text-[var(--menu-text)]",
                  )}
                >
                  {repoName.slice(0, 2)}
                  {repoInfo ? (
                    <Circle className={cn(
                      "absolute -bottom-0.5 -right-0.5 h-2 w-2 fill-current",
                      repoInfo.isClean ? "text-[var(--color-success)]" : "text-[var(--color-warning)]",
                    )} />
                  ) : null}
                </span>
                {!collapsed ? (
                  <span className="min-w-0 flex-1 truncate font-medium">{repoName}</span>
                ) : null}
              </button>
              <div className={cn("flex shrink-0 items-center", collapsed ? "flex-col" : "pr-0.5")}>
                <button
                  type="button"
                  onClick={() => openCommandLog(repoPath)}
                  aria-label={`Open command log for ${repoName} · ${repoPath}${runningJobCount > 0 ? ` · ${runningJobCount} running` : ""}`}
                  title={`Command log · ${repoPath}${runningJobCount > 0 ? ` · ${runningJobCount} running` : ""}`}
                  className={cn(
                    "flex items-center justify-center gap-0.5 rounded text-[9px] hover:bg-[var(--menu-hover)] focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)]",
                    collapsed ? "h-5 min-w-4" : "h-6 min-w-6 px-1",
                    runningJobCount > 0 ? "text-[var(--menu-text)]" : "text-[var(--menu-muted)]",
                  )}
                >
                  {runningJobCount > 0 ? <Loader2 className="h-3 w-3 animate-spin" /> : <TerminalSquare className="h-3 w-3" />}
                  {runningJobCount > 0 && !collapsed ? runningJobCount : null}
                </button>
                <button
                  type="button"
                  onClick={() => closeRepoPath(repoPath)}
                  aria-label={`Close ${repoName} · ${repoPath}`}
                  title={`Close ${repoPath}`}
                  className={cn(
                    "flex items-center justify-center rounded text-[var(--menu-muted)] hover:bg-[var(--menu-hover)] hover:text-[var(--menu-text)] focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)]",
                    collapsed ? "h-5 w-4" : "h-6 w-6",
                  )}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}
        </div>
      )}
    </nav>
  );
}

function basename(path: string) {
  const normalizedEnd = path.endsWith("/") ? path.length - 1 : path.length;
  const slashIndex = path.lastIndexOf("/", normalizedEnd - 1);
  return path.slice(slashIndex + 1, normalizedEnd);
}
