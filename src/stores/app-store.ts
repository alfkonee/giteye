import { create } from "zustand";
import type {
  AppRoute,
  DiffMode,
  Theme,
  GitRefSelection,
  GlobalViewType,
  RepositorySessionState,
  SelectedEntityState,
  ViewType,
  HistoryFocusSelection,
} from "../types/git";
import { isWorkingTreeSelection } from "../lib/working-tree-node";

const DEFAULT_REPOSITORY_VIEW: ViewType = "workspace";

function createSelectedState(repoPath: string | null): SelectedEntityState {
  return {
    repositoryPath: repoPath,
    branchName: null,
    commitHash: null,
    commitRange: [],
    filePath: null,
    commitFilePath: null,
    fileStaged: false,
    pullRequestId: null,
    stackId: null,
    worktreePath: null,
    submodulePath: null,
    conflictPath: null,
  };
}

function createRepositorySession(
  repoPath: string,
  activeView: ViewType = DEFAULT_REPOSITORY_VIEW,
): RepositorySessionState {
  return {
    repoPath,
    activeView,
    selected: createSelectedState(repoPath),
  };
}

function normalizeRepositorySession(
  session: RepositorySessionState,
  repoPath: string,
): RepositorySessionState {
  return {
    repoPath,
    activeView: session.activeView ?? DEFAULT_REPOSITORY_VIEW,
    selected: {
      ...createSelectedState(repoPath),
      ...session.selected,
      repositoryPath: repoPath,
    },
  };
}

export interface AppStore {
  // Open repository sessions
  activeRepoPath: string | null;
  openRepoPaths: string[];
  repoSessions: Record<string, RepositorySessionState>;
  setActiveRepoPath: (path: string | null) => void;
  closeRepoPath: (path: string) => void;
  route: AppRoute;
  setGlobalView: (view: GlobalViewType) => void;
  openGlobalSecuritySettings: () => void;
  selected: SelectedEntityState;

  selectedBranchName: string | null;
  setSelectedBranchName: (name: string | null) => void;
  pendingAdvancedBranchName: string | null;
  setPendingAdvancedBranchName: (name: string | null) => void;

  selectedCommitHash: string | null;
  setSelectedCommitHash: (hash: string | null) => void;
  selectedCommitRange: string[];
  setSelectedCommitRange: (hashes: string[]) => void;
  selectedCommitFilePath: string | null;
  setSelectedCommitFilePath: (path: string | null) => void;
  selectedGitRef: GitRefSelection | null;
  setSelectedGitRef: (selection: GitRefSelection | null) => void;
  historyFocus: HistoryFocusSelection | null;
  setHistoryFocus: (focus: HistoryFocusSelection | null) => void;

  selectedFilePath: string | null;
  selectedFileStaged: boolean;
  setSelectedFile: (path: string | null, staged: boolean) => void;

  selectedPullRequestId: string | null;
  setSelectedPullRequestId: (id: string | null) => void;

  selectedStackId: string | null;
  setSelectedStackId: (id: string | null) => void;

  selectedWorktreePath: string | null;
  setSelectedWorktreePath: (path: string | null) => void;

  selectedSubmodulePath: string | null;
  setSelectedSubmodulePath: (path: string | null) => void;

  selectedConflictPath: string | null;
  setSelectedConflictPath: (path: string | null) => void;

  // Active view
  activeView: ViewType;
  setActiveView: (view: ViewType) => void;

  commitComposerRequested: boolean;
  openCommitComposer: () => void;

  // Sidebar
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  activityPanelOpen: boolean;
  setActivityPanelOpen: (open: boolean) => void;
  toggleActivityPanel: () => void;

  // Diff mode
  diffMode: DiffMode;
  setDiffMode: (mode: DiffMode) => void;

  // Remote collaboration
  backgroundPullRequestLoading: boolean;
  setBackgroundPullRequestLoading: (enabled: boolean) => void;

  // Theme
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

type ActiveSessionState = Pick<
  AppStore,
  | "activeRepoPath"
  | "route"
  | "activeView"
  | "selected"
  | "commitComposerRequested"
  | "selectedBranchName"
  | "pendingAdvancedBranchName"
  | "selectedCommitHash"
  | "selectedCommitRange"
  | "selectedCommitFilePath"
  | "selectedGitRef"
  | "historyFocus"
  | "selectedFilePath"
  | "selectedFileStaged"
  | "selectedPullRequestId"
  | "selectedStackId"
  | "selectedWorktreePath"
  | "selectedSubmodulePath"
  | "selectedConflictPath"
>;

function activeStateFromSession(
  session: RepositorySessionState,
): ActiveSessionState {
  const selected = normalizeRepositorySession(session, session.repoPath).selected;

  return {
    activeRepoPath: session.repoPath,
    route: {
      area: "repository",
      view: session.activeView,
      repoPath: session.repoPath,
    },
    activeView: session.activeView,
    commitComposerRequested: false,
    selected,
    selectedBranchName: selected.branchName,
    pendingAdvancedBranchName: null,
    selectedGitRef: null,
    historyFocus: null,
    selectedCommitHash: selected.commitHash,
    selectedCommitRange: selected.commitRange,
    selectedCommitFilePath: selected.commitFilePath,
    selectedFilePath: selected.filePath,
    selectedFileStaged: selected.fileStaged,
    selectedPullRequestId: selected.pullRequestId,
    selectedStackId: selected.stackId,
    selectedWorktreePath: selected.worktreePath,
    selectedSubmodulePath: selected.submodulePath,
    selectedConflictPath: selected.conflictPath,
  };
}

function emptyActiveState(): ActiveSessionState {
  const selected = createSelectedState(null);

  return {
    activeRepoPath: null,
    route: { area: "global", view: "repo-hub" },
    activeView: DEFAULT_REPOSITORY_VIEW,
    commitComposerRequested: false,
    selected,
    selectedBranchName: null,
    pendingAdvancedBranchName: null,
    selectedGitRef: null,
    historyFocus: null,
    selectedCommitHash: null,
    selectedCommitRange: [],
    selectedCommitFilePath: null,
    selectedFilePath: null,
    selectedFileStaged: false,
    selectedPullRequestId: null,
    selectedStackId: null,
    selectedWorktreePath: null,
    selectedSubmodulePath: null,
    selectedConflictPath: null,
  };
}

function syncActiveSession(
  state: AppStore,
  activePatch: Partial<AppStore>,
  sessionPatch: Partial<Omit<RepositorySessionState, "repoPath">>,
): Partial<AppStore> {
  if (!state.activeRepoPath) {
    return activePatch;
  }

  const currentSession = normalizeRepositorySession(
    state.repoSessions[state.activeRepoPath] ??
    createRepositorySession(state.activeRepoPath, state.activeView),
    state.activeRepoPath,
  );
  const nextSession: RepositorySessionState = {
    ...currentSession,
    ...sessionPatch,
    repoPath: state.activeRepoPath,
    selected: sessionPatch.selected ?? currentSession.selected,
    activeView: sessionPatch.activeView ?? currentSession.activeView,
  };

  return {
    ...activePatch,
    repoSessions: {
      ...state.repoSessions,
      [state.activeRepoPath]: nextSession,
    },
  };
}

function repositoryViewState(state: AppStore, view: ViewType) {
  return {
    activeView: view,
    commitComposerRequested: false,
    route: state.activeRepoPath
      ? { area: "repository" as const, view, repoPath: state.activeRepoPath }
      : state.route,
  };
}

function globalViewState(
  state: AppStore,
  route: Extract<AppRoute, { area: "global" }>,
) {
  if (route.view === "settings") {
    // Only the originating workspace can provide a local Git scope.
    const sourceRepoPath = state.route.area === "repository"
      ? state.route.repoPath
      : state.route.view === "settings" ? state.route.sourceRepoPath : undefined;
    if (sourceRepoPath) route = { ...route, sourceRepoPath };
  }
  return { ...emptyActiveState(), route, activityPanelOpen: false };
}

export const useAppStore = create<AppStore>((set, get) => ({
  ...emptyActiveState(),
  openRepoPaths: [],
  repoSessions: {},
  activityPanelOpen: false,
  setActivityPanelOpen: (open) => set({ activityPanelOpen: open }),
  toggleActivityPanel: () =>
    set((state) => ({ activityPanelOpen: !state.activityPanelOpen })),
  setGlobalView: (view) => set((state) => globalViewState(state, { area: "global", view })),
  openGlobalSecuritySettings: () =>
    set((state) => globalViewState(state, { area: "global", view: "settings", section: "security" })),
  setActiveRepoPath: (path) =>
    set((state) => {
      if (!path) {
        return { ...emptyActiveState(), activityPanelOpen: false };
      }

      const session = normalizeRepositorySession(
        state.repoSessions[path] ?? createRepositorySession(path),
        path,
      );
      const openRepoPaths = state.openRepoPaths.includes(path)
        ? state.openRepoPaths
        : [...state.openRepoPaths, path];

      return {
        openRepoPaths,
        repoSessions: {
          ...state.repoSessions,
          [path]: session,
        },
        ...activeStateFromSession(session),
      };
    }),
  closeRepoPath: (path) =>
    set((state) => {
      const openRepoPaths = state.openRepoPaths.filter(
        (repoPath) => repoPath !== path,
      );
      const { [path]: _closedSession, ...repoSessions } = state.repoSessions;

      if (state.activeRepoPath !== path) {
        if (state.route.area === "global" && state.route.view === "settings" && state.route.sourceRepoPath === path) {
          const { sourceRepoPath: _closedScope, ...route } = state.route;
          return { openRepoPaths, repoSessions, route };
        }
        return { openRepoPaths, repoSessions };
      }

      const closedIndex = state.openRepoPaths.indexOf(path);
      const nextRepoPath =
        openRepoPaths[Math.min(Math.max(closedIndex, 0), openRepoPaths.length - 1)] ??
        null;

      if (!nextRepoPath) {
        return {
          openRepoPaths,
          repoSessions,
          ...emptyActiveState(),
          activityPanelOpen: false,
        };
      }

      const nextSession = normalizeRepositorySession(
        repoSessions[nextRepoPath] ?? createRepositorySession(nextRepoPath),
        nextRepoPath,
      );

      return {
        openRepoPaths,
        repoSessions: {
          ...repoSessions,
          [nextRepoPath]: nextSession,
        },
        ...activeStateFromSession(nextSession),
        activityPanelOpen: false,
      };
    }),

  setSelectedBranchName: (name) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        branchName: name,
      };
      return syncActiveSession(
        state,
        {
          selectedBranchName: name,
          selected,
        },
        { selected },
      );
    }),
  setPendingAdvancedBranchName: (name) =>
    set({ pendingAdvancedBranchName: name }),

  setSelectedGitRef: (selection) =>
    set((state) => {
      const view = selection && state.activeView === "changes"
        ? "workspace"
        : state.activeView;
      const selected = {
        ...state.selected,
        commitHash: null,
        commitRange: [],
        commitFilePath: null,
        filePath: null,
        fileStaged: false,
      };
      return syncActiveSession(
        state,
        {
          ...repositoryViewState(state, view),
          selectedGitRef: selection,
          selectedCommitHash: null,
          selectedCommitRange: [],
          selectedCommitFilePath: null,
          selectedFilePath: null,
          selectedFileStaged: false,
          selected,
        },
        { activeView: view, selected },
      );
    }),

  /** Visual-only focus; never clears entity selection or mutates state. */
  setHistoryFocus: (focus) => set({ historyFocus: focus }),

  setSelectedCommitHash: (hash) =>
    set((state) => {
      const workingTree = isWorkingTreeSelection(hash);
      const view = workingTree
        ? "changes"
        : hash && state.activeView === "changes"
          ? "workspace"
          : state.activeView;
      if (workingTree) hash = null;
      const commitRange = hash ? [hash] : [];
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        commitHash: hash,
        commitRange,
        commitFilePath: null,
        filePath: null,
        fileStaged: false,
      };
      return syncActiveSession(
        state,
        {
          ...repositoryViewState(state, view),
          selectedCommitHash: hash,
          selectedGitRef: null,
          selectedCommitRange: commitRange,
          selectedCommitFilePath: null,
          selectedFilePath: null,
          selectedFileStaged: false,
          selected,
        },
        { activeView: view, selected },
      );
    }),

  setSelectedCommitRange: (hashes) =>
    set((state) => {
      let commitRange = [...new Set(hashes)].slice(-2);
      const workingTree = commitRange.length === 1 && isWorkingTreeSelection(commitRange[0]);
      const view = workingTree
        ? "changes"
        : commitRange.length > 0 && state.activeView === "changes"
          ? "workspace"
          : state.activeView;
      if (workingTree) commitRange = [];
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        commitHash: commitRange[commitRange.length - 1] ?? null,
        commitRange,
        commitFilePath: null,
        filePath: null,
        fileStaged: false,
      };
      return syncActiveSession(
        state,
        {
          ...repositoryViewState(state, view),
          selectedCommitHash: selected.commitHash,
          selectedGitRef: null,
          selectedCommitRange: commitRange,
          selectedCommitFilePath: null,
          selectedFilePath: null,
          selectedFileStaged: false,
          selected,
        },
        { activeView: view, selected },
      );
    }),

  setSelectedCommitFilePath: (path) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        commitFilePath: path,
      };
      return syncActiveSession(
        state,
        {
          selectedCommitFilePath: path,
          selectedGitRef: null,
          selected,
        },
        { selected },
      );
    }),

  setSelectedFile: (path, staged) =>
    set((state) => {
      const view = path ? "changes" : state.activeView;
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        commitHash: null,
        commitRange: [],
        filePath: path,
        fileStaged: staged,
        commitFilePath: null,
      };
      return syncActiveSession(
        state,
        {
          ...repositoryViewState(state, view),
          selectedCommitHash: null,
          selectedGitRef: null,
          selectedCommitRange: [],
          selectedFilePath: path,
          selectedFileStaged: staged,
          selectedCommitFilePath: null,
          selected,
        },
        { activeView: view, selected },
      );
    }),

  setSelectedPullRequestId: (id) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        pullRequestId: id,
      };
      return syncActiveSession(
        state,
        {
          selectedPullRequestId: id,
          selected,
        },
        { selected },
      );
    }),

  setSelectedStackId: (id) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        stackId: id,
      };
      return syncActiveSession(
        state,
        {
          selectedStackId: id,
          selected,
        },
        { selected },
      );
    }),

  setSelectedWorktreePath: (path) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        worktreePath: path,
      };
      return syncActiveSession(
        state,
        {
          selectedWorktreePath: path,
          selected,
        },
        { selected },
      );
    }),

  setSelectedSubmodulePath: (path) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        submodulePath: path,
      };
      return syncActiveSession(
        state,
        {
          selectedSubmodulePath: path,
          selected,
        },
        { selected },
      );
    }),

  setSelectedConflictPath: (path) =>
    set((state) => {
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        conflictPath: path,
      };
      return syncActiveSession(
        state,
        {
          selectedConflictPath: path,
          selected,
        },
        { selected },
      );
    }),

  openCommitComposer: () => {
    if (!get().activeRepoPath) return;
    get().setSelectedFile(null, false);
    get().setActiveView("changes");
    set({ commitComposerRequested: true });
  },

  setActiveView: (view) =>
    set((state) => {
      const history = view === "workspace";
      const changes = view === "changes";
      const keepHistory = history && (
        state.selectedCommitRange.length > 1 ||
        !isWorkingTreeSelection(state.selectedCommitHash)
      );
      const keepWorkingFile = changes && state.activeView === "changes";
      const selected = {
        ...state.selected,
        repositoryPath: state.activeRepoPath,
        commitHash: keepHistory ? state.selectedCommitHash : null,
        commitFilePath: keepHistory ? state.selectedCommitFilePath : null,
        filePath: keepWorkingFile ? state.selectedFilePath : null,
        commitRange: keepHistory ? state.selectedCommitRange : [],
        fileStaged: keepWorkingFile ? state.selectedFileStaged : false,
      };

      return syncActiveSession(
        state,
        {
          ...repositoryViewState(state, view),
          selectedCommitHash: selected.commitHash,
          selectedGitRef: history ? state.selectedGitRef : null,
          selectedCommitRange: selected.commitRange,
          selectedCommitFilePath: selected.commitFilePath,
          selectedFilePath: selected.filePath,
          selectedFileStaged: selected.fileStaged,
          selected,
        },
        { activeView: view, selected },
      );
    }),

  sidebarCollapsed: false,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  diffMode: "unified",
  setDiffMode: (mode) => set({ diffMode: mode }),

  backgroundPullRequestLoading: false,
  setBackgroundPullRequestLoading: (enabled) =>
    set({ backgroundPullRequestLoading: enabled }),

  theme: "dark",
  setTheme: (theme) => set({ theme }),
}));
