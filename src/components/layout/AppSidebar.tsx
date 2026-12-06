import { type ReactNode } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Bell, Circle, Eye, FolderGit2, GitBranch, Home, Plus, Search, Settings, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { useAppStore } from "../../stores/app-store";
import { useNoticeStore } from "../../stores/notice-store";
import { cn } from "../../lib/cn";
import { formatRelativeTime } from "../../lib/format";
import { openCommandPalette } from "../../lib/command-palette";
import { getShortcutBinding } from "../../lib/shortcuts";
import { Select } from "../ui";
import { RepositoryTabs } from "./RepositoryTabs";
import { SidebarSection } from "./sidebar/SidebarNav";
import { useSidebarSection } from "../../lib/sidebar-sections";

export function AppSidebar({ children }: { children?: ReactNode }) {
  const [currentSpaceExpanded, toggleCurrentSpace] = useSidebarSection("current-space");
  const [accountsExpanded, toggleAccounts] = useSidebarSection("accounts");
  const queryClient = useQueryClient();
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const openRepoPaths = useAppStore((s) => s.openRepoPaths);
  const setActiveRepoPath = useAppStore((s) => s.setActiveRepoPath);
  const setGlobalView = useAppStore((s) => s.setGlobalView);
  const route = useAppStore((s) => s.route);
  const activityPanelOpen = useAppStore((s) => s.activityPanelOpen);
  const setActivityPanelOpen = useAppStore((s) => s.setActivityPanelOpen);
  const toggleActivityPanel = useAppStore((s) => s.toggleActivityPanel);
  const operationTranscript = useNoticeStore((s) => s.operationTranscript);
  const setTranscriptOpen = useNoticeStore((s) => s.setTranscriptOpen);
  const initMutation = useMutation(gitMutations.initRepository(queryClient, setActiveRepoPath));
  const { data: identity } = useQuery(gitQueries.gitIdentity(activeRepoPath));
  const globalView = route.area === "global" ? route.view : "repo-hub";
  const displayName = identity?.effectiveName ?? "GitEye";
  const hasIdentity = Boolean(identity?.effectiveEmail);
  const displayEmail = hasIdentity ? (identity?.effectiveEmail ?? "") : "No identity configured";
  const initials =
    displayName
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "GE";

  const handleInitRepository = async () => {
    const selected = await open({ directory: true, multiple: false, title: "Choose folder for new Git repository" });
    if (selected && typeof selected === "string") {
      initMutation.mutate(selected);
    }
  };

  return (
    <>
      <aside className="giteye-sidebar flex min-h-0 shrink-0 flex-col !border-[var(--menu-line)] !bg-[var(--menu-surface)] text-[var(--menu-text)]">
        <div className="shrink-0 space-y-3 px-3 pb-2 pt-3">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search commands"
            title="Search commands"
            className="flex h-8 w-full items-center gap-2 rounded-md border border-[var(--menu-line)] bg-[var(--menu-hover)] px-2.5 text-left text-[12px] text-[var(--menu-muted)] hover:border-[var(--menu-selected-line)] focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)] max-[820px]:hidden"
          >
            <Search className="h-3.5 w-3.5 shrink-0 stroke-[1.5]" />
            <span className="min-w-0 flex-1 truncate">Search commands…</span>
            <kbd className="text-[10px]">{getShortcutBinding("command-palette").replace("Mod+", "⌘")}</kbd>
          </button>
          <SidebarSection
            title="Current space"
            expanded={currentSpaceExpanded}
            onToggle={toggleCurrentSpace}
          />
          {currentSpaceExpanded && (
            <Select
              ariaLabel="Active workspace"
              className="!min-h-8 !rounded-md !border-[var(--menu-line)] !bg-transparent !text-[var(--menu-text)]"
              value={activeRepoPath ?? ""}
              onValueChange={(value) => {
                if (value) setActiveRepoPath(value);
              }}
              placeholder={openRepoPaths.length > 0 ? "Select workspace" : "No workspace open"}
              options={openRepoPaths.map((repoPath) => ({
                value: repoPath,
                label: `${basename(repoPath)} · ${repoPath}`,
              }))}
            />
          )}
        </div>

        {!activeRepoPath ? (
          <nav aria-label="Global navigation" className="space-y-0.5 px-2 pb-2">
            <button
              type="button"
              onClick={() => setGlobalView("repo-hub")}
              aria-current={route.area === "global" && globalView === "repo-hub" ? "page" : undefined}
              className={cn("flex h-8 w-full items-center gap-2 rounded-md border px-2 text-left text-[12px] [&_svg]:stroke-[1.5]", route.area === "global" && globalView === "repo-hub" ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)]" : "border-transparent hover:bg-[var(--menu-hover)]")}
            >
              <Home className="h-4 w-4 text-[var(--menu-muted)]" />
              Repo Hub
            </button>
            <button
              type="button"
              onClick={() => setGlobalView("settings")}
              aria-current={route.area === "global" && globalView === "settings" ? "page" : undefined}
              className={cn("flex h-8 w-full items-center gap-2 rounded-md border px-2 text-left text-[12px] [&_svg]:stroke-[1.5]", route.area === "global" && globalView === "settings" ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)]" : "border-transparent hover:bg-[var(--menu-hover)]")}
            >
              <Settings className="h-4 w-4 text-[var(--menu-muted)]" />
              Settings
            </button>
            <button
              type="button"
              onClick={toggleActivityPanel}
              aria-expanded={activityPanelOpen}
              className={cn("flex h-8 w-full items-center gap-2 rounded-md border px-2 text-left text-[12px] [&_svg]:stroke-[1.5]", activityPanelOpen ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)]" : "border-transparent hover:bg-[var(--menu-hover)]")}
            >
              <Bell className="h-4 w-4 text-[var(--menu-muted)]" />
              Activity
              {operationTranscript.length > 0 && (
                <span className="ml-auto text-[10px] tabular-nums text-[var(--menu-muted)]">
                  {Math.min(operationTranscript.length, 99)}
                </span>
              )}
            </button>
          </nav>
        ) : null}

        {children ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
        ) : (
          <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            <div className="my-3 h-px bg-[var(--menu-line)]" />
            <SidebarSection
              title="Accounts"
              expanded={accountsExpanded}
              onToggle={toggleAccounts}
            />
            {accountsExpanded && (
              <div className="mt-2 space-y-2 px-2 text-[11px] leading-5 text-[var(--menu-muted)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="giteye-chip">
                  <GitBranch className="h-3 w-3" />
                  GitHub via gh
                </span>
              </div>
              <p>Authenticate with gh, then open a repository for provider features.</p>
              <button
                disabled
                className="giteye-btn giteye-btn-ghost giteye-btn-sm w-full cursor-not-allowed justify-start opacity-60"
                title="GitHub accounts are detected automatically when gh CLI is authenticated. GitLab and Bitbucket support is planned for a future release."
              >
                <Plus className="h-3.5 w-3.5" />
                Add Account
              </button>
              </div>
            )}
          </nav>
        )}

        <RepositoryTabs />

        <div className="shrink-0 space-y-2 border-t border-[var(--menu-line)] px-3 py-2">
          <button type="button" className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] text-[var(--menu-text)] hover:bg-[var(--menu-hover)]" onClick={() => void handleInitRepository()}>
            <Plus className="h-4 w-4 stroke-[1.5] text-[var(--menu-muted)]" />
            New repository
          </button>
          <div className="flex items-center gap-2.5 px-1">
            <span className="giteye-avatar h-8 w-8">{initials}</span>
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => setGlobalView("settings")}
              title={hasIdentity ? `${displayName} · ${displayEmail}` : "Configure your Git identity in Settings"}
            >
              <span className="block truncate text-xs font-semibold text-[var(--color-text-primary)]">{displayName}</span>
              <span className={cn("block truncate text-[11px]", hasIdentity ? "text-[var(--color-text-muted)]" : "text-[var(--color-accent)] underline-offset-2 hover:underline")}>
                {hasIdentity ? displayEmail : "Set up identity →"}
              </span>
            </button>
            <button
              type="button"
              className="giteye-topbar-btn h-7 w-7"
              onClick={() => setGlobalView("settings")}
              aria-label="Open settings"
              title="Settings"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {activityPanelOpen && (
        <aside aria-label="Activity" data-scenario="application-activity" className="flex w-[320px] max-w-[40vw] shrink-0 flex-col border-r border-[var(--menu-line)] bg-[var(--color-bg-secondary)]">
          <div className="flex min-h-[var(--size-panel-header)] items-center justify-between gap-2 border-b border-[var(--menu-line)] bg-[var(--menu-surface)] px-[var(--space-3)] py-[var(--space-table-cell)]">
            <h2 className="text-[13px] font-semibold text-[var(--menu-text)]">Activity <span className="ml-1 font-normal tabular-nums text-[var(--menu-muted)]">{operationTranscript.length}</span></h2>
            <button
              type="button"
              onClick={() => setActivityPanelOpen(false)}
              aria-label="Close activity"
              className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm text-[var(--menu-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
            {operationTranscript.length === 0 ? (
              <div className="rounded-md border border-[var(--color-border-muted)] p-[var(--space-3)]">
                <p className="text-sm font-medium text-[var(--color-text-primary)]">No operations logged</p>
                <p className="mt-1 text-xs leading-5 text-[var(--color-text-secondary)]">Git operations triggered while a repository is open will appear here.</p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--color-border-muted)]">
                {operationTranscript.slice(0, 20).map((entry) => (
                  <article key={entry.id} data-operation-status={entry.status} className="px-[var(--space-2)] py-[var(--space-3)]">
                    <div className="flex items-center gap-2">
                      <Circle
                        className={cn(
                          "h-2.5 w-2.5 shrink-0 fill-current",
                          entry.status === "success" && "text-[var(--color-success)]",
                          entry.status === "error" && "text-[var(--color-danger)]",
                          entry.status === "info" && "text-[var(--color-accent)]",
                        )}
                      />
                      <span className="truncate text-xs font-medium text-[var(--color-text-primary)]">{entry.title}</span>
                    </div>
                    <p className="mt-1 break-words text-[11px] leading-5 text-[var(--color-text-secondary)]">{entry.detail}</p>
                    {entry.recoveryHint && <p className="mt-1 border-l-2 border-[var(--color-accent)] pl-2 text-[11px] leading-5 text-[var(--color-text-secondary)]">{entry.recoveryHint}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-[var(--color-text-muted)]">
                      <span>{entry.status}</span>
                      <span>{formatRelativeTime(new Date(entry.createdAt).toISOString())}</span>
                      {entry.repoPath && <span className="truncate">{basename(entry.repoPath)}</span>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
          <footer className="border-t border-[var(--color-border-muted)] p-[var(--space-3)]">
            <button type="button" onClick={() => setTranscriptOpen(true)} className="giteye-btn giteye-btn-secondary giteye-btn-sm w-full">
              Open operation transcript
            </button>
            <p className="mt-2 text-[11px] leading-5 text-[var(--color-text-muted)]">Recent outcomes across repositories. {operationTranscript.length > 20 ? "Showing the latest 20." : "Streamed output lives in Command log."}</p>
          </footer>
        </aside>
      )}
    </>
  );
}

export function useAppChromeSlots() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const { data: repoInfo } = useQuery(gitQueries.repositoryInfo(activeRepoPath));
  const paletteKeys = getShortcutBinding("command-palette").replace("Mod+", "⌘");
  const setGlobalView = useAppStore((s) => s.setGlobalView);
  const activityPanelOpen = useAppStore((s) => s.activityPanelOpen);
  const setActivityPanelOpen = useAppStore((s) => s.setActivityPanelOpen);
  const toggleActivityPanel = useAppStore((s) => s.toggleActivityPanel);
  const operationTranscript = useNoticeStore((s) => s.operationTranscript);

  return {
    leading: (
      <>
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold"><Eye aria-hidden="true" className="h-5 w-5" />GitEye</span>
        {repoInfo && (
          <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold text-[var(--color-text-primary)]">
            <FolderGit2 className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
            <span className="max-w-[180px] truncate">{repoInfo.name}</span>
            <span className="text-[var(--color-text-muted)]">/</span>
            <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-muted)]" />
            <span className="max-w-[160px] truncate font-medium text-[var(--color-text-secondary)]">{repoInfo.currentBranch}</span>
          </span>
        )}
      </>
    ),
    trailing: (
      <>
        <button
          type="button"
          onClick={openCommandPalette}
          aria-label="Search commands"
          title="Search commands"
          className={cn("giteye-input giteye-command-search flex h-8 items-center gap-2 px-2.5 text-left text-[12px] text-[var(--color-text-muted)]", (!activeRepoPath || !sidebarCollapsed) && "min-[821px]:!hidden")}
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="giteye-command-search-label min-w-0 flex-1 truncate">Search commands…</span>
          <kbd className="giteye-command-search-label giteye-kbd">{paletteKeys}</kbd>
        </button>
        {activeRepoPath ? (
          <>
            <span className="mx-0.5 h-5 w-px bg-[var(--color-border-muted)]" aria-hidden="true" />
            <button
              type="button"
              className="giteye-topbar-btn giteye-chrome-nav-btn"
              onClick={() => {
                setActivityPanelOpen(false);
                setGlobalView("repo-hub");
              }}
              aria-label="Open Repo Hub"
              title="Repo Hub"
            >
              <Home className="h-4 w-4" />
              <span className="hidden xl:inline">Repo Hub</span>
            </button>
            <button
              type="button"
              className="giteye-topbar-btn giteye-chrome-nav-btn"
              onClick={() => {
                setActivityPanelOpen(false);
                setGlobalView("settings");
              }}
              aria-label="Open Settings"
              title="Settings"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden xl:inline">Settings</span>
            </button>
            <button
              type="button"
              className={cn(
                "giteye-topbar-btn giteye-chrome-nav-btn",
                activityPanelOpen && "bg-[var(--color-bg-selected-muted)] text-[var(--color-text-primary)]",
              )}
              onClick={toggleActivityPanel}
              aria-label="Toggle Activity"
              aria-expanded={activityPanelOpen}
              title="Activity"
            >
              <Bell className="h-4 w-4" />
              <span className="hidden xl:inline">Activity</span>
              {operationTranscript.length > 0 ? (
                <span className="giteye-chip h-4 min-w-4 justify-center px-1 text-[9px] text-[var(--color-accent)]">
                  {Math.min(operationTranscript.length, 99)}
                </span>
              ) : null}
            </button>
          </>
        ) : null}
      </>
    ),
  };
}


function basename(path: string) {
  const normalizedEnd = path.endsWith("/") ? path.length - 1 : path.length;
  const slashIndex = path.lastIndexOf("/", normalizedEnd - 1);
  return path.slice(slashIndex + 1, normalizedEnd);
}
