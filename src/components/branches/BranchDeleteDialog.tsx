import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { GitBranch, Globe2, Trash2, TriangleAlert, X } from "lucide-react";
import { gitMutations } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { formatDryRunPreview } from "../../lib/git-preview";
import type { Branch } from "../../types/git";
import { Button } from "../ui";
import { useAppDialog, useAppDialogSurface } from "../common/AppDialogProvider";

function splitRemoteRef(value: string | null | undefined) {
  if (!value) return null;
  const separator = value.indexOf("/");
  if (separator < 1 || separator === value.length - 1) return null;
  return { remote: value.slice(0, separator), branch: value.slice(separator + 1) };
}

export function BranchDeleteDialog({
  branch,
  repoPath,
  onClose,
}: {
  branch: Branch | null;
  repoPath: string | null;
  onClose: () => void;
}) {
  if (!branch || branch.isRemote || branch.isCurrent) return null;

  return <BranchDeleteForm key={`${repoPath}:${branch.shortName}`} branch={branch} repoPath={repoPath} onClose={onClose} />;
}

function BranchDeleteForm({ branch, repoPath, onClose }: {
  branch: Branch;
  repoPath: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const appDialog = useAppDialog();
  const deleteLocal = useMutation(gitMutations.deleteBranch(queryClient, repoPath));
  const deleteRemote = useMutation(gitMutations.deleteRemoteBranch(queryClient, repoPath));
  const previewRemote = useMutation(gitMutations.deleteRemoteBranchDryRun(repoPath));
  const upstream = splitRemoteRef(branch.upstream);
  const [includeRemote, setIncludeRemote] = useState(false);
  const [force, setForce] = useState(false);

  const busy = deleteLocal.isPending || deleteRemote.isPending || previewRemote.isPending;
  const surface = useAppDialogSurface(true, () => {
    if (!busy) onClose();
  });
  const optionId = useId();
  const error = deleteLocal.error ?? deleteRemote.error ?? previewRemote.error;
  const errorMessage = error ? formatAppError(error) : null;

  const performDelete = async () => {
    let preview = "";
    if (includeRemote && upstream) {
      surface.ref.current?.focus({ preventScroll: true });
      try {
        preview = formatDryRunPreview(
          await previewRemote.mutateAsync(upstream),
          "Git did not report a remote ref deletion for this dry run.",
        );
      } catch (reason) {
        await appDialog.alert({
          title: "Unable to preview remote deletion",
          message: formatAppError(reason),
          tone: "danger",
        });
        return;
      }
    }

    const confirmed = await appDialog.confirm({
      title: includeRemote ? "Delete local and remote branches?" : "Delete local branch?",
      message: includeRemote && upstream
        ? `Delete local branch “${branch.shortName}” and its tracked remote branch “${branch.upstream}”?`
        : `Delete local branch “${branch.shortName}”?`,
      detail: [
        force
          ? "FORCE delete is enabled: commits only reachable from this branch may become unreachable."
          : null,
        includeRemote && upstream
          ? `Remote dry-run:\n${preview}\n\nThe remote branch is removed first so the local branch remains available if that operation fails.`
          : branch.upstream
            ? `Tracking upstream ${branch.upstream} is not deleted.`
            : "No tracking upstream is configured.",
      ]
        .filter(Boolean)
        .join("\n\n"),
      confirmLabel: includeRemote ? "Delete both branches" : force ? "Force delete branch" : "Delete local branch",
      tone: "danger",
    });
    if (!confirmed) return;
    surface.ref.current?.focus({ preventScroll: true });

    try {
      // Preserve the local branch as the recovery point until the remote delete succeeds.
      if (includeRemote && upstream) await deleteRemote.mutateAsync(upstream);
      await deleteLocal.mutateAsync({ branchName: branch.shortName, force });
      onClose();
    } catch {
      // React Query exposes the exact mutation error in the dialog body below.
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/60 p-[var(--space-4)] backdrop-blur-[2px]" role="presentation">
      <section
        {...surface}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="branch-delete-title"
        aria-describedby="branch-delete-target"
        className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] shadow-[var(--shadow-elevated)] outline-none"
      >
        <header className="flex shrink-0 items-start gap-[var(--space-3)] border-b border-[var(--color-border-muted)] px-[var(--space-4)] py-[var(--space-3)]">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 text-[var(--color-danger)]">
            <Trash2 className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="branch-delete-title" className="text-sm font-semibold text-[var(--color-text-primary)]">Delete branch</h2>
            <p id="branch-delete-target" className="mt-1 truncate font-mono text-xs text-[var(--color-text-secondary)]" title={branch.shortName}>{branch.shortName}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            onClick={onClose}
            aria-label="Close branch deletion dialog"
            icon={<X className="h-3.5 w-3.5" />}
          >
            Close branch deletion dialog
          </Button>
        </header>

        <div className="min-h-0 space-y-[var(--space-3)] overflow-y-auto px-[var(--space-4)] py-[var(--space-3)]">
          <div className="flex items-start gap-[var(--space-2)] rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-[var(--space-3)] py-[var(--space-2)] text-xs">
            <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]" />
            <div>
              <p className="font-medium text-[var(--color-text-primary)]">Delete local branch</p>
              <p className="mt-0.5 text-[var(--color-text-muted)]">Removes the local ref. The current branch cannot be deleted.</p>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-[var(--space-2)] rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-[var(--space-3)] py-[var(--space-2)] text-xs has-[:checked]:border-[var(--color-danger)]/45 has-[:checked]:bg-[var(--color-danger)]/8">
            <input
              type="checkbox"
              aria-labelledby={`${optionId}-force-label`}
              aria-describedby={`${optionId}-force-help`}
              checked={force}
              disabled={busy}
              onChange={(event) => setForce(event.target.checked)}
              className="mt-0.5 accent-[var(--color-danger)]"
            />
            <TriangleAlert className="h-4 w-4 shrink-0 text-[var(--color-danger)]" />
            <div>
              <p id={`${optionId}-force-label`} className="font-medium text-[var(--color-text-primary)]">Force delete (not fully merged)</p>
              <p id={`${optionId}-force-help`} className="mt-0.5 text-[var(--color-text-muted)]">
                Deletes the branch even if it is not fully merged. Commits unique to it may become unreachable, and recovery from another reflog is not guaranteed.
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-[var(--space-2)] rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-[var(--space-3)] py-[var(--space-2)] text-xs has-[:disabled]:cursor-not-allowed has-[:checked]:border-[var(--color-danger)]/45 has-[:checked]:bg-[var(--color-danger)]/8">
            <input
              type="checkbox"
              aria-labelledby={`${optionId}-remote-label`}
              aria-describedby={`${optionId}-remote-help`}
              checked={includeRemote}
              disabled={!upstream || busy}
              onChange={(event) => setIncludeRemote(event.target.checked)}
              className="mt-0.5 accent-[var(--color-danger)]"
            />
            <Globe2 className="h-4 w-4 shrink-0 text-[var(--color-warning)]" />
            <div>
              <p id={`${optionId}-remote-label`} className="font-medium text-[var(--color-text-primary)]">Also delete tracking remote branch</p>
              <p id={`${optionId}-remote-help`} className="mt-0.5 text-[var(--color-text-muted)]">
                {branch.upstream ?? "No tracking upstream configured for this branch."}
              </p>
            </div>
          </label>

          {errorMessage ? (
            <p role="alert" className="break-words rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-[var(--space-3)] py-[var(--space-2)] text-xs text-[var(--color-danger)]">
              {errorMessage}
              {!force && /not fully merged|unmerged/i.test(errorMessage) ? (
                <span className="mt-1 block">
                  Enable “Force delete” above to remove it anyway.
                </span>
              ) : null}
            </p>
          ) : null}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-[var(--space-2)] border-t border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)]/70 px-[var(--space-4)] py-[var(--space-2)]">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => void performDelete()} disabled={busy}>
            {includeRemote
              ? force
                ? "Force delete both"
                : "Delete local + remote"
              : force
                ? "Force delete"
                : "Delete local"}
          </Button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
