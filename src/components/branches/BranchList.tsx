import { useState, type MouseEvent } from "react";
import { useAppStore } from "../../stores/app-store";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { cn } from "../../lib/cn";
import { runBranchPushFlow } from "../../lib/branch-push";
import { formatDryRunPreview } from "../../lib/git-preview";
import {
  ArrowDown,
  ArrowUp,
  ArrowRight,
  Check,
  GitBranch,
  GitMerge,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Tag,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { formatRelativeTime } from "../../lib/format";
import { LoadingSpinner } from "../common/LoadingSpinner";
import { BranchSwitchDialog } from "./BranchSwitchDialog";
import { BranchContextMenu } from "./BranchContextMenu";
import { BranchPruneButton } from "./BranchPruneDialog";
import { BranchDeleteDialog } from "./BranchDeleteDialog";
import { appDialog } from "../common/AppDialogProvider";
import { CreatePullRequestDialog } from "../repository/CreatePullRequestDialog";
import { findTrackingLocalBranch, describeBranchActivation, useBranchActivation } from "../../lib/branch-activation";
import type { Branch } from "../../types/git";
import "./BranchList.css";

function remoteNamesFromBranches(branches: Branch[]) {
  return Array.from(
    new Set(
      branches
        .filter((branch) => branch.isRemote)
        .map((branch) => branch.shortName.split("/", 1)[0])
        .filter(Boolean),
    ),
  );
}

function splitRemoteBranch(branch: Branch) {
  const separator = branch.shortName.indexOf("/");
  if (separator < 1) return null;
  return {
    remote: branch.shortName.slice(0, separator),
    branch: branch.shortName.slice(separator + 1),
  };
}

type BranchViewMode = "list" | "grid";

const BRANCH_VIEW_MODE_KEY = "giteye.branches.viewMode";

function initialBranchViewMode(): BranchViewMode {
  try {
    return localStorage.getItem(BRANCH_VIEW_MODE_KEY) === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
}

/** Ref freshness is metadata, not a branch health warning. */
function StalenessChip({ date, label }: { date?: string | null; label: string }) {
  return (
    <span className="branch-ref-age" title={date ? `${label}: ${date}` : `${label}: unknown`}>
      {date ? formatRelativeTime(date) : "No commit date"}
    </span>
  );
}

interface BranchRefProps {
  branch: Branch;
  viewMode: BranchViewMode;
  trackedBy?: string | null;
  activationTitle: string;
  activationPending?: boolean;
  onActivate: () => void;
  onContextMenu: (event: MouseEvent, branch: Branch) => void;
  onMerge?: () => void;
  onPush?: () => void;
  onDelete?: () => void;
}

/** Both layouts share ref identity, tracking details, and the same safe actions. */
function BranchRef({
  branch,
  viewMode,
  trackedBy,
  activationTitle,
  activationPending,
  onActivate,
  onContextMenu,
  onMerge,
  onPush,
  onDelete,
}: BranchRefProps) {
  const { ahead, behind } = branch;
  const rowProps = {
    className: cn("branch-ref", branch.isCurrent && "branch-ref-current"),
    "aria-label": `${branch.shortName}${branch.isCurrent ? ", current branch" : ""}`,
    onDoubleClick: () => { if (!activationPending) onActivate(); },
    onContextMenu: (event: MouseEvent) => onContextMenu(event, branch),
  };
  const identity = (
    <div className="branch-ref-identity">
      <GitBranch className="branch-ref-icon" aria-hidden="true" />
      <span className="branch-ref-name" title={`${branch.shortName} · ${activationTitle}`}>
        {branch.shortName}
      </span>
      {branch.isCurrent && (
        <span className="branch-ref-current-label"><Check aria-hidden="true" /> <span>Current</span></span>
      )}
      {viewMode === "grid" && <StalenessChip date={branch.lastCommitDate} label="Last commit" />}
    </div>
  );
  const upstream = (
    <span className="branch-ref-upstream" title={branch.upstream ?? trackedBy ?? undefined}>
      {branch.isRemote
        ? trackedBy ? `Tracked by ${trackedBy}` : "No local tracking branch"
        : branch.upstream ? `Tracks ${branch.upstream}` : "No upstream"}
    </span>
  );
  const divergence = branch.upstream && (
    <span className="branch-ref-divergence">
      {ahead === null && behind === null ? (
        <span>Comparison unavailable</span>
      ) : (
        <>
          {ahead !== null && ahead > 0 && <span><ArrowUp aria-hidden="true" />{ahead} ahead</span>}
          {behind !== null && behind > 0 && <span><ArrowDown aria-hidden="true" />{behind} behind</span>}
          {!ahead && !behind && <span>In sync</span>}
        </>
      )}
    </span>
  );
  const actions = (
    <div className="branch-ref-actions" onDoubleClick={(event) => event.stopPropagation()}>
      {!branch.isCurrent && (
        <button type="button" onClick={onActivate} disabled={activationPending} title={activationTitle} aria-label={activationTitle}>
          <ArrowRight aria-hidden="true" />
        </button>
      )}
      {onMerge && (
        <button type="button" onClick={onMerge} disabled={activationPending} title={`Merge ${branch.shortName} into current branch`} aria-label={`Merge ${branch.shortName} into current branch`}>
          <GitMerge aria-hidden="true" />
        </button>
      )}
      {onPush && (
        <button type="button" onClick={onPush} disabled={activationPending} title={`Push ${branch.shortName}`} aria-label={`Push ${branch.shortName}`}>
          <UploadCloud aria-hidden="true" />
        </button>
      )}
      {onDelete && (
        <button type="button" className="branch-ref-delete" onClick={onDelete} disabled={activationPending} title={`Delete ${branch.isRemote ? "remote" : "local"} branch ${branch.shortName}`} aria-label={`Delete ${branch.isRemote ? "remote" : "local"} branch ${branch.shortName}`}>
          <Trash2 aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={(event) => onContextMenu(event, branch)}
        aria-label={`Actions for ${branch.shortName}`}
        title={`Actions for ${branch.shortName}`}
        aria-haspopup="menu"
      >
        <MoreHorizontal aria-hidden="true" />
      </button>
    </div>
  );

  if (viewMode === "list") {
    const hasCommitDetails = branch.lastCommitSubject || branch.lastCommitAuthor || branch.lastCommitDate;
    return (
      <div {...rowProps} role="row">
        <div className="branch-ref-list-branch" role="rowheader">{identity}</div>
        <div className="branch-ref-list-commit" role="cell">
          <span className="branch-ref-list-label" aria-hidden="true">Latest commit</span>
          {hasCommitDetails ? (
            <>
              <p className={cn("branch-ref-subject", !branch.lastCommitSubject && "branch-ref-empty")} title={branch.lastCommitSubject ?? undefined}>
                {branch.lastCommitSubject || "No commit subject"}
              </p>
              <div className="branch-ref-list-commit-meta">
                {branch.lastCommitAuthor && (
                  <span className="branch-ref-author" title={branch.lastCommitAuthor}>{branch.lastCommitAuthor}</span>
                )}
                <StalenessChip date={branch.lastCommitDate} label="Last commit" />
              </div>
            </>
          ) : (
            <span className="branch-ref-empty">Commit details unavailable</span>
          )}
        </div>
        <div className="branch-ref-list-upstream" role="cell">
          <span className="branch-ref-list-label" aria-hidden="true">Upstream</span>
          {upstream}
        </div>
        <div className="branch-ref-list-divergence" role="cell">
          <span className="branch-ref-list-label" aria-hidden="true">Ahead / behind</span>
          {divergence || <span className="branch-ref-empty">{branch.isRemote ? "Not applicable" : "Not tracked"}</span>}
        </div>
        <div className="branch-ref-list-actions" role="cell">{actions}</div>
      </div>
    );
  }

  return (
    <article {...rowProps}>
      {identity}
      <div className="branch-ref-tracking">
        {upstream}
        {divergence}
      </div>
      {branch.lastCommitSubject && (
        <p className="branch-ref-subject" title={branch.lastCommitSubject}>{branch.lastCommitSubject}</p>
      )}
      <div className="branch-ref-footer">
        <span className="branch-ref-author" title={branch.lastCommitAuthor ?? undefined}>
          {[
            branch.lastCommitAuthor,
            !branch.isRemote && branch.createdAt ? `created ${formatRelativeTime(branch.createdAt)}` : null,
          ].filter(Boolean).join(" · ")}
        </span>
        {actions}
      </div>
    </article>
  );
}


export function BranchList() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setPendingAdvancedBranchName = useAppStore((s) => s.setPendingAdvancedBranchName);
  const setSelectedCommitHash = useAppStore((s) => s.setSelectedCommitHash);
  const queryClient = useQueryClient();
  const { data: branches, isLoading } = useQuery(gitQueries.branches(activeRepoPath));
  const { data: snapshot } = useQuery(gitQueries.repositorySnapshot(activeRepoPath));
  const { data: tags = [] } = useQuery(gitQueries.tags(activeRepoPath));
  const createMutation = useMutation(gitMutations.createBranch(queryClient, activeRepoPath));
  const fastForwardMutation = useMutation(gitMutations.fastForwardBranch(queryClient, activeRepoPath));
  const mergeMutation = useMutation(gitMutations.mergeBranch(queryClient, activeRepoPath));
  const renameMutation = useMutation(gitMutations.renameBranch(queryClient, activeRepoPath));
  const upstreamMutation = useMutation(gitMutations.setBranchUpstream(queryClient, activeRepoPath));
  const pushBranchMutation = useMutation(gitMutations.pushBranch(queryClient, activeRepoPath));
  const pushBranchDryRunMutation = useMutation(gitMutations.pushBranchDryRun(activeRepoPath));
  const deleteRemoteBranchMutation = useMutation(gitMutations.deleteRemoteBranch(queryClient, activeRepoPath));
  const deleteRemoteBranchDryRunMutation = useMutation(gitMutations.deleteRemoteBranchDryRun(activeRepoPath));
  const branchActivation = useBranchActivation({
    repoPath: activeRepoPath,
    branches: branches ?? [],
    onAdvancedIntegrate: (ref) => {
      setPendingAdvancedBranchName(ref);
      setActiveView("workspace");
    },
  });

  const [newBranchName, setNewBranchName] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [viewMode, setViewMode] = useState<BranchViewMode>(initialBranchViewMode);
  const switchViewMode = (mode: BranchViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(BRANCH_VIEW_MODE_KEY, mode);
    } catch {
      // Storage may be unavailable; the in-memory mode still works.
    }
  };
  const [contextBranch, setContextBranch] = useState<{ branch: Branch; x: number; y: number } | null>(null);
  // Local deletion is owned by BranchDeleteDialog so it can optionally delete
  // the configured tracking remote in the same reviewed flow.
  const [deleteBranchTarget, setDeleteBranchTarget] = useState<Branch | null>(null);
  const [prBranch, setPrBranch] = useState<Branch | null>(null);

  const localBranches = branches?.filter((branch) => !branch.isRemote) ?? [];
  const remoteBranches = branches?.filter((branch) => branch.isRemote) ?? [];
  const remoteNames = remoteNamesFromBranches(branches ?? []);
  const branchMutationError =
    branchActivation.error ??
    createMutation.error ??
    renameMutation.error ??
    upstreamMutation.error ??
    fastForwardMutation.error ??
    mergeMutation.error ??
    pushBranchMutation.error ??
    pushBranchDryRunMutation.error ??
    deleteRemoteBranchMutation.error ??
    deleteRemoteBranchDryRunMutation.error;
  const branchMutationPending =
    branchActivation.isPending ||
    createMutation.isPending ||
    renameMutation.isPending ||
    upstreamMutation.isPending ||
    fastForwardMutation.isPending ||
    mergeMutation.isPending ||
    pushBranchMutation.isPending ||
    pushBranchDryRunMutation.isPending ||
    deleteRemoteBranchMutation.isPending ||
    deleteRemoteBranchDryRunMutation.isPending;
  const isClean = snapshot?.repositoryInfo.isClean ?? true;

  const handleCreate = () => {
    if (!newBranchName.trim()) return;
    createMutation.mutate(
      { name: newBranchName.trim(), checkout: true },
      {
        onSuccess: () => {
          setNewBranchName("");
          setShowCreate(false);
        },
      }
    );
  };

  const trackedByLocal = (branch: Branch): string | null =>
    findTrackingLocalBranch(branch, branches ?? [])?.shortName ?? null;

  const openBranchContextMenu = (event: MouseEvent, branch: Branch) => {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    setContextBranch({
      branch,
      x: event.clientX || bounds.left,
      y: event.clientY || bounds.bottom,
    });
  };

  const createBranchFrom = async (branch: Branch) => {
    const name = await appDialog.prompt(
      `Create a new branch from ${branch.shortName}.`,
      "",
      "New branch name",
    );
    const trimmedName = name?.trim();
    if (!trimmedName) return;
    createMutation.mutate({ name: trimmedName, checkout: false, startPoint: branch.shortName });
  };
  const fastForwardBranch = (branch: Branch) => {
    if (!branch.upstream) return;
    fastForwardMutation.mutate({ branchName: branch.shortName, upstream: branch.upstream });
  };

  const mergeBranch = async (branch: Branch) => {
    if (branch.isCurrent) return;
    if (!(await appDialog.confirm(
      `Merge "${branch.shortName}" into the current branch? Your working tree must be clean.`,
      "Merge branch?",
    ))) return;
    mergeMutation.mutate(branch.shortName);
  };
  const deleteBranch = (branch: Branch) => {
    if (branch.isCurrent || branch.isRemote) return;
    setDeleteBranchTarget(branch);
  };

  const renameBranch = async (branch: Branch) => {
    if (branch.isRemote) return;
    const newName = (await appDialog.prompt(
      `Rename "${branch.shortName}" to:`,
      branch.shortName,
      "Rename branch",
    ))?.trim();
    if (!newName || newName === branch.shortName) return;
    renameMutation.mutate({ oldName: branch.shortName, newName });
  };

  const setBranchUpstream = async (branch: Branch) => {
    if (branch.isRemote) return;
    const defaultUpstream = branch.upstream ?? (remoteNames[0] ? `${remoteNames[0]}/${branch.shortName}` : "");
    const upstream = await appDialog.prompt(
      `Set the upstream for "${branch.shortName}" as remote/branch. Leave empty to clear tracking.`,
      defaultUpstream,
      "Set tracking upstream",
    );
    if (upstream === null) return;
    upstreamMutation.mutate({ branchName: branch.shortName, upstream: upstream.trim() || null });
  };

  const pushBranch = async (branch: Branch, forceWithLease: boolean) => {
    if (branch.isRemote) return;
    await runBranchPushFlow({
      branch,
      remoteNames,
      forceWithLease,
      dryRunPreview: (request) => pushBranchDryRunMutation.mutateAsync(request),
      submitPush: (request) => pushBranchMutation.mutate(request),
    });
  };

  const deleteRemoteBranch = async (branch: Branch) => {
    if (!branch.isRemote) return;
    const parsed = splitRemoteBranch(branch);
    if (!parsed) return;
    const target = `${parsed.remote}/${parsed.branch}`;
    let previewText: string;
    try {
      previewText = formatDryRunPreview(
        await deleteRemoteBranchDryRunMutation.mutateAsync(parsed),
        "Git did not report a ref deletion for this remote branch dry run.",
      );
    } catch (error) {
      await appDialog.alert(
        `Unable to preview remote branch deletion for ${target}: ${formatAppError(error)}`,
        "Remote deletion preview failed",
      );
      return;
    }
    if (!(await appDialog.confirm(
      `Delete remote branch "${target}"?\n\nPreview:\n${previewText}\n\nThis removes it from the remote repository. Recovery: recreate it by pushing any local branch or reflog commit that still points at the deleted tip.`,
      "Delete remote branch?",
      "danger",
    ))) return;
    deleteRemoteBranchMutation.mutate(parsed);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-4">
        <LoadingSpinner size="sm" />
      </div>
    );
  }

  return (
    <div className="branch-browser">
      <div className="branch-browser-header">
        <div className="min-w-0">
          <h2>Branches <span className="branch-browser-total">{localBranches.length + remoteBranches.length}</span></h2>
          <p>Local and remote refs · tags</p>
        </div>
        <div className="branch-browser-tools">
          <BranchPruneButton repoPath={activeRepoPath} />
          <div
            className="branch-view-switch"
            role="group"
            aria-label="Branch layout"
          >
            <button
              type="button"
              onClick={() => switchViewMode("list")}
              aria-pressed={viewMode === "list"}
              title="List view"
              aria-label="List view"
              className={cn(viewMode === "list" && "is-active")}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => switchViewMode("grid")}
              aria-pressed={viewMode === "grid"}
              title="Card grid view with branch details"
              aria-label="Grid view"
              className={cn(viewMode === "grid" && "is-active")}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="branch-create-toggle"
            aria-expanded={showCreate}
            aria-controls="branch-create-form"
            aria-label="Create branch"
            title="Create branch"
          >
            <Plus className="h-4 w-4" />
            <span>New branch</span>
          </button>
        </div>
      </div>

      {(branchMutationPending || branchMutationError) && (
        <div className={cn("border-b border-[var(--color-border)] px-3 py-2 text-xs", branchMutationError ? "text-[var(--color-danger)]" : "text-[var(--color-text-muted)]")}>
          {branchMutationError
            ? formatAppError(branchMutationError)
            : "Updating branches…"}
        </div>
      )}
      {showCreate && (
        <form
          id="branch-create-form"
          className="branch-create-form"
          onSubmit={(event) => { event.preventDefault(); handleCreate(); }}
        >
          <label className="sr-only" htmlFor="new-branch-name">New branch name</label>
          <input
            id="new-branch-name"
            value={newBranchName}
            onChange={(event) => setNewBranchName(event.target.value)}
            placeholder="New branch name…"
            className="giteye-input"
            autoFocus
          />
          <button type="submit" className="giteye-btn giteye-btn-sm" disabled={!newBranchName.trim() || branchMutationPending}>Create & switch</button>
          <button type="button" className="giteye-btn giteye-btn-ghost giteye-btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
        </form>
      )}

      <div className="branch-browser-content">
        {[
          { label: "Local", refs: localBranches },
          { label: "Remote", refs: remoteBranches },
        ].map(({ label, refs }) => (
          <section className="branch-ref-group" key={label} aria-label={`${label} branches`}>
            <h3 className="branch-group-heading">{label}<span>{refs.length}</span></h3>
            {refs.length === 0 ? (
              <p className="branch-group-empty">No {label.toLowerCase()} branches.</p>
            ) : (
              <div
                className={cn("branch-refs", viewMode === "grid" ? "branch-refs-grid" : "branch-refs-list")}
                role={viewMode === "list" ? "table" : undefined}
                aria-label={viewMode === "list" ? `${label} branch details` : undefined}
              >
                {viewMode === "list" && (
                  <div className="branch-ref-list-header" role="row">
                    <span role="columnheader">Branch</span>
                    <span role="columnheader">Latest commit</span>
                    <span role="columnheader">Upstream</span>
                    <span role="columnheader">Ahead / behind</span>
                    <span role="columnheader">Actions</span>
                  </div>
                )}
                {refs.map((branch) => (
                  <BranchRef
                    key={branch.name}
                    branch={branch}
                    viewMode={viewMode}
                    trackedBy={branch.isRemote ? trackedByLocal(branch) : undefined}
                    activationTitle={describeBranchActivation(branch, branches ?? [])}
                    activationPending={branchMutationPending}
                    onActivate={() => branchActivation.activateBranch(branch)}
                    onContextMenu={openBranchContextMenu}
                    onMerge={!branch.isCurrent && !branch.isRemote ? () => void mergeBranch(branch) : undefined}
                    onPush={!branch.isRemote ? () => void pushBranch(branch, false) : undefined}
                    onDelete={!branch.isCurrent ? () => branch.isRemote ? void deleteRemoteBranch(branch) : deleteBranch(branch) : undefined}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
        {tags.length > 0 && (
          <section className="branch-ref-group" aria-label="Tags">
            <h3 className="branch-group-heading">Tags<span>{tags.length}</span></h3>
            {tags.map((tag) => (
              <button
                key={tag.name}
                type="button"
                onDoubleClick={() => {
                  setSelectedCommitHash(tag.commitHash);
                  setActiveView("workspace");
                }}
                onClick={() => setSelectedCommitHash(tag.commitHash)}
                className="branch-tag-row"
                title={`Tag ${tag.name} · ${tag.shortHash} · double-click to inspect commit`}
              >
                <Tag aria-hidden="true" />
                <span>{tag.name}</span>
                <code>{tag.shortHash}</code>
              </button>
            ))}
          </section>
        )}
        <p className="branch-browser-hint">Double-click a ref to activate. Open its actions for tracking, rename and more.</p>
      </div>

      <BranchSwitchDialog
        branch={branchActivation.switchBranch}
        isClean={isClean}
        isPending={branchActivation.switchPending}
        error={branchActivation.switchError}
        followUpNote={branchActivation.switchFollowUp}
        onCancel={branchActivation.cancelSwitch}
        onConfirm={branchActivation.confirmSwitch}
      />
      <BranchContextMenu
        branch={contextBranch?.branch ?? null}
        x={contextBranch?.x ?? 0}
        y={contextBranch?.y ?? 0}
        repoPath={activeRepoPath}
        onRename={renameBranch}
        onSetUpstream={setBranchUpstream}
        onPushBranch={(branch) => pushBranch(branch, false)}
        onForcePushBranch={(branch) => pushBranch(branch, true)}
        onDeleteRemoteBranch={deleteRemoteBranch}
        onCreateFromBranch={createBranchFrom}
        onFastForward={fastForwardBranch}
        onMerge={mergeBranch}
        onAdvancedMergeRebase={(branch) => {
          setPendingAdvancedBranchName(branch.shortName);
          setActiveView("workspace");
        }}
        onCreatePullRequest={setPrBranch}
        onDelete={deleteBranch}
        onClose={() => setContextBranch(null)}
      />
      <CreatePullRequestDialog
        branch={prBranch}
        repoPath={activeRepoPath}
        onClose={() => setPrBranch(null)}
      />
      <BranchDeleteDialog
        branch={deleteBranchTarget}
        repoPath={activeRepoPath}
        onClose={() => setDeleteBranchTarget(null)}
      />
    </div>
  );
}
