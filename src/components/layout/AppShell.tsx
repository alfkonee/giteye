import { Toolbar } from "./Toolbar";
import { Sidebar } from "./Sidebar";
import { PanelLayout } from "./PanelLayout";
import { AppChrome } from "./AppChrome";
import { useAppChromeSlots } from "./AppSidebar";
import { useAppStore } from "../../stores/app-store";
import { useConflictStore } from "../../stores/conflict-store";
import { useJobStore, isTerminalStatus } from "../../stores/job-store";
import { ErrorCallout } from "../common/ErrorCallout";
import { RepositoryOpenStatus } from "../common/NoticeCenter";
import { useQuery } from "@tanstack/react-query";
import { gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { Circle, GitBranch, TerminalSquare } from "lucide-react";
import type {
  OperationSnapshot,
  RepositoryParent,
  ViewType,
} from "../../types/git";
import { getViewDefinition } from "../../lib/view-registry";
import { cn } from "../../lib/cn";
import { operationName, operationStatus } from "../commit-history/commit-graph";

export function AppShell() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const activeView = useAppStore((s) => s.activeView);
  const { data: snapshot, error } = useQuery(
    gitQueries.repositorySnapshot(activeRepoPath),
  );
  const { data: operation } = useQuery(
    gitQueries.operationSummary(activeRepoPath, true),
  );
  const chrome = useAppChromeSlots();

  const repoInfo = snapshot?.repositoryInfo;
  const fallbackRepoName = activeRepoPath
    ? basename(activeRepoPath)
    : undefined;
  const repoName = repoInfo?.name ?? fallbackRepoName ?? "Repository";
  const chromeTitle = repoInfo?.currentBranch
    ? `GitEye · ${repoName} · ${repoInfo.currentBranch}`
    : `GitEye · ${repoName}`;

  return (
    <AppChrome
      title={chromeTitle}
      subtitle={viewLabel(activeView)}
      leading={chrome.leading}
      trailing={chrome.trailing}
    >
      <div className="giteye-workspace-frame relative flex h-full min-h-0 w-full">
        <Sidebar />
        <div className="giteye-workspace-paper flex min-h-0 min-w-0 flex-1 flex-col">
          <Toolbar
            repoName={repoInfo?.name ?? fallbackRepoName}
            currentBranch={repoInfo?.currentBranch}
            isClean={repoInfo?.isClean}
            submoduleParent={repoInfo?.submoduleParent ?? null}
          />
          {error ? (
            <div className="giteye-banner border-b border-[var(--color-border)] p-3">
              <ErrorCallout message={`Failed to load repository snapshot: ${formatAppError(error)}`} />
            </div>
          ) : null}
          <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
            <PanelLayout />
          </div>
          <StatusBar
            repoName={repoInfo?.name ?? fallbackRepoName}
            branchName={repoInfo?.currentBranch}
            ahead={repoInfo?.ahead ?? 0}
            behind={repoInfo?.behind ?? 0}
            isClean={repoInfo?.isClean}
            submoduleParent={repoInfo?.submoduleParent ?? null}
            activeView={activeView}
            operation={operation}
            onOpenOperation={() => {
              const state = useAppStore.getState();
              if (!state.activeRepoPath) return;
              if (state.activeView !== "workspace" && state.activeView !== "changes") {
                state.setActiveView("workspace");
              }
              useConflictStore.getState().open(state.activeRepoPath);
            }}
          />
        </div>
      </div>
    </AppChrome>
  );
}

function StatusBar({
  repoName,
  branchName,
  ahead,
  behind,
  isClean,
  activeView,
  operation,
  onOpenOperation,
  submoduleParent,
}: {
  repoName?: string;
  branchName?: string;
  ahead: number;
  behind: number;
  isClean?: boolean;
  activeView: ViewType;
  submoduleParent?: RepositoryParent | null;
  operation?: OperationSnapshot;
  onOpenOperation: () => void;
}) {
  return (
    <div className="giteye-statusbar flex shrink-0 items-center gap-1.5 overflow-hidden border-t border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-2 text-xs text-[var(--color-text-muted)]">
      <span className="min-w-0 max-w-[220px] truncate px-1">
        {repoName ?? "No repository"}
      </span>
      {branchName && (
        <span
          className="giteye-chip max-w-[240px] px-1.5 text-[10.5px]"
          data-tone="accent"
          title={branchName}
        >
          <GitBranch className="h-3 w-3 shrink-0" />
          <span className="truncate">{branchName}</span>
        </span>
      )}
      {(ahead > 0 || behind > 0) && (
        <span className="giteye-chip shrink-0 px-1.5 tabular-nums" title="Compared with the local upstream tracking reference">
          {ahead} ahead · {behind} behind
        </span>
      )}
      {submoduleParent ? (
        <span
          className="giteye-status-optional giteye-chip max-w-[280px] px-1.5 text-xs"
          data-tone="accent"
          title={`Submodule ${submoduleParent.submodulePath} of ${submoduleParent.path}`}
        >
          <span className="truncate">
            Submodule {submoduleParent.submodulePath} of {submoduleParent.name}
          </span>
        </span>
      ) : null}
      {isClean !== undefined && (
        <span
          className="giteye-chip px-1.5 text-[10.5px]"
          data-tone={isClean ? "success" : "warning"}
        >
          <Circle className="h-2 w-2 fill-current" />
          {isClean ? "Clean" : "Changes"}
        </span>
      )}
      {operation?.operation && operation.phase !== "idle" ? (
        <button
          type="button"
          onClick={onOpenOperation}
          aria-haspopup="dialog"
          className="giteye-chip shrink-0 px-1.5 text-[10.5px] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
          data-tone={operation.phase === "conflicted" ? "warning" : "accent"}
          title={`${operationName(operation.operation)} active · ${operationStatus(operation)} — open conflict resolver`}
          aria-label={`${operationName(operation.operation)} active · ${operationStatus(operation)} — open conflict resolver`}
        >
          <Circle className="h-2 w-2 fill-current" aria-hidden="true" />
          {operationName(operation.operation)} ·{" "}
          {operation.phase === "conflicted" ? "conflicts" : "ready"}
        </button>
      ) : null}
      <CommandLogStatusButton />
      <RepositoryOpenStatus />
      <span className="giteye-status-optional ml-auto truncate px-1 capitalize text-[var(--color-text-subtle)]">
        {getViewDefinition(activeView).label}
      </span>
    </div>
  );
}

/**
 * Status-bar entry point for the Quake console. Replaces the old floating
 * launcher pill; shows running-job pressure without covering the workspace.
 */
function CommandLogStatusButton() {
  const jobsById = useJobStore((state) => state.jobsById);
  const open = useJobStore((state) => state.commandLogOpen);
  const toggleCommandLog = useJobStore((state) => state.toggleCommandLog);
  const runningCount = Object.values(jobsById).filter(
    (job) => !isTerminalStatus(job.status),
  ).length;

  return (
    <button
      type="button"
      onClick={toggleCommandLog}
      aria-pressed={open}
      title="Command log console (`)"
      className={cn(
        "giteye-chip px-1.5 text-[10.5px] transition-colors hover:text-[var(--color-text-primary)]",
        open && "text-[var(--color-text-primary)]",
      )}
      data-tone={runningCount > 0 ? "accent" : undefined}
    >
      <TerminalSquare className="h-3 w-3 shrink-0" />
      <span>
        {runningCount > 0 ? `${runningCount} running` : "Command log"}
      </span>
      <kbd className="giteye-kbd ml-0.5">`</kbd>
    </button>
  );
}

function basename(path: string) {
  const normalizedEnd = path.endsWith("/") ? path.length - 1 : path.length;
  const slashIndex = path.lastIndexOf("/", normalizedEnd - 1);
  return path.slice(slashIndex + 1, normalizedEnd);
}

function viewLabel(view: ViewType) {
  return getViewDefinition(view).label;
}
