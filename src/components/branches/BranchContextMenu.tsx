import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { formatRebasePreview } from "../../lib/git-preview";
import { useExclusiveMenu } from "../../lib/exclusive-menu";
import { gitMutations } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { useBranchPullRequests } from "../../lib/branch-pull-requests";
import { appDialog } from "../common/AppDialogProvider";
import type { Branch, StartRebaseRequest } from "../../types/git";

const enabledMenuItems = 'button[role="menuitem"]:not(:disabled)';

interface BranchContextMenuProps {
  branch: Branch | null;
  x: number;
  y: number;
  repoPath: string | null;
  onRename?: (branch: Branch) => void;
  onSetUpstream?: (branch: Branch) => void;
  onPushBranch?: (branch: Branch) => void;
  onForcePushBranch?: (branch: Branch) => void;
  onDeleteRemoteBranch?: (branch: Branch) => void;
  onCreateFromBranch: (branch: Branch) => void;
  onFastForward: (branch: Branch) => void;
  onMerge: (branch: Branch) => void;
  onAdvancedMergeRebase?: (branch: Branch) => void;
  onCreatePullRequest?: (branch: Branch) => void;
  onDelete?: (branch: Branch) => void;
  onClose: () => void;
}

export function BranchContextMenu({
  branch,
  repoPath,
  x,
  y,
  onCreateFromBranch,
  onFastForward,
  onMerge,
  onAdvancedMergeRebase,
  onCreatePullRequest,
  onDelete,
  onRename,
  onSetUpstream,
  onPushBranch,
  onForcePushBranch,
  onDeleteRemoteBranch,
  onClose,
}: BranchContextMenuProps) {
  const queryClient = useQueryClient();
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const previewRebaseMutation = useMutation(gitMutations.previewRebase(repoPath));
  const rebaseUpstreamMutation = useMutation(
    gitMutations.rebaseUpstream(queryClient, repoPath),
  );
  const { query: pullRequestsQuery, openPullRequest, isCurrentSelection } =
    useBranchPullRequests(repoPath, branch);
  const pullRequests = pullRequestsQuery.data ?? [];
  useExclusiveMenu(Boolean(branch), onClose);

  const branchName = branch?.shortName;
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!branchName || !menu) return;
    const invoker = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (menu.querySelector<HTMLElement>(enabledMenuItems) ?? menu).focus();
    return () => {
      if (document.activeElement === document.body || menu.contains(document.activeElement)) {
        invoker?.focus({ preventScroll: true });
      }
    };
  }, [branchName]);

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(enabledMenuItems));
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const last = buttons.length - 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? last
      : event.key === "ArrowDown" ? (current + 1) % buttons.length
        : current <= 0 ? last : current - 1;
    buttons[next].focus();
  };

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!branchName || !menu) return;

    const updatePosition = () => {
      const { width, height } = menu.getBoundingClientRect();
      setPosition({
        left: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
        top: Math.max(8, Math.min(y, window.innerHeight - height - 8)),
      });
    };

    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    observer.observe(menu);
    window.addEventListener("resize", updatePosition);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updatePosition);
    };
  }, [branchName, x, y]);

  const rebaseCurrentBranch = async () => {
    if (!branch || branch.isCurrent || !repoPath) return;
    menuRef.current?.focus({ preventScroll: true });

    const request: StartRebaseRequest = {
      upstream: branch.shortName,
      onto: null,
      branch: null,
      autostash: true,
    };
    let previewText: string;
    try {
      previewText = formatRebasePreview(
        await previewRebaseMutation.mutateAsync(request),
      );
    } catch (error) {
      await appDialog.alert(
        `Unable to preview rebase onto ${branch.shortName}: ${
          formatAppError(error)
        }`,
        "Rebase preview failed",
      );
      return;
    }

    if (
      !(await appDialog.confirm(
        `Rebase the current branch onto "${branch.shortName}"?\n\nThis rewrites local branch history. GitEye will autostash local changes when Git can do so.\n\nPreview:\n${previewText}\n\nRecovery: abort while the rebase is active, or use ORIG_HEAD/reflog after completion to create a recovery branch or reset back.`,
        "Rebase current branch?",
        "danger",
      ))
    ) {
      return;
    }

    rebaseUpstreamMutation.mutate(request);
    onClose();
  };

  if (!branch) return null;

  const canUseLocalBranchTools = !branch.isRemote;
  const canFastForward = canUseLocalBranchTools && Boolean(branch.upstream);
  const canRebaseCurrentBranch =
    !branch.isCurrent &&
    Boolean(repoPath) &&
    !previewRebaseMutation.isPending &&
    !rebaseUpstreamMutation.isPending;
  const canDelete = Boolean(onDelete) && !branch.isCurrent && !branch.isRemote;
  const canDeleteRemote = Boolean(onDeleteRemoteBranch) && branch.isRemote;
  const trackingState = branch.upstream
    ? [
        branch.upstream,
        branch.ahead ? `${branch.ahead} ahead` : null,
        branch.behind ? `${branch.behind} behind` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : branch.isRemote
      ? "Remote tracking branch"
      : "No tracked upstream";

  return createPortal(
    <div
      className="fixed inset-0 z-[110]"
      role="presentation"
      onMouseDown={onClose}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        tabIndex={-1}
        aria-label={`Branch actions for ${branch.shortName}`}
        className="giteye-context-menu fixed max-h-[calc(100vh-16px)] w-[286px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-md border border-[var(--color-border)] bg-[var(--color-bg-tertiary)] shadow-[var(--shadow-elevated)] outline-none"
        style={position}
        onKeyDown={handleMenuKeyDown}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="giteye-context-header flex items-baseline gap-2 border-b border-[var(--color-border-muted)]">
          <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-[var(--color-text-primary)]" title={branch.shortName}>
            {branch.shortName}
          </span>
          <span className="min-w-0 max-w-[55%] truncate text-[10.5px] text-[var(--color-text-muted)]" title={trackingState}>{trackingState}</span>
        </div>

        <div role="group" aria-label="Branch management">
          <p className="giteye-menu-caption" aria-hidden="true">Branch management</p>
          <BranchMenuItem
            label="Rename branch"
            detail={canUseLocalBranchTools ? branch.shortName : "local branches only"}
            disabled={!canUseLocalBranchTools || !onRename}
            onSelect={() => onRename?.(branch)}
            onClose={onClose}
          />
          <BranchMenuItem
            label="New branch from here"
            detail={branch.shortName}
            onSelect={() => onCreateFromBranch(branch)}
            onClose={onClose}
          />
        </div>
        <div role="separator" className="giteye-context-separator" />
        <div role="group" aria-label="Remote tracking">
          <p className="giteye-menu-caption" aria-hidden="true">Remote tracking</p>
          <BranchMenuItem
            label="Set tracking upstream"
            detail={branch.upstream ?? "empty prompt clears tracking"}
            disabled={!canUseLocalBranchTools || !onSetUpstream}
            onSelect={() => onSetUpstream?.(branch)}
            onClose={onClose}
          />
          <BranchMenuItem
            label="Fast-forward from upstream"
            detail={branch.upstream ?? "needs tracking"}
            disabled={!canFastForward}
            onSelect={() => onFastForward(branch)}
            onClose={onClose}
          />
          <BranchMenuItem
            label="Push branch…"
            detail="preview before pushing"
            disabled={!canUseLocalBranchTools || !onPushBranch}
            onSelect={() => onPushBranch?.(branch)}
            onClose={onClose}
          />
          <BranchMenuItem
            label="Force-with-lease push…"
            detail="confirms before rewrite"
            tone="danger"
            disabled={!canUseLocalBranchTools || !onForcePushBranch}
            onSelect={() => onForcePushBranch?.(branch)}
            onClose={onClose}
          />
        </div>

        <div role="separator" className="giteye-context-separator" />
        <div role="group" aria-label="Pull requests">
          <p className="giteye-menu-caption" aria-hidden="true">Pull requests</p>
          {pullRequestsQuery.isError ? (
            <BranchMenuItem
              label="Retry pull request lookup"
              detail={formatAppError(pullRequestsQuery.error)}
              disabled={!isCurrentSelection || pullRequestsQuery.isFetching}
              keepOpen
              onSelect={() => {
                menuRef.current?.focus({ preventScroll: true });
                void pullRequestsQuery.refetch();
              }}
              onClose={onClose}
            />
          ) : pullRequests.length > 0 ? (
            pullRequests.map((pullRequest) => (
              <BranchMenuItem
                key={`${pullRequest.baseRepository}#${pullRequest.number}`}
                label={!pullRequest.reviewInApp ? "Open on GitHub" :
                  pullRequests.length === 1 ? "Open pull request" : `Open #${pullRequest.number}`}
                detail={`${pullRequest.baseRepository}#${pullRequest.number} ${pullRequest.title} → ${pullRequest.baseRefName ?? "base"}`}
                disabled={pullRequestsQuery.isFetching || !isCurrentSelection}
                keepOpen
                onSelect={async () => { if (await openPullRequest(pullRequest)) onClose(); }}
                onClose={onClose}
              />
            ))
          ) : (
            <BranchMenuItem
              label={pullRequestsQuery.isFetching ? "Finding open pull requests…" : "No open pull request"}
              detail={branch.shortName}
              disabled
              onClose={onClose}
            />
          )}
          {pullRequests.length === 0 ? (
            <BranchMenuItem
              label="Create pull request…"
              detail={branch.isRemote ? "local branches only" : branch.shortName}
              disabled={!canUseLocalBranchTools || !onCreatePullRequest
                || !isCurrentSelection || !pullRequestsQuery.isSuccess || pullRequestsQuery.isFetching}
              onSelect={() => onCreatePullRequest?.(branch)}
              onClose={onClose}
            />
          ) : null}
        </div>
        <div role="separator" className="giteye-context-separator" />
        <div role="group" aria-label="Merge and rebase">
          <p className="giteye-menu-caption" aria-hidden="true">Merge and rebase</p>
          <BranchMenuItem
            label="Rebase current onto this"
            detail={branch.isCurrent ? "pick another branch" : branch.shortName}
            disabled={!canRebaseCurrentBranch}
            keepOpen
            onSelect={() => void rebaseCurrentBranch()}
            onClose={onClose}
          />
          <BranchMenuItem
            label="Merge into current branch"
            detail={branch.isCurrent ? "cannot merge into itself" : branch.shortName}
            disabled={branch.isCurrent}
            onSelect={() => onMerge(branch)}
            onClose={onClose}
          />
          <BranchMenuItem
            label="Advanced merge & rebase…"
            detail="strategy, --onto, rerere"
            disabled={!onAdvancedMergeRebase}
            onSelect={() => onAdvancedMergeRebase?.(branch)}
            onClose={onClose}
          />
        </div>
        <div role="separator" className="giteye-context-separator" />
        <div role="group" aria-label="Delete branches">
          <p className="giteye-menu-caption" aria-hidden="true">Delete branches</p>
          <BranchMenuItem
            label="Delete local branch…"
            detail={
              branch.isCurrent
                ? "current branch"
                : branch.isRemote
                  ? "use remote delete below"
                  : branch.upstream
                    ? `optionally include ${branch.upstream}`
                    : branch.shortName
            }
            tone="danger"
            disabled={!canDelete}
            onSelect={() => onDelete?.(branch)}
            onClose={onClose}
          />
          <BranchMenuItem
            label="Delete remote branch"
            detail={branch.isRemote ? branch.shortName : "remote branches only"}
            tone="danger"
            disabled={!canDeleteRemote}
            onSelect={() => onDeleteRemoteBranch?.(branch)}
            onClose={onClose}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * One compact menu row: bold action on the left, muted context (upstream,
 * branch name, or why it is disabled) right-aligned on the same line.
 */
function BranchMenuItem({
  label,
  detail,
  tone = "default",
  disabled = false,
  keepOpen = false,
  onSelect,
  onClose,
}: {
  label: string;
  detail: string;
  tone?: "default" | "danger";
  disabled?: boolean;
  /** Handlers that own their own dismissal (async previews) keep the menu open. */
  keepOpen?: boolean;
  onSelect?: () => void;
  onClose: () => void;
}) {
  const detailId = useId();
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-label={label}
      aria-describedby={detailId}
      disabled={disabled}
      title={`${label} — ${detail}`}
      onClick={() => {
        if (disabled) return;
        if (!keepOpen) onClose();
        onSelect?.();
      }}
      className={
        tone === "danger"
          ? "giteye-context-item text-[var(--color-danger)]"
          : "giteye-context-item"
      }
    >
      <span className="giteye-context-label">{label}</span>
      <span id={detailId} className="giteye-context-detail">{detail}</span>
    </button>
  );
}
