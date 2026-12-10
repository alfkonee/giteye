import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import {
  CheckCircle2,
  Command,
  Download,
  FileText,
  FolderGit2,
  GitBranch,
  Home,
  History,
  Keyboard,
  Moon,
  Monitor,
  RefreshCw,
  Search,
  Settings,
  Sun,
  TerminalSquare,
  Upload,
} from "lucide-react";
import { cn } from "../../lib/cn";
import { COMMAND_PALETTE_OPEN_EVENT } from "../../lib/command-palette";
import { getShortcutBinding, useShortcut } from "../../lib/shortcuts";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { RecoveryCenter } from "./RecoveryCenter";
import { runBranchPushFlow } from "../../lib/branch-push";
import { gitMutations, gitQueries, invalidateGitState } from "../../lib/git-data";
import { viewDefinitions, viewGroups } from "../../lib/view-registry";
import { useAppStore } from "../../stores/app-store";
import { useJobStore } from "../../stores/job-store";
import { useNoticeStore } from "../../stores/notice-store";
import type { Branch, FavoriteRepo, RecentRepo } from "../../types/git";

type PaletteItemKind = "command" | "repository" | "view";

type PaletteItem = {
  id: string;
  kind: PaletteItemKind;
  section: string;
  label: string;
  detail: string;
  keywords: string;
  icon: LucideIcon;
  disabled?: boolean;
  isActive?: boolean;
  priority: number;
  run: () => void;
};

type RepositoryPaletteItem = {
  path: string;
  name: string;
  source: "open" | "favorite" | "recent";
  isActive: boolean;
};

const MAX_RESULTS = 14;

const viewGroupLabels = Object.fromEntries(
  viewGroups.map((group) => [group.id, group.label]),
);

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeRepoPath = useAppStore((state) => state.activeRepoPath);
  const openRepoPaths = useAppStore((state) => state.openRepoPaths);
  const setActiveRepoPath = useAppStore((state) => state.setActiveRepoPath);
  const setActiveView = useAppStore((state) => state.setActiveView);
  const setGlobalView = useAppStore((state) => state.setGlobalView);
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const diffMode = useAppStore((state) => state.diffMode);
  const setDiffMode = useAppStore((state) => state.setDiffMode);
  const toggleCommandLog = useJobStore((state) => state.toggleCommandLog);
  const setTranscriptOpen = useNoticeStore((state) => state.setTranscriptOpen);
  const queryClient = useQueryClient();
  const { data: recentRepos } = useQuery({
    ...gitQueries.recentRepositories(),
    enabled: open,
  });
  const { data: favoriteRepos } = useQuery({
    ...gitQueries.favoriteRepositories(),
    enabled: open,
  });
  const openRepository = useMutation(
    gitMutations.openRepository(queryClient, setActiveRepoPath),
  );
  const fetchMutation = useMutation(gitMutations.fetch(queryClient, activeRepoPath));
  const pullMutation = useMutation(gitMutations.pull(queryClient, activeRepoPath));
  const pushMutation = useMutation(gitMutations.push(queryClient, activeRepoPath));
  const pushBranchDryRunMutation = useMutation(gitMutations.pushBranchDryRun(activeRepoPath));
  const pushBranchMutation = useMutation(gitMutations.pushBranch(queryClient, activeRepoPath));
  const remoteOperationPending =
    fetchMutation.isPending ||
    pullMutation.isPending ||
    pushMutation.isPending ||
    pushBranchDryRunMutation.isPending ||
    pushBranchMutation.isPending;
  const { data: branches, isFetching: branchesFetching } = useQuery({
    ...gitQueries.branches(activeRepoPath),
    enabled: open && Boolean(activeRepoPath),
  });
  const checkedOutBranch =
    branches?.find((branch) => branch.isCurrent && !branch.isRemote) ?? null;
  const remoteNames = Array.from(
    new Set(
      (branches ?? [])
        .filter((branch) => branch.isRemote)
        .map((branch) => branch.shortName.split("/", 1)[0])
        .filter(Boolean),
    ),
  );
  const runBranchPush = async (branch: Branch, forceWithLease: boolean) => {
    await runBranchPushFlow({
      branch,
      remoteNames,
      forceWithLease,
      dryRunPreview: (request) => pushBranchDryRunMutation.mutateAsync(request),
      submitPush: (request) => pushBranchMutation.mutate(request),
    });
  };
  const runPush = async () => {
    if (!activeRepoPath || remoteOperationPending) return;
    // Never fall through to a generic push while branch metadata is loading/refetching:
    // for a no-upstream branch that would queue a failing plain push instead of the
    // upstream-setup flow. Mirror the Toolbar's guard and bail for a retrigger.
    if (branchesFetching) return;
    if (checkedOutBranch && !checkedOutBranch.upstream) {
      await runBranchPush(checkedOutBranch, false);
      return;
    }
    pushMutation.mutate({});
  };
  const runPull = async () => {
    if (!activeRepoPath || remoteOperationPending) return;
    if (branchesFetching) return;
    if (checkedOutBranch && !checkedOutBranch.upstream) {
      await runBranchPush(checkedOutBranch, false);
      return;
    }
    pullMutation.mutate({});
  };

  // Global shortcut, honoring remaps from the shortcuts dialog.
  useShortcut("command-palette", () => setOpen(true));

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    setQuery("");
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  const paletteItems = useMemo<PaletteItem[]>(
    () => {
      const repositoryItems = buildRepositoryItems({
        activeRepoPath,
        favoriteRepos: favoriteRepos ?? [],
        openRepoPaths,
        openRepositoryPath: (path) => {
          if (openRepoPaths.includes(path)) {
            setActiveRepoPath(path);
            return;
          }
          openRepository.mutate(path);
        },
        recentRepos: recentRepos ?? [],
        repositoryMutationPending: openRepository.isPending,
      });
      const viewItems = viewDefinitions.map<PaletteItem>((definition) => ({
        id: `view:${definition.id}`,
        kind: "view",
        section: viewGroupLabels[definition.group] ?? "Views",
        label: `Open ${definition.label}`,
        detail: definition.description,
        keywords: `${definition.id} ${definition.group} ${definition.collaboration ? "provider collaboration github pull request review" : "git repository"}`,
        icon: definition.icon,
        disabled: !activeRepoPath,
        priority: definition.group === "core" ? 86 : definition.group === "repository" ? 78 : 68,
        run: () => setActiveView(definition.id),
      }));
      const commandItems: PaletteItem[] = [
      {
        id: "command:repo-hub",
        kind: "command",
        section: "Navigation",
        label: "Open Repo Hub",
        detail: "Return to the global repository home screen",
        keywords: "home repositories recent favorite workspace",
        icon: Home,
        priority: 96,
        run: () => setGlobalView("repo-hub"),
      },
      {
        id: "command:settings",
        kind: "command",
        section: "Navigation",
        label: "Open Settings",
        detail: "Configure application, Git, and AI preferences",
        keywords: "preferences configuration theme git ai models",
        icon: Settings,
        priority: 88,
        run: () => setGlobalView("settings"),
      },
      {
        id: "command:shortcuts",
        kind: "command",
        section: "Navigation",
        label: "Keyboard shortcuts",
        detail: "View and remap global keyboard shortcuts",
        keywords: "shortcut keybinding keymap hotkey rebind remap",
        icon: Keyboard,
        priority: 87,
        run: () => setShortcutsOpen(true),
      },
      {
        id: "command:recovery-center",
        kind: "command",
        section: "Commands",
        label: "Recovery center",
        detail: "Undo recent HEAD moves via reflog and recover dangling commits",
        keywords: "reflog undo recover lost commits reset restore safety",
        icon: History,
        disabled: !activeRepoPath,
        priority: 85,
        run: () => setRecoveryOpen(true),
      },
      {
        id: "command:refresh-repository",
        kind: "command",
        section: "Commands",
        label: "Refresh Repository",
        detail: "Refetch status, branches, history, and provider metadata for the active repository",
        keywords: "reload refresh invalidate current repo git status",
        icon: RefreshCw,
        disabled: !activeRepoPath,
        priority: 92,
        run: () => void invalidateGitState(queryClient, activeRepoPath),
      },
      {
        id: "command:command-log",
        kind: "command",
        section: "Commands",
        label: "Toggle Command Log Console",
        detail: "Drop-down job console with streamed output (backquote key)",
        keywords: "terminal quake console output jobs background logs stderr stdout",
        icon: TerminalSquare,
        priority: 90,
        run: toggleCommandLog,
      },
      {
        id: "command:operation-transcript",
        kind: "command",
        section: "Commands",
        label: "Open Operation Transcript",
        detail: "Review completed Git actions and recovery guidance",
        keywords: "operations notifications actions recovery history",
        icon: TerminalSquare,
        priority: 89,
        run: () => setTranscriptOpen(true),
      },
      {
        id: "command:fetch",
        kind: "command",
        section: "Git Actions",
        label: "Fetch Remotes",
        detail: "Fetch updates from configured remotes",
        keywords: "git fetch remote download sync",
        icon: Download,
        disabled: !activeRepoPath || remoteOperationPending,
        priority: 84,
        run: () => fetchMutation.mutate(undefined),
      },
      {
        id: "command:pull",
        kind: "command",
        section: "Git Actions",
        label: "Pull Current Branch",
        detail: "Fetch and integrate the current upstream branch; publishes the branch first when it has none",
        keywords: "git pull remote download merge rebase publish upstream",
        icon: Download,
        disabled: !activeRepoPath || remoteOperationPending,
        priority: 83,
        run: () => void runPull(),
      },
      {
        id: "command:push",
        kind: "command",
        section: "Git Actions",
        label: "Push Current Branch",
        detail: "Push the current branch to its configured remote, creating upstream if needed",
        keywords: "git push remote upload publish upstream tracking",
        icon: Upload,
        disabled: !activeRepoPath || remoteOperationPending,
        priority: 82,
        run: () => void runPush(),
      },
      {
        id: "command:toggle-theme",
        kind: "command",
        section: "Commands",
        label: theme === "dark" ? "Switch to Light Theme" : theme === "light" ? "Switch to System Theme" : "Switch to Dark Theme",
        detail: "Cycle the GitEye application color theme",
        keywords: "theme appearance dark light system color mode",
        icon: theme === "dark" ? Sun : theme === "light" ? Monitor : Moon,
        priority: 72,
        run: () => setTheme(theme === "dark" ? "light" : theme === "light" ? "system" : "dark"),
      },
      {
        id: "command:toggle-diff-mode",
        kind: "command",
        section: "Commands",
        label: diffMode === "split" ? "Use Unified Diff Mode" : "Use Split Diff Mode",
        detail: "Change the default diff presentation for repository views",
        keywords: "diff split unified side by side patch viewer",
        icon: FileText,
        priority: 70,
        run: () => setDiffMode(diffMode === "split" ? "unified" : "split"),
      },
      ];

      return [...repositoryItems, ...viewItems, ...commandItems];
    },
    [
      activeRepoPath,
      branches,
      branchesFetching,
      checkedOutBranch,
      diffMode,
      favoriteRepos,
      fetchMutation,
      openRepoPaths,
      openRepository,
      pullMutation,
      pushBranchDryRunMutation,
      pushBranchMutation,
      pushMutation,
      queryClient,
      recentRepos,
      remoteNames,
      remoteOperationPending,
      runPull,
      runPush,
      setActiveRepoPath,
      setActiveView,
      toggleCommandLog,
      setDiffMode,
      setGlobalView,
      setTheme,
      setTranscriptOpen,
      theme,
    ],
  );

  const results = useMemo(
    () => flattenPaletteSections(groupPaletteItemsBySection(rankPaletteItems(paletteItems, query).slice(0, MAX_RESULTS))),
    [paletteItems, query],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeIndex >= results.length) {
      setActiveIndex(Math.max(0, results.length - 1));
    }
  }, [activeIndex, results.length]);

  if (!open) {
    return (
      <>
        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        <RecoveryCenter open={recoveryOpen} onClose={() => setRecoveryOpen(false)} />
      </>
    );
  }

  const activeItem = results[activeIndex] ?? null;
  const activeOptionId = activeItem ? paletteOptionId(activeItem.id) : undefined;
  const runItem = (item: PaletteItem | null) => {
    if (!item || item.disabled) {
      return;
    }
    item.run();
    setOpen(false);
  };

  return (
    <>
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <RecoveryCenter open={recoveryOpen} onClose={() => setRecoveryOpen(false)} />
      <div className="fixed inset-0 z-[110] flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-sm" role="presentation" onMouseDown={() => setOpen(false)}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        data-scenario="command-palette"
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[var(--radius-panel)] border border-[var(--menu-line)] bg-[var(--menu-surface)] text-[var(--menu-text)] shadow-[var(--shadow-elevated)]"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="m-2 flex shrink-0 items-center gap-2 rounded-lg border border-[var(--menu-line)] bg-[var(--menu-hover)] px-3 py-[var(--space-2)]">
          <Command className="h-4 w-4 text-[var(--menu-muted)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-results"
            aria-label="Search commands, repositories, and views"
            aria-activedescendant={activeOptionId}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
                return;
              }
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIndex((index) => nextEnabledIndex(results, index, 1));
                return;
              }
              if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIndex((index) => nextEnabledIndex(results, index, -1));
                return;
              }
              if (event.key === "Enter") {
                event.preventDefault();
                runItem(activeItem);
              }
            }}
            placeholder="Search views, repositories, and commands…"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--menu-text)] outline-none placeholder:text-[var(--menu-muted)]"
          />
          <kbd className="rounded border border-[var(--menu-line)] px-1.5 py-0.5 text-[10px] text-[var(--menu-muted)]">Esc</kbd>
        </div>

        <div id="command-palette-results" role="listbox" aria-label="Command palette results" className="min-h-0 flex-1 overflow-y-auto p-[var(--space-2)]">
          {results.length === 0 ? (
            <div className="grid place-items-center gap-2 px-6 py-10 text-center">
              <Search className="h-6 w-6 text-[var(--menu-muted)]" />
              <p className="text-sm font-medium text-[var(--menu-text)]">No command matched</p>
              <p className="max-w-sm text-xs leading-5 text-[var(--menu-muted)]">
                Try a view name, repository name, Git action, or provider workflow.
              </p>
            </div>
          ) : (
            <PaletteResultList
              activeIndex={activeIndex}
              items={results}
              onHover={setActiveIndex}
              onRun={runItem}
            />
          )}
        </div>

        <details data-scenario="learning-command-reference" className="shrink-0 border-t border-[var(--menu-line)] px-[var(--space-3)] py-[var(--space-2)] text-[11px] text-[var(--menu-muted)]">
          <summary className="cursor-pointer rounded-sm font-medium text-[var(--menu-text)] focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)]">Command reference</summary>
          <div className="mt-2 max-h-[28vh] space-y-3 overflow-y-auto leading-5">
            <p>Search by name or keyword. Results are grouped into repositories, views, and commands; the best 14 matches are shown. Add a word to narrow your search.</p>
            <dl className="grid gap-2 sm:grid-cols-3">
              <div><dt className="font-medium text-[var(--menu-text)]">Repositories</dt><dd>Switch an open session or reopen a favorite or recent repository.</dd></div>
              <div><dt className="font-medium text-[var(--menu-text)]">Views</dt><dd>Search a view name to navigate within the active repository.</dd></div>
              <div><dt className="font-medium text-[var(--menu-text)]">Commands</dt><dd>Try “fetch”, “theme”, “Keyboard shortcuts”, or “Operation Transcript”.</dd></div>
            </dl>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt><kbd>{getShortcutBinding("command-palette").replace("Mod+", "Ctrl/⌘")}</kbd></dt><dd>Open command search</dd>
              <dt><kbd>↑ / ↓</kbd></dt><dd>Move through available results</dd>
              <dt><kbd>Enter</kbd></dt><dd>Run the selected result</dd>
              <dt><kbd>Escape</kbd></dt><dd>Close command search while the search field is focused</dd>
              <dt><kbd>`</kbd></dt><dd>Toggle background Git jobs when not typing</dd>
            </dl>
            <p>Global bindings can be changed in Keyboard shortcuts. Repository-only results are unavailable without an open repository. Git actions use the active repository; pull and push open the upstream setup flow when the current branch has no upstream. This search runs GitEye actions, not shell commands.</p>
          </div>
        </details>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--menu-line)] px-[var(--space-3)] py-[var(--space-2)] text-[11px] text-[var(--menu-muted)]">
          <span>{activeRepoPath ? `Active repository · ${basename(activeRepoPath)}` : "Open a repository for Git actions and views"}</span>
          <span>↑↓ select · Enter run · Esc close</span>
        </div>
      </section>
    </div>
    </>
  );
}

function PaletteResultList({
  activeIndex,
  items,
  onHover,
  onRun,
}: {
  activeIndex: number;
  items: PaletteItem[];
  onHover: (index: number) => void;
  onRun: (item: PaletteItem) => void;
}) {
  let previousSection: string | null = null;

  return items.map((item, index) => {
    const showSection = item.section !== previousSection;
    previousSection = item.section;
    return (
      <div key={item.id}>
        {showSection ? (
          <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-[var(--menu-muted)]">
            {item.section}
          </div>
        ) : null}
        <PaletteResult
          active={index === activeIndex}
          disabled={item.disabled}
          icon={<item.icon className="h-4 w-4" />}
          item={item}
          optionId={paletteOptionId(item.id)}
          onHover={() => onHover(index)}
          onRun={() => onRun(item)}
        />
      </div>
    );
  });
}

export function groupPaletteItemsBySection(items: PaletteItem[]) {
  const sections: { section: string; items: PaletteItem[] }[] = [];
  const sectionByName = new Map<string, PaletteItem[]>();

  for (const item of items) {
    const sectionItems = sectionByName.get(item.section);
    if (sectionItems) {
      sectionItems.push(item);
      continue;
    }

    const nextSection = { section: item.section, items: [item] };
    sections.push(nextSection);
    sectionByName.set(item.section, nextSection.items);
  }

  return sections;
}

function flattenPaletteSections(sections: { section: string; items: PaletteItem[] }[]) {
  return sections.flatMap((section) => section.items);
}

function PaletteResult({
  active,
  disabled,
  icon,
  item,
  optionId,
  onHover,
  onRun,
}: {
  active: boolean;
  disabled?: boolean;
  icon: ReactNode;
  item: PaletteItem;
  optionId: string;
  onHover: () => void;
  onRun: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (active) {
      buttonRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [active]);

  return (
    <button
      id={optionId}
      ref={buttonRef}
      type="button"
      role="option"
      aria-selected={active}
      aria-disabled={disabled}
      tabIndex={-1}
      disabled={disabled}
      onMouseEnter={() => {
        if (!disabled) {
          onHover();
        }
      }}
      onClick={onRun}
      className={cn(
        "flex min-h-[var(--size-menu-row)] w-full items-center gap-2 rounded-md border px-2.5 py-[var(--space-menu-row)] text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        active
          ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)]"
          : "border-transparent hover:bg-[var(--menu-hover)]",
      )}
    >
      <span className="grid h-4 w-4 shrink-0 place-items-center text-[var(--menu-muted)]">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-3">
        <span className="max-w-[65%] shrink-0 truncate text-[12px] font-medium text-[var(--menu-text)]">
          {item.label}
        </span>
        <span className="min-w-0 truncate text-[11px] text-[var(--menu-muted)]">
          {item.detail}
        </span>
      </span>
      {item.kind === "repository" && item.isActive ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-success)]" />
      ) : null}
    </button>
  );
}

function buildRepositoryItems({
  activeRepoPath,
  favoriteRepos,
  openRepoPaths,
  openRepositoryPath,
  recentRepos,
  repositoryMutationPending,
}: {
  activeRepoPath: string | null;
  favoriteRepos: FavoriteRepo[];
  openRepoPaths: string[];
  openRepositoryPath: (path: string) => void;
  recentRepos: RecentRepo[];
  repositoryMutationPending: boolean;
}): PaletteItem[] {
  const repos = collectRepositoryItems({
    activeRepoPath,
    favoriteRepos,
    openRepoPaths,
    recentRepos,
  });

  return repos.map((repo) => ({
    id: `repo:${repo.path}`,
    kind: "repository",
    section: "Repositories",
    label: `${repo.source === "open" ? "Switch to" : "Open"} ${repo.name}`,
    detail: `${repo.isActive ? "Active · " : ""}${repo.source === "favorite" ? "Favorite" : repo.source === "open" ? "Open session" : "Recent"} · ${repo.path}`,
    keywords: `${repo.name} ${repo.path} ${repo.source} repository workspace session`,
    icon: repo.source === "open" ? GitBranch : FolderGit2,
    disabled: repositoryMutationPending && repo.source !== "open",
    isActive: repo.isActive,
    priority: repo.isActive ? 110 : repo.source === "open" ? 104 : repo.source === "favorite" ? 100 : 94,
    run: () => openRepositoryPath(repo.path),
  }));
}

export function collectRepositoryItems({
  activeRepoPath,
  favoriteRepos,
  openRepoPaths,
  recentRepos,
}: {
  activeRepoPath: string | null;
  favoriteRepos: FavoriteRepo[];
  openRepoPaths: string[];
  recentRepos: RecentRepo[];
}): RepositoryPaletteItem[] {
  const seen = new Set<string>();
  const items: RepositoryPaletteItem[] = [];
  const add = (path: string, name: string | null | undefined, source: RepositoryPaletteItem["source"]) => {
    if (!path || seen.has(path)) {
      return;
    }
    seen.add(path);
    items.push({
      path,
      name: name?.trim() || basename(path),
      source,
      isActive: path === activeRepoPath,
    });
  };

  for (const path of openRepoPaths) {
    add(path, null, "open");
  }
  for (const repo of favoriteRepos) {
    add(repo.path, repo.name, "favorite");
  }
  for (const repo of recentRepos) {
    add(repo.path, repo.name, "recent");
  }

  return items;
}

export function rankPaletteItems(items: PaletteItem[], query: string) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) {
    return [...items]
      .sort((left, right) => effectivePriority(right) - effectivePriority(left) || left.label.localeCompare(right.label));
  }

  const queryParts = normalizedQuery.split(" ").filter(Boolean);
  return items
    .map((item) => ({ item, score: scorePaletteItem(item, normalizedQuery, queryParts) }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || effectivePriority(right.item) - effectivePriority(left.item) || left.item.label.localeCompare(right.item.label))
    .map((entry) => entry.item);
}

function scorePaletteItem(item: PaletteItem, query: string, queryParts: string[]) {
  const label = normalize(item.label);
  const haystack = normalize(`${item.label} ${item.detail} ${item.keywords}`);

  if (label === query) return 300 + item.priority;
  if (label.startsWith(query)) return 220 + item.priority;
  if (haystack.includes(query)) return 140 + item.priority;
  if (queryParts.every((part) => haystack.includes(part))) return 90 + item.priority;
  return 0;
}

function effectivePriority(item: PaletteItem) {
  return item.disabled ? item.priority - 200 : item.priority;
}

function paletteOptionId(itemId: string) {
  return `command-palette-option-${itemId.replace(/[^a-zA-Z0-9_-]+/g, "-")}`;
}

export function nextEnabledIndex(items: PaletteItem[], currentIndex: number, direction: 1 | -1) {
  if (items.length === 0) {
    return 0;
  }

  for (let offset = 1; offset <= items.length; offset += 1) {
    const next = (currentIndex + offset * direction + items.length) % items.length;
    if (!items[next]?.disabled) {
      return next;
    }
  }

  return currentIndex;
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9/_.:-]+/g, " ").trim();
}

function basename(path: string) {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/, "");
  return normalized.split("/").pop() || normalized || "Repository";
}
