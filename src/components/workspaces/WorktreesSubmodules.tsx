import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  AlertCircle,
  ArrowDown,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  HardDrive,
  RefreshCw,
  Search,
  ArrowUp,
  TerminalSquare,
} from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { useAppStore } from "../../stores/app-store";
import type { Submodule, SubmoduleForeachStatus, Worktree } from "../../types/git";
import { appDialog } from "../common/AppDialogProvider";
import { EmptyState } from "../common/EmptyState";
import { Button } from "../ui";
import "./WorktreesSubmodules.css";

type WorktreeRow = {
  key: string;
  name: string;
  path: string;
  branch: string;
  head: string;
  status: string;
  aheadBehind: string;
  updated: string;
  action: string;
  modifiedFiles: number;
  stagedFiles: number;
  isCurrent: boolean;
  isDetached: boolean;
  isLocked: boolean;
  lockReason: string | null;
  prunable: boolean;
};

type SubmoduleRow = {
  key: string;
  path: string;
  name: string;
  url: string;
  pinnedCommit: string;
  currentCommit: string;
  behind: number;
  ahead: number;
  branch: string;
  checkoutRef: string;
  recursive: string;
  status: string;
  isInitialized: boolean;
  hasChanges: boolean;
  checkout: SubmoduleForeachStatus;
};

type AddSubmoduleForm = {
  url: string;
  path: string;
  branch: string;
  name: string;
};

type CreateWorktreeForm = {
  path: string;
  branch: string;
  createBranch: boolean;
};

type WorkspaceSection = "worktrees" | "submodules";

type WorktreeRemoval = { repoPath: string; row: WorktreeRow; detail: string };
type SubmoduleUpdate = { repoPath: string; path: string | null; remote: boolean; recursive: boolean };

interface WorktreesSubmodulesProps {
  /** Which workspace surface to show. Mirrors the sidebar view so both stay in sync. */
  section?: WorkspaceSection;
}

const STATUS_LABELS: Record<string, string> = {
  Clean: "Clean",
  Dirty: "Dirty",
  Locked: "Locked",
  UpToDate: "Up to date",
  UpdatesAvailable: "Updates available",
  Uninitialized: "Not initialized",
  Modified: "Modified",
  Conflict: "Conflict",
};

function shortHash(hash: string | null) {
  return hash ? hash.slice(0, 7) : "—";
}

function previewArgument(value: string, placeholder: string) {
  const argument = value.trim();
  if (!argument) return placeholder;
  return /^[\w./:@%+=,-]+$/.test(argument) ? argument : `'${argument.replace(/'/g, "'\\''")}'`;
}

function formatRelativeTime(value: string | null) {
  if (!value) return "—";

  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return value;

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (elapsedSeconds < 60) return "just now";

  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;

  const elapsedDays = Math.floor(elapsedHours / 24);
  return `${elapsedDays}d ago`;
}

function formatStatus(status: string | null | undefined, fallback: string) {
  if (!status) return fallback;
  return STATUS_LABELS[status] ?? status.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function previewList(paths: string[]) {
  if (paths.length === 0) return "No stale worktree metadata was reported by the dry run.";
  const listed = paths.slice(0, 8).map((path) => `• ${path}`).join("\n");
  const suffix = paths.length > 8 ? `\n…and ${paths.length - 8} more` : "";
  return `${listed}${suffix}`;
}

function worktreeRemovalDetails(row: WorktreeRow, dryRunLines: string[]) {
  const stateLines = [
    `Status: ${row.status}`,
    `Modified files: ${row.modifiedFiles}`,
    `Staged files: ${row.stagedFiles}`,
    row.isLocked ? `Locked: ${row.lockReason || "yes"}` : "Locked: no",
    row.prunable ? "Prunable: yes" : "Prunable: no",
  ];
  const dryRun = dryRunLines.length > 0 ? dryRunLines.join("\n") : "Dry run did not report additional details.";
  return `${stateLines.join("\n")}\n\nDry run:\n${dryRun}`;
}

function toWorktreeRow(worktree: Worktree, activeRepoPath: string): WorktreeRow {
  const branch = worktree.branch ?? (worktree.isDetached ? `detached ${shortHash(worktree.head)}` : "—");
  const dirty = worktree.modifiedFiles > 0 || worktree.stagedFiles > 0;
  const status = worktree.isLocked
    ? "Locked"
    : formatStatus(worktree.status, dirty ? "Dirty" : worktree.isDetached ? "Detached" : "Clean");

  return {
    key: worktree.path,
    name: worktree.path.split(/[\\/]/).filter(Boolean).pop() || worktree.path,
    path: worktree.path,
    branch,
    head: worktree.head ?? "—",
    status,
    aheadBehind: `${worktree.ahead} / ${worktree.behind}`,
    updated: formatRelativeTime(worktree.updatedAt),
    action: worktree.isCurrent || worktree.path === activeRepoPath ? "Open" : "Switch",
    modifiedFiles: worktree.modifiedFiles,
    stagedFiles: worktree.stagedFiles,
    isCurrent: worktree.isCurrent || worktree.path === activeRepoPath,
    isDetached: worktree.isDetached,
    isLocked: worktree.isLocked,
    lockReason: worktree.lockReason,
    prunable: worktree.prunable,
  };
}

function toSubmoduleRow(submodule: Submodule): SubmoduleRow {
  const { checkout, ahead, behind, isInitialized } = submodule;
  const status = formatStatus(
    checkout.status === "Conflict" || (checkout.status === "Modified" && submodule.status !== "Conflict") ? checkout.status : submodule.status,
    !isInitialized ? "Not initialized" : behind > 0 ? "Updates available" : "Up to date",
  );

  return {
    key: submodule.path,
    path: submodule.path,
    name: submodule.name || submodule.path,
    url: submodule.url ?? "—",
    pinnedCommit: submodule.pinnedCommit ?? "—",
    currentCommit: submodule.currentCommit ?? "—",
    behind,
    ahead,
    branch: submodule.branch ?? "—",
    checkoutRef: checkout.detached ? "Detached HEAD" : checkout.branch ?? "—",
    recursive: submodule.isRecursive ? "Yes" : "No",
    status,
    isInitialized,
    hasChanges: submodule.hasChanges,
    checkout,
  };
}

function rowMatchesFilter(values: Array<string | number | null | undefined>, filter: string) {
  const query = filter.trim().toLowerCase();
  if (!query) return true;
  return values.some((value) => String(value ?? "").toLowerCase().includes(query));
}


function StatusDot({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const clean = normalized === "clean" || normalized === "up to date";
  return <span className={`inline-block h-2 w-2 rounded-full ${clean ? "bg-[var(--color-success)]" : "bg-[var(--color-warning)]"}`} />;
}

function QueryNote({ loading, error }: { loading: boolean; error: unknown }) {
  const message = error ? formatAppError(error) : loading ? "Loading live repository data…" : null;
  if (!message) return null;

  return <span className="text-xs text-[var(--color-text-muted)]">{message}</span>;
}




const WORKTREE_GRID = "topology-worktree-grid";
const SUBMODULE_GRID = "topology-submodule-grid";

const EMPTY_ADD_SUBMODULE_FORM: AddSubmoduleForm = {
  url: "",
  path: "",
  branch: "",
  name: "",
};

const EMPTY_CREATE_WORKTREE_FORM: CreateWorktreeForm = {
  path: "",
  branch: "",
  createBranch: false,
};

export function WorktreesSubmodules({ section = "worktrees" }: WorktreesSubmodulesProps = {}) {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const queryClient = useQueryClient();
  const setActiveRepoPath = useAppStore((s) => s.setActiveRepoPath);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const selectedWorktreePath = useAppStore((s) => s.selectedWorktreePath);
  const setSelectedWorktreePath = useAppStore((s) => s.setSelectedWorktreePath);
  const selectedSubmodulePath = useAppStore((s) => s.selectedSubmodulePath);
  const setSelectedSubmodulePath = useAppStore((s) => s.setSelectedSubmodulePath);
  // Metadata events do not cover arbitrary working-file edits. Poll live
  // status only while inspecting this topology, not in every repository view.
  const worktreesQuery = useQuery({
    ...gitQueries.worktrees(activeRepoPath, section === "worktrees"),
    refetchInterval: (query) => query.state.data?.length ? 30_000 : false,
  });
  const submodulesQuery = useQuery({
    ...gitQueries.submodules(activeRepoPath, section === "submodules"),
    refetchInterval: (query) => query.state.data?.length ? 30_000 : false,
  });
  const [expandedForeachRepo, setExpandedForeachRepo] = useState<string | null>(null);
  const foreachOpen = Boolean(activeRepoPath && expandedForeachRepo === activeRepoPath);
  const hasNested = submodulesQuery.data?.some((module) => module.isRecursive) ?? false;
  const foreachStatusQuery = useQuery({
    ...gitQueries.submoduleForeachStatus(
      activeRepoPath,
      true,
      section === "submodules" && foreachOpen && hasNested,
    ),
    refetchInterval: 30_000,
  });
  const updateSubmodule = useMutation(gitMutations.updateSubmodule(queryClient, activeRepoPath));
  const addSubmodule = useMutation(gitMutations.addSubmodule(queryClient, activeRepoPath));
  const syncSubmodules = useMutation(gitMutations.syncSubmodules(queryClient, activeRepoPath));
  const bumpSubmodule = useMutation(gitMutations.bumpSubmodule(queryClient, activeRepoPath));
  const submoduleInitUpdate = useMutation(gitMutations.submoduleInitUpdate(queryClient, activeRepoPath));
  const submoduleSetBranch = useMutation(gitMutations.submoduleSetBranch(queryClient, activeRepoPath));
  const pruneWorktrees = useMutation(gitMutations.pruneWorktrees(queryClient, activeRepoPath));
  const pruneWorktreesDryRun = useMutation(gitMutations.pruneWorktreesDryRun(activeRepoPath));
  const createWorktree = useMutation(gitMutations.createWorktree(queryClient, activeRepoPath));
  const removeWorktree = useMutation(gitMutations.removeWorktree(queryClient, activeRepoPath));
  const removeWorktreeDryRun = useMutation(gitMutations.removeWorktreeDryRun(activeRepoPath));
  const moveWorktree = useMutation(gitMutations.moveWorktree(queryClient, activeRepoPath));
  const lockWorktree = useMutation(gitMutations.lockWorktree(queryClient, activeRepoPath));
  const unlockWorktree = useMutation(gitMutations.unlockWorktree(queryClient, activeRepoPath));
  const repairWorktree = useMutation(gitMutations.repairWorktree(queryClient, activeRepoPath));
  const repairWorktreeDryRun = useMutation(gitMutations.repairWorktreeDryRun(activeRepoPath));
  const openRepository = useMutation(gitMutations.openRepository(queryClient, setActiveRepoPath));
  const openSubmodule = useMutation(gitMutations.openSubmodule(activeRepoPath));
  const [actionError, setActionError] = useState<string | null>(null);
  const activeWorkspaceSection = section;
  const setActiveWorkspaceSection = (next: WorkspaceSection) => {
    if (next !== activeWorkspaceSection) setActiveView(next);
  };
  const [worktreeFilter, setWorktreeFilter] = useState("");
  const [submoduleFilter, setSubmoduleFilter] = useState("");
  const [prunePreviewPaths, setPrunePreviewPaths] = useState<string[]>([]);
  const [repairPreviewPath, setRepairPreviewPath] = useState<string | null>(null);
  const [repairPreviewLines, setRepairPreviewLines] = useState<string[]>([]);
  const [isAddSubmoduleOpen, setIsAddSubmoduleOpen] = useState(false);
  const [addSubmoduleForm, setAddSubmoduleForm] = useState<AddSubmoduleForm>(
    EMPTY_ADD_SUBMODULE_FORM,
  );
  const [isCreateWorktreeOpen, setIsCreateWorktreeOpen] = useState(false);
  const [createWorktreeForm, setCreateWorktreeForm] =
    useState<CreateWorktreeForm>(EMPTY_CREATE_WORKTREE_FORM);
  const [forceRemoval, setForceRemoval] = useState<WorktreeRemoval | null>(null);
  const [typedRemovalPath, setTypedRemovalPath] = useState("");
  const [updateReview, setUpdateReview] = useState<SubmoduleUpdate | null>(null);
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const rememberDialogTrigger = () => {
    dialogTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  const dialogOpen = isCreateWorktreeOpen || isAddSubmoduleOpen || !!forceRemoval || !!updateReview;
  useEffect(() => {
    if (!dialogOpen) return;
    const trigger = dialogTrigger.current;
    return () => trigger?.focus();
  }, [dialogOpen]);

  const handleDialogKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (isCreateWorktreeOpen) closeCreateWorktreeDialog();
      else if (isAddSubmoduleOpen) closeAddSubmoduleDialog();
      else if (forceRemoval) setForceRemoval(null);
      else setUpdateReview(null);
      event.stopPropagation();
    }
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>(
      'input:not(:disabled), button:not(:disabled), [tabindex="0"]',
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  const foreachRows = !foreachOpen ? [] : hasNested
    ? foreachStatusQuery.data ?? []
    : submodulesQuery.data?.map((module) => module.checkout) ?? [];
  const allWorktreeRows = activeRepoPath ? (worktreesQuery.data ?? []).map((worktree) => toWorktreeRow(worktree, activeRepoPath)) : [];
  const allSubmoduleRows = (submodulesQuery.data ?? []).map(toSubmoduleRow);
  const worktreeRows = allWorktreeRows.filter((row) => rowMatchesFilter([row.name, row.path, row.branch, row.status, row.lockReason], worktreeFilter));
  const submoduleRows = allSubmoduleRows.filter((row) => rowMatchesFilter([row.name, row.path, row.url, row.branch, row.status], submoduleFilter));
  const selectedWorktree = worktreeRows.find((worktree) => worktree.path === selectedWorktreePath) ?? worktreeRows.find((worktree) => worktree.prunable || worktree.isDetached || worktree.isLocked) ?? worktreeRows.find((worktree) => !worktree.isCurrent) ?? worktreeRows[0] ?? null;
  const selectedSubmodule = submoduleRows.find((submodule) => submodule.path === selectedSubmodulePath) ?? submoduleRows.find((submodule) => !submodule.isInitialized || submodule.behind > 0 || submodule.hasChanges) ?? submoduleRows[0] ?? null;
  const outdatedSubmodules = allSubmoduleRows.filter((submodule) => submodule.behind > 0).length;
  const dirtyWorktrees = allWorktreeRows.filter((worktree) => worktree.modifiedFiles > 0 || worktree.stagedFiles > 0).length;
  const lockedWorktrees = allWorktreeRows.filter((worktree) => worktree.isLocked).length;
  const detachedWorktrees = allWorktreeRows.filter((worktree) => worktree.isDetached).length;
  const isSubmoduleMutating = addSubmodule.isPending || updateSubmodule.isPending || syncSubmodules.isPending || bumpSubmodule.isPending || submoduleInitUpdate.isPending || submoduleSetBranch.isPending;
  const mutationError = addSubmodule.error ?? updateSubmodule.error ?? syncSubmodules.error ?? bumpSubmodule.error ?? submoduleInitUpdate.error ?? submoduleSetBranch.error ?? foreachStatusQuery.error;
  const canMutateSubmodules = allSubmoduleRows.length > 0 && !isSubmoduleMutating;
  const isWorktreeMutating = createWorktree.isPending || removeWorktreeDryRun.isPending || removeWorktree.isPending || pruneWorktrees.isPending || moveWorktree.isPending || lockWorktree.isPending || unlockWorktree.isPending || repairWorktree.isPending;
  const worktreeMutationError = createWorktree.error ?? removeWorktreeDryRun.error ?? removeWorktree.error ?? openRepository.error ?? pruneWorktrees.error ?? pruneWorktreesDryRun.error ?? moveWorktree.error ?? lockWorktree.error ?? unlockWorktree.error ?? repairWorktree.error ?? repairWorktreeDryRun.error;
  const worktreeError = actionError ?? (worktreeMutationError ? formatAppError(worktreeMutationError) : null);

  const openCreateWorktreeDialog = () => {
    rememberDialogTrigger();
    createWorktree.reset();
    setActionError(null);
    setCreateWorktreeForm(EMPTY_CREATE_WORKTREE_FORM);
    setIsCreateWorktreeOpen(true);
  };

  const closeCreateWorktreeDialog = () => {
    if (createWorktree.isPending) return;
    setIsCreateWorktreeOpen(false);
  };

  const handleCreateWorktree = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeRepoPath) return;
    const path = createWorktreeForm.path.trim();
    if (!path) {
      setActionError("Worktree path is required.");
      return;
    }
    const branch = createWorktreeForm.branch.trim() || null;
    setActionError(null);
    createWorktree.mutate(
      {
        path,
        branch,
        createBranch: Boolean(branch && createWorktreeForm.createBranch),
      },
      {
        onSuccess: () => {
          setCreateWorktreeForm(EMPTY_CREATE_WORKTREE_FORM);
          setIsCreateWorktreeOpen(false);
        },
      },
    );
  };

  const handleOpenWorktree = (worktreePath: string) => {
    setActionError(null);
    openRepository.mutate(worktreePath);
  };

  const handleMoveWorktree = async (row: WorktreeRow, destination: string) => {
    const newPath = destination.trim();
    if (!newPath || newPath === row.path) return;
    if (!(await appDialog.confirm(
      `Move worktree\n\nFrom: ${row.path}\nTo: ${newPath}?`,
      "Move worktree?",
    ))) return;
    setActionError(null);
    if (useAppStore.getState().activeRepoPath === activeRepoPath) moveWorktree.mutate({ path: row.path, newPath });
  };

  const handleLockWorktree = (row: WorktreeRow, reason: string) => {
    setActionError(null);
    lockWorktree.mutate({ path: row.path, reason: reason.trim() || null });
  };

  const handleUnlockWorktree = async (row: WorktreeRow) => {
    if (!(await appDialog.confirm(`Unlock worktree at ${row.path}?`, "Unlock worktree?"))) return;
    setActionError(null);
    unlockWorktree.mutate(row.path);
  };

  const handleRepairWorktree = async (row: WorktreeRow) => {
    const detail = repairPreviewPath === row.path && repairPreviewLines.length > 0
      ? `\n\nLast repair preview:\n${previewList(repairPreviewLines)}`
      : "";
    if (!(await appDialog.confirm(
      `Repair Git metadata for worktree at ${row.path}?${detail}`,
      "Repair worktree?",
    ))) return;
    setActionError(null);
    repairWorktree.mutate(row.path, {
      onSuccess: (job) => {
        setRepairPreviewPath(row.path);
        setRepairPreviewLines([`${job.title} queued. Track progress in the command log.`]);
      },
    });
  };

  const handlePreviewRepair = async (row: WorktreeRow) => {
    setActionError(null);
    try {
      const lines = await repairWorktreeDryRun.mutateAsync(row.path);
      setRepairPreviewPath(row.path);
      setRepairPreviewLines(lines);
      if (lines.length === 0) {
        await appDialog.alert("Repair dry run did not report any worktree link changes.", "No repair needed");
      }
    } catch (error) {
      setActionError(formatAppError(error));
    }
  };

  const handleRemoveWorktree = async (row: WorktreeRow, force: boolean) => {
    if (!activeRepoPath || row.isCurrent) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const worktreePath = row.path;
    setActionError(null);
    let dryRunLines: string[];
    try {
      dryRunLines = await removeWorktreeDryRun.mutateAsync({ path: worktreePath, force });
    } catch (error) {
      setActionError(formatAppError(error));
      return;
    }

    if (useAppStore.getState().activeRepoPath !== activeRepoPath) return;
    const detail = worktreeRemovalDetails(row, dryRunLines);
    if (force) {
      dialogTrigger.current = trigger;
      setTypedRemovalPath("");
      setForceRemoval({ repoPath: activeRepoPath, row, detail });
      return;
    }
    if (!(await appDialog.confirm(
      `Remove worktree at ${worktreePath}?\n\nThis deletes the selected working directory. The current worktree cannot be removed.\n\n${detail}`,
      "Remove worktree?",
    ))) return;
    if (useAppStore.getState().activeRepoPath === activeRepoPath) removeWorktree.mutate({ path: worktreePath, force: false });
  };

  const handlePreviewPrune = async () => {
    setActionError(null);
    try {
      const paths = await pruneWorktreesDryRun.mutateAsync();
      setPrunePreviewPaths(paths);
      if (paths.length === 0) {
        await appDialog.alert("No stale worktree metadata was found by the prune dry run.", "Nothing to prune");
      }
    } catch (error) {
      setActionError(formatAppError(error));
    }
  };

  const handlePruneWorktrees = async () => {
    const message = prunePreviewPaths.length > 0
      ? `Prune these stale worktree records?\n\n${previewList(prunePreviewPaths)}`
      : "Run git worktree prune? Use Preview prune first to see stale records before removing them.";
    if (!(await appDialog.confirm(message, "Prune stale worktrees?", "danger"))) return;
    setActionError(null);
    pruneWorktrees.mutate(undefined, {
      onSuccess: () => setPrunePreviewPaths([]),
    });
  };

  const handleOpenSubmodule = (submodulePath: string) => {
    if (!activeRepoPath) return;
    setActionError(null);
    openSubmodule.mutate(submodulePath, {
      onSuccess: (repoPath) => openRepository.mutate(repoPath),
      onError: (error) => setActionError(formatAppError(error)),
    });
  };

  const openAddSubmoduleDialog = () => {
    rememberDialogTrigger();
    addSubmodule.reset();
    setActionError(null);
    setAddSubmoduleForm(EMPTY_ADD_SUBMODULE_FORM);
    setIsAddSubmoduleOpen(true);
  };

  const closeAddSubmoduleDialog = () => {
    if (addSubmodule.isPending) return;
    setIsAddSubmoduleOpen(false);
  };

  const handleAddSubmodule = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeRepoPath) return;
    const url = addSubmoduleForm.url.trim();
    const path = addSubmoduleForm.path.trim();
    if (!url || !path) {
      setActionError("Submodule URL and relative path are required.");
      return;
    }
    setActionError(null);
    addSubmodule.mutate(
      {
        url,
        path,
        branch: addSubmoduleForm.branch.trim() || null,
        name: addSubmoduleForm.name.trim() || null,
      },
      {
        onSuccess: () => {
          setAddSubmoduleForm(EMPTY_ADD_SUBMODULE_FORM);
          setIsAddSubmoduleOpen(false);
        },
      },
    );
  };

  const handleSubmoduleInitUpdate = (path: string | null) => {
    if (!activeRepoPath) return;
    rememberDialogTrigger();
    setUpdateReview({ repoPath: activeRepoPath, path, remote: false, recursive: true });
  };

  const submitSubmoduleUpdate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!updateReview || updateReview.repoPath !== activeRepoPath || isSubmoduleMutating) return;
    const { path, recursive, remote } = updateReview;
    setActionError(null);
    setUpdateReview(null);
    submoduleInitUpdate.mutate({ path, recursive, remote });
  };

  const handleSetSubmoduleBranch = async (row: SubmoduleRow) => {
    const initial = row.branch === "—" ? "" : row.branch;
    const branch = await appDialog.prompt("Enter the branch to track for this submodule.", initial, "Track submodule branch");
    if (branch === null) return;
    const branchValue = branch.trim();
    if (!branchValue) {
      await appDialog.alert(
        "Enter a branch name to track. Clearing submodule branch tracking is not supported by the current backend.",
        "Branch name required",
      );
      return;
    }
    if (!(await appDialog.confirm(`Track '${branchValue}' for ${row.path}?`, "Change submodule tracking?"))) return;
    setActionError(null);
    submoduleSetBranch.mutate({ path: row.path, branch: branchValue });
  };

  const handleBumpSubmodule = async (row: SubmoduleRow) => {
    if (!(await appDialog.confirm(
      `Stage the current commit of ${row.path} in the parent repository?\n\nRecorded gitlink: ${row.pinnedCommit}\nCurrent checkout: ${row.currentCommit}\n\nThis does not fetch or update the submodule. Review and commit the staged gitlink in Changes. Nested module changes need their own commits first.`,
      "Bump submodule pointer?",
    ))) return;
    setActionError(null);
    bumpSubmodule.mutate({ path: row.path });
  };

  const handlePinnedSubmoduleUpdate = async (row: SubmoduleRow) => {
    if (!(await appDialog.confirm(
      `Update ${row.path} to the commit recorded in the parent index?\n\nParent HEAD gitlink: ${row.pinnedCommit}\nCurrent checkout: ${row.currentCommit}\n${row.recursive === "Yes" ? "Includes nested submodules." : "Selected module only."}\nIf a different gitlink is staged, Git uses that staged commit. No remote branch update or parent commit is performed. Local changes can prevent checkout; review the command log if the update stops partway.`,
      "Update submodule?",
    ))) return;
    setActionError(null);
    updateSubmodule.mutate({ path: row.path, recursive: row.recursive === "Yes" });
  };

  const handleSyncSubmodules = async () => {
    if (!(await appDialog.confirm("Sync all submodule URLs recursively?", "Sync submodule URLs?"))) return;
    syncSubmodules.mutate({ recursive: true });
  };

  const updateRow = updateReview?.path ? allSubmoduleRows.find((row) => row.path === updateReview.path) : undefined;

  return (
    <section className="topology-workspace flex h-full min-h-0 flex-col bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      <header className="topology-header" inert={dialogOpen}>
        <div className="min-w-0">
          <h1>{activeWorkspaceSection === "worktrees" ? "Worktrees" : "Submodules"}</h1>
          <p>{activeWorkspaceSection === "worktrees"
            ? `${allWorktreeRows.length} linked worktrees · ${dirtyWorktrees} with local changes`
            : `${allSubmoduleRows.length} submodules · ${outdatedSubmodules} behind their upstream`}</p>
        </div>
        <nav className="topology-tabs" aria-label="Repository workspace">
          <button type="button" aria-current={activeWorkspaceSection === "worktrees" ? "page" : undefined} onClick={() => setActiveWorkspaceSection("worktrees")}>Worktrees <span>{worktreesQuery.data?.length}</span></button>
          <button type="button" aria-current={activeWorkspaceSection === "submodules" ? "page" : undefined} onClick={() => setActiveWorkspaceSection("submodules")}>Submodules <span>{submodulesQuery.data?.length}</span></button>
        </nav>
      </header>

      <div className="topology-layout">
        <main className="topology-main" inert={dialogOpen}>
          {activeWorkspaceSection === "worktrees" ? (
            <section className="topology-list flex h-full min-h-0 flex-col overflow-hidden">
              <div className="topology-toolbar">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-3">
                    <h2 className="text-base font-semibold">Worktrees</h2>
                    <span className="text-sm text-[var(--color-text-muted)]">{worktreeRows.length} / {allWorktreeRows.length}</span>
                    <QueryNote loading={Boolean(activeRepoPath && worktreesQuery.isLoading)} error={worktreesQuery.error} />
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">{detachedWorktrees} detached · {lockedWorktrees} locked · select a row for move, lock, repair, and remove.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="topology-filter">
                    <Search className="h-4 w-4" />
                    <input aria-label="Filter worktrees" value={worktreeFilter} onChange={(event) => setWorktreeFilter(event.target.value)} placeholder="Filter worktrees" className="min-w-0 flex-1 bg-transparent text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-muted)]" />
                  </label>
                  <Button variant="primary" disabled={!activeRepoPath || isWorktreeMutating} onClick={openCreateWorktreeDialog}>{createWorktree.isPending ? "Creating…" : "Create Worktree"}</Button>
                  <Button variant="secondary" disabled={!activeRepoPath || pruneWorktreesDryRun.isPending} onClick={handlePreviewPrune}>Preview prune</Button>
                  <Button variant="secondary" icon={<RefreshCw className={`h-4 w-4 ${pruneWorktrees.isPending ? "animate-spin" : ""}`} />} disabled={!activeRepoPath || pruneWorktrees.isPending} onClick={handlePruneWorktrees}>Prune stale…</Button>
                </div>
              </div>
              {prunePreviewPaths.length > 0 ? (
                <div className="border-b border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-4 py-3 text-xs text-[var(--color-warning)]">
                  <strong>Prune preview:</strong> {prunePreviewPaths.length} stale worktree record{prunePreviewPaths.length === 1 ? "" : "s"} detected. Confirm prune from the toolbar or review the context panel first.
                </div>
              ) : null}
              <div className="min-h-0 flex-1 overflow-auto">
                <div className={`topology-column-head grid ${WORKTREE_GRID}`}><span>Worktree / branch</span><span>State</span><span>HEAD</span><span>Ahead / behind</span></div>
                {worktreeRows.length > 0 ? (
                  worktreeRows.map((row) => (
                    <div key={row.key} role="group" aria-label={`${row.name}${row.isCurrent ? ", current worktree" : ""}${selectedWorktree?.key === row.key ? ", selected" : ""}`} tabIndex={0} data-selected={selectedWorktree?.key === row.key} className={`topology-row grid ${WORKTREE_GRID}`} onClick={() => setSelectedWorktreePath(row.path)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setSelectedWorktreePath(row.path); } }}>
                      <span className="min-w-0">
                        <span className="topology-row-title"><FolderGit2 /><strong>{row.name}</strong>{row.isCurrent ? <small>Current</small> : null}</span>
                        <span className="topology-row-path" title={row.path}>{row.path}</span>
                        <span className="topology-row-ref" title={row.branch}><GitBranch /> {row.branch} · {row.updated}</span>
                      </span>
                      <span className="topology-state"><span><StatusDot status={row.status} /> {row.prunable ? "Prunable" : row.status}</span>{row.modifiedFiles || row.stagedFiles ? <small>{row.modifiedFiles} modified · {row.stagedFiles} staged</small> : null}{row.isLocked ? <small title={row.lockReason ?? undefined}>{row.lockReason || "Locked"}</small> : null}</span>
                      <code title={row.head}>{shortHash(row.head)}</code>
                      <span className="topology-row-tail"><span>{row.aheadBehind}</span>
                        <Button variant="secondary" size="sm" disabled={openRepository.isPending} onClick={(event) => { event.stopPropagation(); handleOpenWorktree(row.path); }}><TerminalSquare className="h-3 w-3" />{row.action}</Button>
                      </span>
                    </div>
                  ))
                ) : (
                  <EmptyState title={worktreeFilter.trim() && allWorktreeRows.length ? "No worktrees match your filter." : activeRepoPath ? "No worktrees returned by the repository." : "Open a repository to load worktrees."} />
                )}
              </div>
              <p className="topology-footnote" role={worktreeError ? "alert" : undefined}>{worktreeError ?? "Linked directories share Git objects, not local edits. Select a worktree to manage its location and metadata."}</p>
            </section>
          ) : (
            <section className="topology-list flex h-full min-h-0 flex-col overflow-hidden">
              <div className="topology-toolbar">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-3">
                    <h2 className="text-base font-semibold">Submodules</h2>
                    <span className="text-sm text-[var(--color-text-muted)]">{submoduleRows.length} / {allSubmoduleRows.length}</span>
                    <QueryNote loading={Boolean(activeRepoPath && (submodulesQuery.isLoading || foreachStatusQuery.isLoading))} error={submodulesQuery.error ?? mutationError} />
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">Pinned is the parent gitlink; current is the module checkout. Updates run only when requested.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="topology-filter">
                    <Search className="h-4 w-4" />
                    <input aria-label="Filter submodules" value={submoduleFilter} onChange={(event) => setSubmoduleFilter(event.target.value)} placeholder="Filter submodules" className="min-w-0 flex-1 bg-transparent text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-muted)]" />
                  </label>
                  <Button variant="primary" disabled={!activeRepoPath || isSubmoduleMutating} onClick={openAddSubmoduleDialog}>{addSubmodule.isPending ? "Adding…" : "Add Submodule"}</Button>
                  <Button variant="secondary" disabled={!canMutateSubmodules} onClick={() => handleSubmoduleInitUpdate(null)}>Init/update recursive</Button>
                  <Button variant="secondary" disabled={!canMutateSubmodules} onClick={() => void handleSyncSubmodules()}>Sync recursive</Button>
                  <Button variant="secondary" disabled={!activeRepoPath || submodulesQuery.isFetching || foreachStatusQuery.isFetching} onClick={() => {
                    setExpandedForeachRepo(activeRepoPath);
                    void submodulesQuery.refetch();
                    if (hasNested) void foreachStatusQuery.refetch();
                  }}>Refresh foreach</Button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-auto">
                <div className={`topology-column-head grid ${SUBMODULE_GRID}`}><span>Path / tracking</span><span>Pinned</span><span>Current</span><span>State</span></div>
                {submoduleRows.length > 0 ? (
                  submoduleRows.map((row) => (
                    <div key={row.key} role="group" aria-label={`Submodule ${row.path}${selectedSubmodule?.key === row.key ? ", selected" : ""}`} tabIndex={0} data-selected={selectedSubmodule?.key === row.key} className={`topology-row grid ${SUBMODULE_GRID}`} onClick={() => setSelectedSubmodulePath(row.path)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setSelectedSubmodulePath(row.path); } }}>
                      <span className="min-w-0"><span className="topology-row-title"><HardDrive /><strong title={row.path}>{row.path}</strong></span><span className="topology-row-path" title={row.url}>{row.url}</span><span className="topology-row-ref" title={`Checkout: ${row.checkoutRef}`}><GitBranch />{row.checkoutRef} <span title="Ahead / behind checkout upstream"><ArrowUp />{row.ahead} <ArrowDown />{row.behind}</span></span></span>
                      <code title={row.pinnedCommit}>{shortHash(row.pinnedCommit)}</code>
                      <code title={row.currentCommit}>{shortHash(row.currentCommit)}</code>
                      <span className="topology-state"><span><StatusDot status={row.status} /> {row.status}</span>{row.hasChanges ? <small>Local changes</small> : null}
                        <span className="topology-row-actions">
                          <Button variant="secondary" size="sm" disabled={isSubmoduleMutating} onClick={(event) => { event.stopPropagation(); handleSubmoduleInitUpdate(row.path); }}>{row.isInitialized ? "Update" : "Init"}</Button>
                          <Button variant="secondary" size="sm" disabled={openRepository.isPending || openSubmodule.isPending} onClick={(event) => { event.stopPropagation(); handleOpenSubmodule(row.path); }}>Open</Button>
                        </span>
                      </span>
                    </div>
                  ))
                ) : (
                  <EmptyState title={submoduleFilter.trim() && allSubmoduleRows.length ? "No submodules match your filter." : activeRepoPath ? "No submodules returned by the repository." : "Open a repository to load submodules."} />
                )}
              </div>
              {submodulesQuery.data?.length ? (
                <details className="topology-foreach" open={foreachOpen}
                  onToggle={(event) => setExpandedForeachRepo(event.currentTarget.open ? activeRepoPath : null)}>
                  <summary>Recursive foreach status{foreachOpen && !foreachStatusQuery.isLoading ? ` · ${foreachRows.length} entries` : ""}</summary>
                  <div className="topology-foreach-list">
                    <div className="topology-foreach-row topology-foreach-heading"><span>Path</span><span>Branch / HEAD</span><span>Changes</span><span>A / B</span></div>
                    {foreachRows.map((status) => (
                      <div key={status.path} className="topology-foreach-row">
                        <span className="truncate" title={status.path}>{status.path}</span>
                        <span className="truncate" title={status.head ?? undefined}>{status.detached ? `detached ${shortHash(status.head)}` : status.branch ?? "—"}</span>
                        <span>{status.modifiedFiles} modified · {status.stagedFiles} staged</span>
                        <span>{status.ahead} / {status.behind}</span>
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
              <p className="topology-footnote" role={actionError || mutationError ? "alert" : undefined}>{actionError ?? (mutationError ? formatAppError(mutationError) : "Updates and parent gitlink staging are separate actions. No automatic update is performed.")}</p>
            </section>
          )}
        </main>

        <aside className="topology-inspector" inert={dialogOpen}>
          {activeWorkspaceSection === "worktrees" ? (
            <>
              <h3 className="text-sm font-semibold text-[var(--color-text-secondary)]">Selected Worktree</h3>
              {selectedWorktree ? (
                <>
                  <div className="topology-inspector-title"><FolderGit2 /> {selectedWorktree.name}{selectedWorktree.isCurrent ? <small>Current</small> : null}</div>
                  <p className="topology-inspector-path">{selectedWorktree.path}</p>
                  <div className="topology-meta">
                    <p>Branch <span>{selectedWorktree.branch}</span></p>
                    <p className="flex justify-between">HEAD <span className="font-mono" title={selectedWorktree.head}>{shortHash(selectedWorktree.head)}</span></p>
                    <p className="flex justify-between">Status <span className={selectedWorktree.status === "Clean" ? "text-[var(--color-success)]" : "text-[var(--color-warning)]"}>{selectedWorktree.prunable ? "Prunable" : selectedWorktree.status}</span></p>
                    <p className="flex justify-between">Changes <span>{selectedWorktree.modifiedFiles} modified · {selectedWorktree.stagedFiles} staged</span></p>
                    <p className="flex justify-between">Ahead / Behind <span>{selectedWorktree.aheadBehind}</span></p>
                    <p className="flex justify-between">Detached <span>{selectedWorktree.isDetached ? "Yes" : "No"}</span></p>
                    <p className="flex justify-between">Locked <span>{selectedWorktree.isLocked ? selectedWorktree.lockReason || "Yes" : "No"}</span></p>
                  </div>
                  <h4 className="topology-subheading">Location and lock</h4>
                  {selectedWorktree.isDetached ? <p className="mt-4 rounded-md border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 text-xs text-[var(--color-warning)]">Detached worktree: avoid commits here unless you intentionally want detached HEAD work.</p> : null}
                  <div className="topology-maintenance" key={selectedWorktree.path}>
                    <Button variant="secondary" disabled={openRepository.isPending} onClick={() => handleOpenWorktree(selectedWorktree.path)}><TerminalSquare className="h-4 w-4" /> Open</Button>
                    <form onSubmit={(event) => {
                      event.preventDefault();
                      const destination = new FormData(event.currentTarget).get("destination");
                      if (!isWorktreeMutating && typeof destination === "string") void handleMoveWorktree(selectedWorktree, destination);
                    }}>
                      <label>New worktree path<input name="destination" placeholder={selectedWorktree.path} required /></label>
                      <Button type="submit" variant="secondary" disabled={isWorktreeMutating}>Review move…</Button>
                    </form>
                    {selectedWorktree.isLocked ? (
                      <Button variant="secondary" disabled={isWorktreeMutating} onClick={() => void handleUnlockWorktree(selectedWorktree)}>Unlock</Button>
                    ) : (
                      <form onSubmit={(event) => {
                        event.preventDefault();
                        const reason = new FormData(event.currentTarget).get("reason");
                        if (!isWorktreeMutating && typeof reason === "string") handleLockWorktree(selectedWorktree, reason);
                      }}>
                        <label>Lock reason (optional)<input name="reason" /></label>
                        <Button type="submit" variant="secondary" disabled={isWorktreeMutating}>Lock worktree</Button>
                      </form>
                    )}
                  </div>
                  <h4 className="topology-subheading">Repair and prune previews</h4>
                  <p className="topology-footnote">Repair checks linked-worktree administrative paths. Prune removes stale metadata, not live directories.</p>
                  <div className="topology-actions">
                    <Button variant="secondary" className="w-full" disabled={repairWorktreeDryRun.isPending} onClick={() => handlePreviewRepair(selectedWorktree)}>Preview repair</Button>
                    <Button variant="secondary" className="w-full" disabled={isWorktreeMutating || repairWorktreeDryRun.isPending} onClick={() => handleRepairWorktree(selectedWorktree)}>Repair…</Button>
                  </div>
                  <h4 className="topology-subheading">Remove working directory</h4>
                  <div className="topology-actions">
                    <Button variant="secondary" className="w-full" disabled={selectedWorktree.isCurrent || removeWorktreeDryRun.isPending || removeWorktree.isPending} onClick={() => void handleRemoveWorktree(selectedWorktree, false)}>Remove</Button>
                    <Button variant="danger" className="w-full" disabled={selectedWorktree.isCurrent || removeWorktreeDryRun.isPending || removeWorktree.isPending} onClick={() => void handleRemoveWorktree(selectedWorktree, true)}>Force remove</Button>
                  </div>
                  {prunePreviewPaths.length > 0 || repairPreviewLines.length > 0 ? (
                    <div className="mt-5 rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-3">
                      <h4 className="text-sm font-semibold">Preview detail</h4>
                      {prunePreviewPaths.length > 0 ? <pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded border border-[var(--color-border-muted)] bg-[var(--color-bg-primary)] p-2 text-xs text-[var(--color-text-secondary)]">{previewList(prunePreviewPaths)}</pre> : null}
                      {repairPreviewLines.length > 0 ? <pre className="mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded border border-[var(--color-border-muted)] bg-[var(--color-bg-primary)] p-2 text-xs text-[var(--color-text-secondary)]">{repairPreviewPath ? `Repair preview for ${repairPreviewPath}\n` : ""}{previewList(repairPreviewLines)}</pre> : null}
                    </div>
                  ) : null}
                </>
              ) : <p className="mt-4 text-sm text-[var(--color-text-muted)]">No worktree selected.</p>}
            </>
          ) : (
            <>
              <h3 className="text-sm font-semibold text-[var(--color-text-secondary)]">Selected Submodule</h3>
              {selectedSubmodule ? (
                <>
                  <div className="topology-inspector-title"><HardDrive /> {selectedSubmodule.name}</div>
                  <p className="mt-2 break-all font-mono text-xs">{selectedSubmodule.path}</p>
                  <p className="mt-2 break-all text-xs text-[var(--color-text-secondary)]">{selectedSubmodule.url}</p>
                  <div className="topology-meta">
                    <p className="flex justify-between">Pinned <span className="font-mono" title={selectedSubmodule.pinnedCommit}>{shortHash(selectedSubmodule.pinnedCommit)}</span></p>
                    <p className="flex justify-between">Current <span className="font-mono" title={selectedSubmodule.currentCommit}>{shortHash(selectedSubmodule.currentCommit)}</span></p>
                    <p>Tracking branch <span>{selectedSubmodule.branch === "—" ? "Remote default" : selectedSubmodule.branch}</span></p>
                    <p>Checkout ref <span>{selectedSubmodule.checkoutRef}</span></p>
                    <p className="flex justify-between">Status <span>{selectedSubmodule.status}</span></p>
                    <p className="flex justify-between">Ahead / Behind <span>{selectedSubmodule.ahead}/{selectedSubmodule.behind}</span></p>
                    <p className="flex justify-between">Nested recursive <span>{selectedSubmodule.recursive}</span></p>
                    <p className="flex justify-between">Initialized <span>{selectedSubmodule.isInitialized ? "Yes" : "No"}</span></p>
                    <p>Module changes <span>{selectedSubmodule.checkout.modifiedFiles} modified · {selectedSubmodule.checkout.stagedFiles} staged</span></p>
                    {selectedSubmodule.hasChanges ? <p>Parent status <span>Module changes or changed gitlink</span></p> : null}
                  </div>
                  {selectedSubmodule.behind > 0 ? <p className="mt-4 rounded-md border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 text-xs text-[var(--color-warning)]"><AlertCircle className="mr-2 inline h-4 w-4" /> {selectedSubmodule.name} is {selectedSubmodule.behind} commits behind its checkout upstream.</p> : null}
                  <div className="topology-actions">
                    <Button variant="secondary" className="w-full" disabled={openRepository.isPending} onClick={() => handleOpenSubmodule(selectedSubmodule.path)}><GitCommitHorizontal className="h-4 w-4" /> Open</Button>
                    <Button variant="secondary" className="w-full" disabled={isSubmoduleMutating} onClick={() => handleSetSubmoduleBranch(selectedSubmodule)}>Track branch</Button>
                    <Button variant="secondary" className="w-full" disabled={isSubmoduleMutating} onClick={() => handleSubmoduleInitUpdate(selectedSubmodule.path)}>Init/update</Button>
                    <Button variant="secondary" className="w-full" disabled={isSubmoduleMutating} onClick={() => handlePinnedSubmoduleUpdate(selectedSubmodule)}>Pinned update</Button>
                    <Button variant="secondary" className="w-full" disabled={isSubmoduleMutating || !selectedSubmodule.isInitialized || selectedSubmodule.currentCommit === "—"} onClick={() => handleBumpSubmodule(selectedSubmodule)}>Bump parent</Button>
                  </div>
                  <div className="mt-5 rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-3 text-xs text-[var(--color-text-secondary)]">
                    <div className="font-semibold text-[var(--color-text-primary)]">Update and record separately</div>
                    <p className="mt-2">Pinned update restores the recorded gitlink. Init/update lets you choose the pinned commit or tracked remote tip, including nested modules. Bump parent stages the current checkout only; review and commit it in Changes.</p>
                    <p className="mt-2">A failed recursive update can leave some modules updated. Inspect foreach status and the command log before retrying. No automatic update or parent commit is performed.</p>
                  </div>
                </>
              ) : <p className="mt-4 text-sm text-[var(--color-text-muted)]">No submodule selected.</p>}
            </>
          )}
        </aside>
      </div>
      {isCreateWorktreeOpen ? (
        <div className="topology-overlay">
          <form
            onSubmit={handleCreateWorktree}
            role="dialog"
            aria-modal="true"
            aria-labelledby="topology-create-title"
            onKeyDown={handleDialogKeyDown}
            className="topology-dialog"
          >
            <header className="topology-dialog-head">
              <p>Worktrees / Create worktree</p>
              <h2 id="topology-create-title">Create worktree</h2>
              <p>Create another working directory from an existing branch or commit, or create a new branch.</p>
            </header>
            <div className="topology-dialog-body">
              <label className="grid gap-2 text-sm">
                <span className="font-medium">Worktree path</span>
                <input
                  autoFocus
                  value={createWorktreeForm.path}
                  onChange={(event) =>
                    setCreateWorktreeForm((form) => ({
                      ...form,
                      path: event.target.value,
                    }))
                  }
                  placeholder="../feature-worktree"
                />
              </label>
              <label className="grid gap-2 text-sm">
                <span className="font-medium">Branch or commit (optional)</span>
                <input
                  value={createWorktreeForm.branch}
                  onChange={(event) =>
                    setCreateWorktreeForm((form) => ({
                      ...form,
                      branch: event.target.value,
                    }))
                  }
                  placeholder="feature/my-work (optional)"
                />
              </label>
              <label className="topology-choice">
                <input
                  type="checkbox"
                  checked={createWorktreeForm.createBranch}
                  disabled={!createWorktreeForm.branch.trim()}
                  onChange={(event) =>
                    setCreateWorktreeForm((form) => ({
                      ...form,
                      createBranch: event.target.checked,
                    }))
                  }
                />
                Create branch if it does not exist
              </label>
              <div className="topology-preview">
                <strong>Command preview</strong>
                <code className="mt-1 block">
                  git worktree add{" "}
                  {createWorktreeForm.createBranch && createWorktreeForm.branch.trim() ? `-b ${previewArgument(createWorktreeForm.branch, "<branch>")} ` : ""}
                  {previewArgument(createWorktreeForm.path, "<path>")}
                  {!createWorktreeForm.createBranch && createWorktreeForm.branch.trim() ? ` ${previewArgument(createWorktreeForm.branch, "<ref>")}` : ""}
                </code>
              </div>
              {actionError || createWorktree.error ? (
                <div role="alert" className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] p-3 text-sm text-[var(--color-danger)]">
                  {actionError ?? formatAppError(createWorktree.error)}
                </div>
              ) : null}
            </div>
            <footer className="topology-dialog-footer">
              <p className="text-xs text-[var(--color-text-muted)]">
                Path is required. Branch or commit is optional.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closeCreateWorktreeDialog}
                  disabled={createWorktree.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    createWorktree.isPending || !createWorktreeForm.path.trim()
                  }
                >
                  {createWorktree.isPending ? "Creating…" : "Create worktree"}
                </Button>
              </div>
            </footer>
          </form>
        </div>
      ) : null}
      {isAddSubmoduleOpen ? (
        <div className="topology-overlay">
          <form
            onSubmit={handleAddSubmodule}
            role="dialog"
            aria-modal="true"
            aria-labelledby="topology-add-title"
            onKeyDown={handleDialogKeyDown}
            className="topology-dialog"
          >
            <header className="topology-dialog-head">
              <p>Submodules / Add submodule</p>
              <h2 id="topology-add-title">Add submodule</h2>
              <p>Link a repository into this workspace. Review and commit the generated .gitmodules entry and gitlink in the parent afterward.</p>
            </header>
            <div className="topology-dialog-body">
              <label className="grid gap-2 text-sm">
                <span className="font-medium">Repository URL</span>
                <input
                  autoFocus
                  value={addSubmoduleForm.url}
                  onChange={(event) =>
                    setAddSubmoduleForm((form) => ({
                      ...form,
                      url: event.target.value,
                    }))
                  }
                  placeholder="https://github.com/org/repo.git"
                />
              </label>
              <div className="topology-form-pair">
                <label className="grid gap-2 text-sm">
                  <span className="font-medium">Relative path</span>
                  <input
                    value={addSubmoduleForm.path}
                    onChange={(event) =>
                      setAddSubmoduleForm((form) => ({
                        ...form,
                        path: event.target.value,
                      }))
                    }
                    placeholder="libs/ui-kit"
                  />
                </label>
                <label className="grid gap-2 text-sm">
                  <span className="font-medium">Branch to track (optional)</span>
                  <input
                    value={addSubmoduleForm.branch}
                    onChange={(event) =>
                      setAddSubmoduleForm((form) => ({
                        ...form,
                        branch: event.target.value,
                      }))
                    }
                    placeholder="main (optional)"
                  />
                </label>
              </div>
              <label className="grid gap-2 text-sm">
                <span className="font-medium">Display name (optional)</span>
                <input
                  value={addSubmoduleForm.name}
                  onChange={(event) =>
                    setAddSubmoduleForm((form) => ({
                      ...form,
                      name: event.target.value,
                    }))
                  }
                  placeholder="ui-kit (optional)"
                />
              </label>
              <div className="topology-preview">
                <strong>Command preview</strong>
                <code className="mt-1 block">
                  git submodule add
                  {addSubmoduleForm.branch.trim() ? ` --branch ${previewArgument(addSubmoduleForm.branch, "<branch>")}` : ""}
                  {addSubmoduleForm.name.trim() ? ` --name ${previewArgument(addSubmoduleForm.name, "<name>")}` : ""}{" "}
                  -- {previewArgument(addSubmoduleForm.url, "<repository-url>")}{" "}
                  {previewArgument(addSubmoduleForm.path, "<relative-path>")}
                </code>
              </div>
              {actionError || addSubmodule.error ? (
                <div role="alert" className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] p-3 text-sm text-[var(--color-danger)]">
                  {actionError ?? formatAppError(addSubmodule.error)}
                </div>
              ) : null}
            </div>
            <footer className="topology-dialog-footer">
              <p className="text-xs text-[var(--color-text-muted)]">
                URL and path are required. Branch and display name are optional.
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={closeAddSubmoduleDialog}
                  disabled={addSubmodule.isPending}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    addSubmodule.isPending ||
                    !addSubmoduleForm.url.trim() ||
                    !addSubmoduleForm.path.trim()
                  }
                >
                  {addSubmodule.isPending ? "Adding…" : "Add submodule"}
                </Button>
              </div>
            </footer>
          </form>
        </div>
      ) : null}
      {forceRemoval ? (
        <div className="topology-overlay">
          <form className="topology-dialog" role="dialog" aria-modal="true" aria-labelledby="topology-remove-title" onKeyDown={handleDialogKeyDown} onSubmit={(event) => {
            event.preventDefault();
            if (forceRemoval.repoPath !== activeRepoPath || isWorktreeMutating || typedRemovalPath !== forceRemoval.row.path) return;
            setForceRemoval(null);
            removeWorktree.mutate({ path: forceRemoval.row.path, force: true });
          }}>
            <header className="topology-dialog-head">
              <p>Worktrees / Review force removal</p>
              <h2 id="topology-remove-title">Force remove {forceRemoval.row.name}?</h2>
              <p className="topology-danger">This deletes the selected working directory, including local changes. The current worktree cannot be removed.</p>
            </header>
            <div className="topology-dialog-body">
              <div className="topology-inspector-path">{forceRemoval.row.path}</div>
              <pre className="topology-preview">{forceRemoval.detail}</pre>
              <label>Type the exact worktree path<input autoFocus value={typedRemovalPath} onChange={(event) => setTypedRemovalPath(event.target.value)} /></label>
            </div>
            <footer className="topology-dialog-footer">
              <Button type="button" variant="secondary" onClick={() => setForceRemoval(null)}>Cancel</Button>
              <Button type="submit" variant="danger" disabled={forceRemoval.repoPath !== activeRepoPath || isWorktreeMutating || typedRemovalPath !== forceRemoval.row.path}>Force remove worktree</Button>
            </footer>
          </form>
        </div>
      ) : null}
      {updateReview ? (
        <div className="topology-overlay">
          <form className="topology-dialog" role="dialog" aria-modal="true" aria-labelledby="topology-update-title" onSubmit={submitSubmoduleUpdate} onKeyDown={handleDialogKeyDown}>
            <header className="topology-dialog-head">
              <p>Submodules / {updateReview.path ?? "All submodules"}</p>
              <h2 id="topology-update-title">Choose the update target</h2>
            </header>
            <div className="topology-dialog-body">
              <fieldset>
                <legend className="sr-only">Update target</legend>
                <label className="topology-choice">
                  <input autoFocus type="radio" name="topology-update-target" checked={!updateReview.remote} onChange={() => setUpdateReview({ ...updateReview, remote: false })} />
                  <span><strong>Pinned commit</strong><small>Restore the commit recorded in the parent index. A staged gitlink takes precedence over the gitlink in HEAD.</small></span>
                </label>
                <label className="topology-choice">
                  <input type="radio" name="topology-update-target" checked={updateReview.remote} onChange={() => setUpdateReview({ ...updateReview, remote: true })} />
                  <span><strong>Tracked remote branch</strong><small>Fetch and update to the configured remote branch tip.</small></span>
                </label>
              </fieldset>
              <label className="topology-choice">
                <input type="checkbox" checked={updateReview.recursive} onChange={(event) => setUpdateReview({ ...updateReview, recursive: event.target.checked })} />
                Include nested submodules
              </label>
              <section className="topology-preview">
                <strong>Record the change separately</strong>
                {updateRow ? (
                  <div className="topology-meta">
                    <p>Parent gitlink <code title={updateRow.pinnedCommit}>{shortHash(updateRow.pinnedCommit)}</code></p>
                    <p>Current checkout <code title={updateRow.currentCommit}>{shortHash(updateRow.currentCommit)}</code></p>
                    <p>Tracking branch <span>{updateRow.branch === "—" ? "Remote default" : updateRow.branch}</span></p>
                    <p>Upstream ahead / behind <span>{updateRow.ahead} / {updateRow.behind}</span></p>
                    {updateRow.hasChanges ? <p className="topology-danger">The module or its parent gitlink has local changes.</p> : null}
                  </div>
                ) : null}
                <p>Use Bump parent after updating to stage the new gitlink. Review and commit it in Changes. Nested module changes need their own commits first.</p>
              </section>
              <p className="topology-footnote">An update can stop after changing some modules. Inspect foreach status and the command log before retrying.</p>
            </div>
            <footer className="topology-dialog-footer">
              <Button type="button" variant="secondary" onClick={() => setUpdateReview(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={updateReview.repoPath !== activeRepoPath || isSubmoduleMutating}>{updateReview.remote ? "Update to tracked tip" : "Update to pinned commit"}</Button>
            </footer>
          </form>
        </div>
      ) : null}
    </section>
  );
}
