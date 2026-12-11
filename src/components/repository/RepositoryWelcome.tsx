import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Clock,
  Code2,
  FolderOpen,
  GitBranch,
  GitFork,
  History,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
  Star,
} from "lucide-react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { useAppStore } from "../../stores/app-store";
import { useNoticeStore } from "../../stores/notice-store";
import { cn } from "../../lib/cn";
import { useExclusiveMenu } from "../../lib/exclusive-menu";
import { formatRelativeTime } from "../../lib/format";
import { LoadingSpinner } from "../common/LoadingSpinner";
import { useAppDialog } from "../common/AppDialogProvider";
import { RepositoryOpenStatus } from "../common/NoticeCenter";
import { getShortcutBinding } from "../../lib/shortcuts";
import { AppChrome } from "../layout/AppChrome";
import { AppSidebar, useAppChromeSlots } from "../layout/AppSidebar";
import { SettingsPlaceholder } from "../settings/SettingsPlaceholder";
import { Input } from "../ui/Input";
import "./RepositoryWelcome.css";

type RepositoryCard = {
  name: string;
  path: string;
  lastOpenedAt?: string;
  favoritedAt?: string;
  parentPath?: string | null;
  parentName?: string | null;
  relationshipKind?: "submodule" | "worktree" | null;
  currentBranch?: string | null;
};

function groupRelatedRepositories<T extends RepositoryCard>(repositories: T[]) {
  const repositoriesByPath = new Map(repositories.map((repository) => [repository.path, repository]));
  const childrenByParent = new Map<string, T[]>();
  for (const repository of repositories) {
    if (!repository.parentPath) continue;
    const children = childrenByParent.get(repository.parentPath) ?? [];
    children.push(repository);
    childrenByParent.set(repository.parentPath, children);
  }

  const grouped: T[] = [];
  const included = new Set<string>();

  const appendRepository = (repository: T) => {
    if (included.has(repository.path)) return;
    grouped.push(repository);
    included.add(repository.path);
    for (const child of childrenByParent.get(repository.path) ?? []) {
      appendRepository(child);
    }
  };

  for (const repository of repositories) {
    if (repository.parentPath && repositoriesByPath.has(repository.parentPath)) continue;
    appendRepository(repository);
  }

  // Cyclic or malformed metadata should not make an entry disappear.
  for (const repository of repositories) {
    appendRepository(repository);
  }
  return grouped;
}

// Each repository needs both a snapshot and a remote list for hub insights.
const INSIGHT_BATCH_SIZE = 2;

export function RepositoryWelcome() {
  const [path, setPath] = useState("");
  const [repoSearch, setRepoSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const handledStalePathsRef = useRef(new Set<string>());
  const stalePromptBusyRef = useRef(false);
  const [showOpenPanel, setShowOpenPanel] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showAllFavorites, setShowAllFavorites] = useState(false);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const [insightLimit, setInsightLimit] = useState(INSIGHT_BATCH_SIZE);
  const [online, setOnline] = useState(() => navigator.onLine);
  const queryClient = useQueryClient();
  const dialog = useAppDialog();
  const setActiveRepoPath = useAppStore((s) => s.setActiveRepoPath);
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const route = useAppStore((s) => s.route);
  const globalView = route.area === "global" ? route.view : "repo-hub";
  const onHub = globalView === "repo-hub";
  const showInsights = onHub && insightsOpen;
  const openRepoPaths = useAppStore((s) => s.openRepoPaths);
  const operationTranscript = useNoticeStore((s) => s.operationTranscript);
  const openMutation = useMutation(gitMutations.openRepository(queryClient, setActiveRepoPath));
  const initMutation = useMutation(gitMutations.initRepository(queryClient, setActiveRepoPath));
  const cloneMutation = useMutation(gitMutations.cloneRepository());
  const { data: recents, isLoading: recentsLoading } = useQuery({ ...gitQueries.recentRepositories(), enabled: onHub });
  const { data: favorites, isLoading: favoritesLoading } = useQuery({ ...gitQueries.favoriteRepositories(), enabled: onHub });
  const favoriteMutation = useMutation(gitMutations.setRepositoryFavorite(queryClient));
  const removeRecentMutation = useMutation(gitMutations.removeRecentRepository(queryClient));
  const { data: activeRepoInfo } = useQuery(gitQueries.repositoryInfo(activeRepoPath));
  const { data: toolchain } = useQuery({ ...gitQueries.toolchainStatus(), enabled: onHub });
  const insightPaths = showInsights ? openRepoPaths.slice(0, insightLimit) : [];
  const openRepoInfos = useQueries({ queries: insightPaths.map((repoPath) => gitQueries.repositoryInfo(repoPath)) });
  const openRemotes = useQueries({ queries: insightPaths.map((repoPath) => gitQueries.remotes(repoPath)) });
  const batchSettled = openRepoInfos.every((query) => !query.isPending && !query.isFetching)
    && openRemotes.every((query) => !query.isPending && !query.isFetching);
  useEffect(() => {
    if (!showInsights) setInsightLimit(INSIGHT_BATCH_SIZE);
    else if (batchSettled && insightLimit < openRepoPaths.length) {
      setInsightLimit(insightLimit + INSIGHT_BATCH_SIZE);
    }
  }, [batchSettled, insightLimit, openRepoPaths.length, showInsights]);
  const allPathsRequested = insightPaths.length === openRepoPaths.length;
  const hubScrollerRef = useRef<HTMLDivElement | null>(null);
  const [showAllRecents, setShowAllRecents] = useState(false);
  const toggleShowAllRecents = () => {
    const collapsing = showAllRecents;
    setShowAllRecents(!showAllRecents);
    if (collapsing) {
      requestAnimationFrame(() => {
        if (hubScrollerRef.current) hubScrollerRef.current.scrollTop = 0;
      });
    }
  };

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const repoSearchLower = repoSearch.trim().toLowerCase();
  const allFavoritePaths = new Set((favorites ?? []).map((repo) => repo.path));
  const recentRepos = (recents ?? [])
    .filter((repo) => !allFavoritePaths.has(repo.path))
    .filter(
      (repo) => !repoSearchLower || repo.name.toLowerCase().includes(repoSearchLower) || repo.path.toLowerCase().includes(repoSearchLower),
    );
  const groupedRecentRepos = groupRelatedRepositories(recentRepos);
  const displayedRecentRepos = showAllRecents ? groupedRecentRepos : groupedRecentRepos.slice(0, 5);
  const favoriteRepos = groupRelatedRepositories((favorites ?? []).filter(
    (repo) => !repoSearchLower || repo.name.toLowerCase().includes(repoSearchLower) || repo.path.toLowerCase().includes(repoSearchLower),
  ));
  const favoritePaths = new Set(favoriteRepos.map((repo) => repo.path));
  const uncommittedCount = openRepoInfos.filter((result) => result.data && result.data.isClean === false).length;
  const totalRemotes = openRemotes.reduce((sum, result) => sum + (result.data?.length ?? 0), 0);
  const activityPaths = useMemo(
    () => showInsights ? (recents ?? []).filter((repo) => !repo.isStale).slice(0, 10).map((repo) => repo.path) : [],
    [recents, showInsights],
  );
  const { data: hubActivity } = useQuery(gitQueries.hubActivity(activityPaths));
  const commitsThisWeek = (hubActivity ?? []).reduce((sum, entry) => sum + entry.commitsThisWeek, 0);
  const hasRepositories = (recents?.length ?? 0) > 0 || (favorites?.length ?? 0) > 0;
  const repositoriesLoading = recentsLoading || favoritesLoading;

  const handleOpen = () => {
    const trimmed = path.trim();
    if (trimmed) {
      openMutation.mutate(trimmed);
    }
  };

  const handleBrowse = async () => {
    const selected = await open({ directory: true, multiple: false, title: "Open Git Repository" });
    if (selected && typeof selected === "string") {
      setPath(selected);
      openMutation.mutate(selected);
    }
  };

  const handleInitRepository = async () => {
    const confirmed = await dialog.confirm({
      title: "New repository",
      message: "Choose a folder to initialize with Git.",
      detail: "Existing files stay in place; Git creates a .git directory in the chosen folder.",
      confirmLabel: "Choose folder",
    });
    if (!confirmed) return;
    const selected = await open({ directory: true, multiple: false, title: "Choose folder for new Git repository" });
    if (selected && typeof selected === "string") {
      setPath(selected);
      initMutation.mutate(selected);
    }
  };

  const handleCloneRepository = async () => {
    const url = await dialog.prompt({
      title: "Clone repository · 1 of 2",
      message: "Enter the remote address. HTTPS and SSH URLs are supported.",
      inputLabel: "Repository URL",
      placeholder: "https://host/owner/repository.git",
      detail: "SSH uses your local key and agent. HTTPS uses your configured Git credentials.",
      allowEmpty: false,
      confirmLabel: "Choose destination",
    });
    if (!url?.trim()) return;

    const destination = await dialog.prompt({
      title: "Clone repository · 2 of 2",
      message: "Choose where to save the local copy. The destination must be empty or not yet exist.",
      inputLabel: "Destination path",
      detail: `Remote: ${url.trim()}`,
      allowEmpty: false,
      confirmLabel: "Clone",
    });
    if (!destination?.trim()) return;

    cloneMutation.mutate({ url: url.trim(), destination: destination.trim() });
  };

  const handleSetFavorite = (repo: RepositoryCard, favorite: boolean) => {
    favoriteMutation.mutate({ repoPath: repo.path, name: repo.name, favorite });
  };

  const actionPending = openMutation.isPending || initMutation.isPending || cloneMutation.isPending;
  const actionError = openMutation.error ?? initMutation.error ?? cloneMutation.error;

  useEffect(() => {
    if (globalView !== "repo-hub") return;
    // A removal round invalidates `recents` after every entry, re-running this effect
    // with a shrinking stale list; without this guard each round would re-prompt.
    if (stalePromptBusyRef.current) return;

    const currentStalePaths = new Set((recents ?? []).filter((repo) => repo.isStale).map((repo) => repo.path));
    for (const handledPath of handledStalePathsRef.current) {
      // Let an entry prompt again if it goes stale after being removed or dismissed.
      if (!currentStalePaths.has(handledPath)) handledStalePathsRef.current.delete(handledPath);
    }

    const staleRepositories = (recents ?? []).filter(
      (repo) => repo.isStale && !handledStalePathsRef.current.has(repo.path),
    );
    if (staleRepositories.length === 0) return;

    for (const repository of staleRepositories) {
      handledStalePathsRef.current.add(repository.path);
    }
    const preview = staleRepositories.slice(0, 5).map((repo) => `• ${repo.name}: ${repo.path}`).join("\n");
    const remaining = staleRepositories.length > 5 ? `\n…and ${staleRepositories.length - 5} more` : "";
    stalePromptBusyRef.current = true;
    void (async () => {
      try {
        const confirmed = await dialog.confirm({
          title: "Remove stale recent repositories?",
          message: `These ${staleRepositories.length} recent ${staleRepositories.length === 1 ? "repository folder no longer exists" : "repository folders no longer exist"} at their saved paths:\n\n${preview}${remaining}`,
          detail: "Only saved Recents entries will be removed. No files or repository history will be deleted.",
          confirmLabel: "Remove entries",
          cancelLabel: "Keep entries",
          tone: "warning",
        });
        if (!confirmed) return;
        for (const repository of staleRepositories) {
          await removeRecentMutation.mutateAsync(repository.path);
        }
      } finally {
        stalePromptBusyRef.current = false;
      }
    })();
  }, [dialog, globalView, recents, removeRecentMutation]);
  const paletteKeys = getShortcutBinding("command-palette").replace("Mod+", "⌘");
  const errorCount = operationTranscript.filter((entry) => entry.status === "error").length;

  const chrome = useAppChromeSlots();

  return (
    <AppChrome
      title={globalView === "settings" ? "GitEye · Settings" : "GitEye · Repo Hub"}
      subtitle={globalView === "settings" ? "Application preferences" : "No repository open"}
      leading={chrome.leading}
      trailing={chrome.trailing}
    >
      <div className="giteye-workspace-frame relative flex h-full min-h-0 w-full overflow-hidden">
        <AppSidebar />

        <main className="giteye-workspace-paper flex min-w-0 flex-1 flex-col">
          <div ref={hubScrollerRef} className="min-h-0 flex-1 overflow-y-auto">
            {globalView === "settings" ? (
              <SettingsPlaceholder />
            ) : (
              <div className="giteye-repository-hub mx-auto flex max-w-[1160px] flex-col">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h1 className="text-lg font-semibold leading-tight tracking-[-0.02em] text-[var(--color-text-primary)]">
                      Your repositories
                    </h1>
                    <p className="mt-1 text-[12.5px] text-[var(--color-text-muted)]">
                      {hasRepositories ? "Pick up where you left off." : "Your local workspaces, in one place."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowOpenPanel((visible) => !visible)}
                      aria-expanded={showOpenPanel}
                      aria-controls="hub-open-repository"
                      disabled={actionPending}
                      className="giteye-btn giteye-btn-secondary"
                    >
                      <FolderOpen className="h-4 w-4" />
                      Open folder
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleInitRepository()}
                      disabled={actionPending}
                      className="giteye-btn giteye-btn-secondary disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Plus className="h-4 w-4" />
                      {initMutation.isPending ? "Creating…" : "New repo"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCloneRepository()}
                      disabled={actionPending}
                      className="giteye-btn giteye-btn-primary disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <GitFork className="h-4 w-4" />
                      {cloneMutation.isPending ? "Cloning…" : "Clone"}
                    </button>
                  </div>
                </div>
                <details className="giteye-hub-guidance">
                  <summary>First repository? Choose how to begin</summary>
                  <dl className="giteye-hub-guidance-choices">
                    <div><dt>Open folder</dt><dd>Use an existing local Git repository, linked worktree, or submodule. Opening does not clone or initialize it.</dd></div>
                    <div><dt>New repo</dt><dd>Initialize Git in a folder you choose. Existing files stay in place.</dd></div>
                    <div><dt>Clone</dt><dd>Download a remote repository into an empty or new local destination using your existing Git credentials.</dd></div>
                  </dl>
                </details>

                {!repositoriesLoading && !hasRepositories && (
                  <section className="giteye-hub-first-repository giteye-card" aria-labelledby="hub-first-repository-title">
                    <GitBranch className="h-8 w-8 text-[var(--color-accent)]" aria-hidden="true" />
                    <h2 id="hub-first-repository-title" className="text-base font-medium text-[var(--color-text-primary)]">Bring your first repository into focus</h2>
                    <p className="text-xs text-[var(--color-text-secondary)]">Open an existing folder, start a project, or clone a remote.</p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button type="button" className="giteye-btn giteye-btn-primary" disabled={actionPending} onClick={() => setShowOpenPanel(true)}>Open folder</button>
                      <button type="button" className="giteye-btn giteye-btn-secondary" disabled={actionPending} onClick={() => void handleInitRepository()}>New repository</button>
                      <button type="button" className="giteye-btn giteye-btn-secondary" disabled={actionPending} onClick={() => void handleCloneRepository()}>Clone remote</button>
                    </div>
                  </section>
                )}

                {showOpenPanel && (
                  <section id="hub-open-repository" className="giteye-hub-open-panel giteye-card" aria-labelledby="hub-open-title">
                    <h2 id="hub-open-title" className="text-sm font-medium text-[var(--color-text-primary)]">Open a repository</h2>
                    <p className="text-xs text-[var(--color-text-secondary)]">Use a local Git folder, linked worktree, or submodule.</p>
                    <label htmlFor="hub-repository-path" className="text-xs text-[var(--color-text-secondary)]">Repository path</label>
                    <div className="flex flex-wrap gap-2">
                      <div className="relative min-w-0 flex-1">
                        <Input
                          id="hub-repository-path"
                          autoFocus
                          value={path}
                          onChange={(event) => setPath(event.target.value)}
                          onKeyDown={(event) => event.key === "Enter" && !actionPending && handleOpen()}
                          placeholder="/path/to/git/repository"
                          leadingIcon={<Search className="h-4 w-4" />}
                          className="h-9 w-full"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleBrowse()}
                        className="giteye-btn giteye-btn-secondary shrink-0"
                        disabled={actionPending}
                        aria-label="Browse for repository folder"
                      >
                        <FolderOpen className="h-4 w-4" />
                        Browse
                      </button>
                      <button
                        type="button"
                        onClick={handleOpen}
                        disabled={!path.trim() || actionPending}
                        className="giteye-btn giteye-btn-primary shrink-0 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Open
                      </button>
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)]">Press Enter to open. Not a Git repository yet? Choose New repo instead.</p>
                  </section>
                )}
                {actionError && <p role="alert" className="text-xs text-[var(--color-danger)]">{formatAppError(actionError)}</p>}

                {(repositoriesLoading || hasRepositories) && <>

                <div className="flex items-center gap-2 border-b border-[var(--color-border-muted)] pb-4">
                  <Input
                    ref={searchInputRef}
                    value={repoSearch}
                    onChange={(event) => setRepoSearch(event.target.value)}
                    aria-label="Search repositories by name or path"
                    placeholder="Search repositories by name or path…"
                    leadingIcon={<Search className="h-4 w-4" />}
                    containerClassName="h-9 min-w-0 flex-1"
                    className="h-9 w-full"
                  />
                  {repoSearch && <button type="button" className="giteye-btn giteye-btn-ghost" onClick={() => { setRepoSearch(""); searchInputRef.current?.focus(); }}>Clear</button>}
                  <div className="giteye-segmented shrink-0" role="group" aria-label="Repository layout">
                    <button
                      type="button"
                      data-state={viewMode === "grid" ? "active" : undefined}
                      onClick={() => setViewMode("grid")}
                      aria-label="Card view"
                      aria-pressed={viewMode === "grid"}
                      title="Card view"
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      data-state={viewMode === "list" ? "active" : undefined}
                      onClick={() => setViewMode("list")}
                      aria-label="List view"
                      aria-pressed={viewMode === "list"}
                      title="List view"
                    >
                      <List className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="giteye-section-title">
                      <Star className="h-4 w-4 text-[var(--color-star)]" />
                      Favorites <span className="giteye-hub-count">{favoriteRepos.length}</span>
                    </h2>
                    {viewMode === "grid" && favoriteRepos.length > 3 && (
                      <button
                        type="button"
                        className="giteye-link"
                        onClick={() => setShowAllFavorites((visible) => !visible)}
                      >
                        {showAllFavorites ? "Show fewer favorites" : "View all favorites"}
                      </button>
                    )}
                  </div>
                  {favoritesLoading ? (
                    <div className="flex h-40 items-center justify-center">
                      <LoadingSpinner size="sm" />
                    </div>
                  ) : favoriteRepos.length === 0 ? (
                    <div className="giteye-card flex h-40 flex-col items-center justify-center px-5 text-center">
                      <Star className="mb-2 h-6 w-6 text-[var(--color-text-muted)]" />
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">{repoSearchLower ? "No matching favorites" : "No favorites yet"}</p>
                      <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{repoSearchLower ? "Try another repository name or path." : "Star a repository to pin it here."}</p>
                    </div>
                  ) : viewMode === "grid" ? (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                      {(showAllFavorites ? favoriteRepos : favoriteRepos.slice(0, 3)).map((repo) => (
                        <FavoriteCard key={repo.path} repo={repo} onOpen={(repoPath) => openMutation.mutate(repoPath)} onSetFavorite={handleSetFavorite} />
                      ))}
                    </div>
                  ) : (
                    <div className="giteye-card divide-y divide-[var(--color-border-muted)]">
                      {favoriteRepos.map((repo) => (
                        <FavoriteRow key={repo.path} repo={repo} onOpen={(repoPath) => openMutation.mutate(repoPath)} onSetFavorite={handleSetFavorite} />
                      ))}
                    </div>
                  )}
                </section>

                <section>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="giteye-section-title">
                      <History className="h-4 w-4 text-[var(--color-text-muted)]" />
                      Recently opened <span className="giteye-hub-count">{recentRepos.length}{repoSearchLower ? " matches" : ""}</span>
                    </h2>
                    <span className="flex items-center gap-3 text-[11px] text-[var(--color-text-muted)]">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full border-2 border-[var(--color-success)]" />
                        {openRepoPaths.length} Active
                      </span>
                      {showInsights && <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full border-2 border-[var(--color-star)]" />
                        {allPathsRequested && openRepoInfos.every((result) => result.isSuccess) ? uncommittedCount : "—"} Uncommitted
                      </span>}
                    </span>
                  </div>
                  <div className="giteye-card divide-y divide-[var(--color-border-muted)]">
                    {recentsLoading ? (
                      <div className="flex h-40 items-center justify-center">
                        <LoadingSpinner size="sm" />
                      </div>
                    ) : displayedRecentRepos.length === 0 ? (
                      <div className="flex h-40 flex-col items-center justify-center px-5 text-center">
                        <GitBranch className="mb-2 h-6 w-6 text-[var(--color-text-muted)]" />
                        <p className="text-sm font-medium text-[var(--color-text-primary)]">{repoSearchLower ? "No matching recent repositories" : "No recent repositories"}</p>
                        <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{repoSearchLower ? "Try another repository name or path." : "Open a local Git repository to see it here."}</p>
                      </div>
                    ) : (
                      displayedRecentRepos.map((repo) => (
                        <RecentRow
                          key={repo.path}
                          repo={repo}
                          isFavorite={favoritePaths.has(repo.path) || allFavoritePaths.has(repo.path)}
                          onOpen={(repoPath) => openMutation.mutate(repoPath)}
                          onSetFavorite={handleSetFavorite}
                          onRemoveRecent={(repoPath) => removeRecentMutation.mutate(repoPath)}
                        />
                      ))
                    )}
                  </div>
                  {groupedRecentRepos.length > 5 && (
                    <div className="mt-4 flex justify-center">
                      <button
                        type="button"
                        className="giteye-link text-[var(--color-text-secondary)]"
                        onClick={toggleShowAllRecents}
                      >
                        {showAllRecents ? "Show fewer repositories" : "Show more repositories"}
                      </button>
                    </div>
                  )}
                </section>

                </>}

                {hasRepositories && <>
                <div className="h-px bg-[var(--color-border-muted)]" />

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="giteye-stat-card">
                    <span className="giteye-icon-tile" data-tone="accent">
                      <Code2 className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-[var(--color-text-primary)]">System Health</span>
                      <span className="giteye-mono block truncate text-[11px] text-[var(--color-text-muted)]">
                        {toolchain ? (toolchain.git.installed ? `Git v${(toolchain.git.version ?? "").replace(/^git version\s+/i, "") || "unknown"} installed` : "Git not installed") : "Checking Git…"}
                      </span>
                    </span>
                  </div>
                  {!showInsights && (
                    <button type="button" className="giteye-stat-card text-left" aria-expanded={false}
                      onClick={() => setInsightsOpen(true)}>
                      <History className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                      <span><strong className="block text-[13px]">Show repository insights</strong>
                        <span className="text-[11px] text-[var(--color-text-muted)]">Check uncommitted work, remotes, and weekly activity</span>
                      </span>
                    </button>
                  )}
                  {showInsights && <>
                  <div className="giteye-stat-card">
                    <span className="giteye-icon-tile">
                      <GitFork className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-[var(--color-text-primary)]">Active Remotes</span>
                      <span className="giteye-mono block truncate text-[11px] text-[var(--color-text-muted)]">
                        {allPathsRequested && openRemotes.every((result) => result.isSuccess) ? totalRemotes : "—"} Total Connections
                      </span>
                    </span>
                  </div>
                  <div className="giteye-stat-card">
                    <span className="giteye-icon-tile">
                      <History className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-[var(--color-text-primary)]">Commit Activity</span>
                      <span className="giteye-mono block truncate text-[11px] text-[var(--color-text-muted)]">
                        {activityPaths.length && !hubActivity ? "—" : commitsThisWeek} commits this week
                      </span>
                    </span>
                  </div>
                  </>}
                </div>
                {showInsights && <button type="button" aria-expanded={true} className="giteye-link self-end" onClick={() => setInsightsOpen(false)}>Hide repository insights</button>}
                </>}
              </div>
            )}
          </div>

          <footer className="giteye-statusbar flex shrink-0 items-center justify-between gap-3 border-t border-[var(--color-border-muted)] px-4 text-[11px] text-[var(--color-text-muted)]">
            <span className="flex min-w-0 items-center gap-2">
              <GitBranch className="h-3.5 w-3.5 shrink-0" />
              {activeRepoInfo ? (
                <>
                  <span className="giteye-mono truncate text-[var(--color-text-secondary)]">{activeRepoInfo.currentBranch}</span>
                  {(activeRepoInfo.ahead > 0 || activeRepoInfo.behind > 0) && (
                    <span className="giteye-mono shrink-0">↑{activeRepoInfo.ahead} ↓{activeRepoInfo.behind}</span>
                  )}
                </>
              ) : (
                <span className="truncate">No repository open</span>
              )}
            </span>
            <RepositoryOpenStatus />
            <span className="flex shrink-0 items-center gap-3">
              {activeRepoInfo && (
                <span className="giteye-chip" data-tone={activeRepoInfo.isClean ? "success" : "warning"}>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {activeRepoInfo.isClean ? "Synced" : "Uncommitted"}
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <span className={cn("h-2 w-2 rounded-full", online ? "bg-[var(--color-success)]" : "bg-[var(--color-danger)]")} />
                {online ? "Online" : "Offline"}
              </span>
              {errorCount > 0 && (
                <span className="giteye-chip" data-tone="danger">
                  {errorCount} {errorCount === 1 ? "error" : "errors"}
                </span>
              )}
              <span className="giteye-hub-footer-shortcuts hidden items-center gap-3 lg:flex">
                <Shortcut keys={paletteKeys} label="Search" />
                <Shortcut keys={getShortcutBinding("toggle-command-log").replace("Mod+", "⌘")} label="Command log" />
              </span>
            </span>
          </footer>
        </main>
      </div>
    </AppChrome>
  );
}

function FavoriteCard({
  repo,
  onOpen,
  onSetFavorite,
}: {
  repo: RepositoryCard;
  onOpen: (path: string) => void;
  onSetFavorite: (repo: RepositoryCard, favorite: boolean) => void;
}) {
  const timestamp = repo.lastOpenedAt ?? repo.favoritedAt;
  return (
    <article className="giteye-card giteye-hub-favorite relative">
      <button type="button" onClick={() => onOpen(repo.path)} className="block w-full text-left" title={repo.path}>
        <span className="giteye-hub-favorite-body block">
          <span className="block truncate text-[15px] font-semibold text-[var(--color-text-primary)]">
            {repo.parentName ? `${repo.parentName} / ${repo.name}` : repo.name}
          </span>
          <span className="giteye-mono mt-0.5 block truncate text-[11px] text-[var(--color-text-muted)]">{repo.path}</span>
          <RepositoryRelationship repo={repo} />
          <span className="mt-3 flex items-center justify-between border-t border-[var(--color-border-muted)] pt-2.5 text-[11px] text-[var(--color-text-muted)]">
            <span className="giteye-mono flex min-w-0 items-center gap-1.5 text-[var(--color-accent)]">
              <GitBranch className="h-3 w-3 shrink-0" />
              <span className="truncate">{repo.currentBranch ?? "—"}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Clock className="h-3 w-3" />
              {timestamp ? formatRelativeTime(timestamp) : "—"}
            </span>
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Remove ${repo.name} from favorites`}
        title="Remove from favorites"
        onClick={() => onSetFavorite(repo, false)}
        className="giteye-hub-favorite-star absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-[var(--color-star)] hover:bg-[var(--color-bg-hover)]"
      >
        <Star className="h-3.5 w-3.5 fill-current" />
      </button>
    </article>
  );
}

function FavoriteRow({
  repo,
  onOpen,
  onSetFavorite,
}: {
  repo: RepositoryCard;
  onOpen: (path: string) => void;
  onSetFavorite: (repo: RepositoryCard, favorite: boolean) => void;
}) {
  return (
    <div className="giteye-hub-row group flex items-center gap-3 hover:bg-[var(--color-bg-hover)]">
      <button type="button" onClick={() => onOpen(repo.path)} className="flex min-w-0 flex-1 items-center gap-3 text-left" title={repo.path}>
        <span className="giteye-icon-tile" data-tone="star">
          <Star className="h-4 w-4 fill-current" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-[var(--color-text-primary)]">
            {repo.parentName ? `${repo.parentName} / ${repo.name}` : repo.name}
          </span>
          <span className="giteye-mono block truncate text-[11px] text-[var(--color-text-muted)]">{repo.path}</span>
          <RepositoryRelationship repo={repo} />
        </span>
      </button>
      <span className="giteye-mono hidden w-40 shrink-0 items-center gap-1.5 text-[11.5px] text-[var(--color-text-secondary)] sm:flex">
        <GitBranch className="h-3 w-3 shrink-0" />
        <span className="truncate">{repo.currentBranch ?? "—"}</span>
      </span>
      <span className="hidden shrink-0 text-[11px] text-[var(--color-text-muted)] md:block">{repo.lastOpenedAt ? formatRelativeTime(repo.lastOpenedAt) : "—"}</span>
      <button
        type="button"
        aria-label={`Remove ${repo.name} from favorites`}
        title="Remove from favorites"
        onClick={() => onSetFavorite(repo, false)}
        className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm text-[var(--color-star)]"
      >
        <Star className="h-4 w-4 fill-current" />
      </button>
    </div>
  );
}

function RecentRow({
  repo,
  isFavorite,
  onOpen,
  onSetFavorite,
  onRemoveRecent,
}: {
  repo: RepositoryCard;
  isFavorite: boolean;
  onOpen: (path: string) => void;
  onSetFavorite: (repo: RepositoryCard, favorite: boolean) => void;
  onRemoveRecent: (path: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null);
  useExclusiveMenu(menuOpen, () => setMenuOpen(false));

  // The recents list clips overflow, so the menu renders in a portal and is
  // placed against the viewport: below the trigger, or above it near the bottom.
  useLayoutEffect(() => {
    if (!menuOpen) {
      setMenuPosition(null);
      return;
    }
    const updatePosition = () => {
      const anchor = menuButtonRef.current?.getBoundingClientRect();
      const menu = menuRef.current?.getBoundingClientRect();
      if (!anchor || !menu) return;
      const below = anchor.bottom + 4;
      const top = below + menu.height + 8 <= window.innerHeight ? below : anchor.top - menu.height - 4;
      setMenuPosition({
        left: Math.max(8, Math.min(anchor.right - menu.width, window.innerWidth - menu.width - 8)),
        top: Math.max(8, top),
      });
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [menuOpen]);
  const menuPlaced = menuPosition !== null;
  useLayoutEffect(() => {
    if (menuOpen && menuPlaced) menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [menuOpen, menuPlaced]);

  return (
    <div className="giteye-hub-row group relative flex items-center gap-3 hover:bg-[var(--color-bg-hover)]">
      <button type="button" onClick={() => onOpen(repo.path)} className="flex min-w-0 flex-1 items-center gap-3 text-left" title={repo.path}>
        <span className="giteye-icon-tile">
          <FolderOpen className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[var(--color-text-primary)]">
            <span className="truncate">{repo.parentName ? `${repo.parentName} / ${repo.name}` : repo.name}</span>
            {isFavorite && <Star className="h-3.5 w-3.5 shrink-0 fill-current text-[var(--color-star)]" />}
          </span>
          <span className="giteye-mono block truncate text-[11px] text-[var(--color-text-muted)]">{repo.path}</span>
          <RepositoryRelationship repo={repo} />
        </span>
      </button>
      <span className="hidden w-44 shrink-0 flex-col items-end sm:flex">
        <span className="giteye-mono flex max-w-full items-center gap-1.5 text-[11.5px] text-[var(--color-text-secondary)]">
          <GitBranch className="h-3 w-3 shrink-0" />
          <span className="truncate">{repo.currentBranch ?? "—"}</span>
        </span>
        <span className="text-[10px] text-[var(--color-text-muted)]">Active branch</span>
      </span>
      <span className="hidden w-28 shrink-0 flex-col items-end md:flex">
        <span className="text-[11.5px] text-[var(--color-text-secondary)]">
          {repo.lastOpenedAt ? formatRelativeTime(repo.lastOpenedAt) : "—"}
        </span>
        <span className="text-[10px] text-[var(--color-text-muted)]">Last opened</span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={isFavorite ? `Remove ${repo.name} from favorites` : `Add ${repo.name} to favorites`}
          title={isFavorite ? "Remove from favorites" : "Add to favorites"}
          onClick={() => onSetFavorite(repo, !isFavorite)}
          className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm text-[var(--color-text-muted)] hover:text-[var(--color-star)]"
        >
          <Star className={cn("h-4 w-4", isFavorite && "fill-current text-[var(--color-star)]")} />
        </button>
        <button
          ref={menuButtonRef}
          type="button"
          aria-label={`More actions for ${repo.name}`}
          title="More actions"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((visible) => !visible)}
          className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm text-[var(--color-text-muted)] opacity-70 hover:text-[var(--color-text-primary)] focus-visible:opacity-100 group-hover:opacity-100"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
        {menuOpen &&
          createPortal(
            <div className="fixed inset-0 z-[120]" role="presentation" onMouseDown={() => setMenuOpen(false)}>
              <div
                ref={menuRef}
                role="menu"
                aria-label={`Actions for ${repo.name}`}
                className="giteye-context-menu fixed w-56"
                style={menuPosition ?? { left: 0, top: 0, visibility: "hidden" }}
                onMouseDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
                  const index = items.indexOf(document.activeElement as HTMLButtonElement);
                  const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
                  items[next]?.focus();
                }}
              >
                <div className="px-3 py-2 text-[11px] text-[var(--menu-muted)]">Repository actions</div>
                <button type="button" role="menuitem" className="giteye-menu-item w-full text-left" onClick={() => { setMenuOpen(false); onOpen(repo.path); }}>Open repository</button>
                <button type="button" role="menuitem" className="giteye-menu-item w-full text-left" onClick={() => { setMenuOpen(false); onSetFavorite(repo, !isFavorite); }}>{isFavorite ? "Remove from favorites" : "Add to favorites"}</button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void navigator.clipboard.writeText(repo.path);
                  }}
                  className="giteye-menu-item w-full text-left"
                >
                  Copy Path
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onRemoveRecent(repo.path);
                  }}
                  className="giteye-menu-item w-full text-left text-[var(--menu-danger)]"
                >
                  Remove from Recents
                </button>
              </div>
            </div>,
            document.body,
          )}
      </span>
    </div>
  );
}

function RepositoryRelationship({ repo }: { repo: RepositoryCard }) {
  return (
    <span className="giteye-hub-relationship block text-[11px] text-[var(--color-text-muted)]">
      {repo.relationshipKind
        ? `${repo.relationshipKind === "submodule" ? "Submodule" : "Worktree"}${repo.parentName ? ` · ${repo.parentName}` : ""}`
        : repo.parentName ? `Related to ${repo.parentName}` : "Root repository"}
    </span>
  );
}


function Shortcut({ keys, label }: { keys: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <kbd className="giteye-kbd">{keys}</kbd>
      {label}
    </span>
  );
}

