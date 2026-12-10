import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitBranch, History, Loader2, RotateCcw, X } from "lucide-react";
import { useAppStore } from "../../stores/app-store";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { ErrorCallout } from "./ErrorCallout";
import { appDialog } from "./AppDialogProvider";

/** A stable, human-readable recovery branch name from a short hash. */
function recoveryBranchName(hash: string) {
  return `recover-${(hash || "commit").slice(0, 8)}`;
}

export function RecoveryCenter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const activeRepoPath = useAppStore((state) => state.activeRepoPath);
  const queryClient = useQueryClient();

  const enabled = open && Boolean(activeRepoPath);
  const reflog = useQuery({
    ...gitQueries.reflog(activeRepoPath, 50),
    enabled,
  });
  const lost = useQuery({
    ...gitQueries.lostCommits(activeRepoPath, 50),
    enabled,
  });
  const checkout = useMutation(gitMutations.checkoutReflogEntry(queryClient, activeRepoPath));
  const createBranch = useMutation(gitMutations.createBranchFromReflogEntry(queryClient, activeRepoPath));

  const recoverBranch = async (selector: string, hash: string) => {
    const branchName = recoveryBranchName(hash);
    if (!(await appDialog.confirm(
      `Create "${branchName}" at ${selector} (${hash}) in ${activeRepoPath}?\n\nYour current branch and working tree will not change.`,
      "Create recovery branch?",
    ))) return;
    createBranch.mutate({ selector, branchName, checkout: false });
  };

  const checkoutEntry = async (selector: string, hash: string) => {
    if (!(await appDialog.confirm(
      `Check out ${selector} (${hash}) in ${activeRepoPath}?\n\nThis moves the working tree to the recorded commit and may detach HEAD. Your working tree must be clean. Create a recovery branch instead to preserve this commit without switching.`,
      "Check out recorded commit?",
      "warning",
    ))) return;
    checkout.mutate({ selector });
  };

  if (!open) return null;

  const reflogEntries = reflog.data ?? [];
  const lostCommits = lost.data ?? [];
  const busy = checkout.isPending || createBranch.isPending;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 p-[var(--space-4)] pt-[8vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recovery center"
        data-testid="recovery-center"
        className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-bg-primary)] shadow-[var(--shadow-elevated)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--color-border-muted)] px-[var(--space-4)] py-[var(--space-3)]">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--color-accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--color-text-primary)]">Recovery center</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recovery center"
            className="rounded-md p-1 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {activeRepoPath ? (
          <div className="border-b border-[var(--color-border-muted)] px-[var(--space-4)] py-[var(--space-3)]">
            <p className="text-xs text-[var(--color-text-secondary)]">Create a branch to keep a commit without changing your worktree.</p>
            <p className="mt-1 truncate font-mono text-[11px] text-[var(--color-text-muted)]" title={activeRepoPath}>{activeRepoPath}</p>
          </div>
        ) : null}

        {!activeRepoPath ? (
          <div className="px-4 py-8 text-center text-[12px] text-[var(--color-text-muted)]">
            Open a repository to browse its reflog and recover lost commits.
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <section className="border-b border-[var(--color-border)]">
              <header className="sticky top-0 flex items-center justify-between border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-4 py-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-muted)]">
                  Recent HEAD moves · {reflogEntries.length}
                </span>
              </header>
              {reflog.isLoading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-6 text-[12px] text-[var(--color-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading reflog…
                </div>
              ) : reflog.error ? (
                <ErrorCallout message={`Failed to load reflog: ${formatAppError(reflog.error)}`} />
              ) : reflogEntries.length === 0 ? (
                <p className="px-4 py-6 text-center text-[12px] text-[var(--color-text-muted)]">Reflog is empty.</p>
              ) : (
                <ul className="divide-y divide-[var(--color-border-muted)]">
                  {reflogEntries.map((entry) => (
                    <li key={entry.selector} data-recovery-selector={entry.selector} className="flex flex-wrap items-center gap-[var(--space-2)] px-[var(--space-4)] py-[var(--space-2)]">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] text-[var(--color-text-primary)]">{entry.message}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-[var(--color-text-muted)]">
                          {entry.selector} · {entry.shortHash || entry.hash.slice(0, 8)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void checkoutEntry(entry.selector, entry.hash)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-muted)] px-2 py-1 text-[11px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Checkout
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void recoverBranch(entry.selector, entry.hash)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-muted)] px-2 py-1 text-[11px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Create branch
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <header className="sticky top-0 flex items-center justify-between border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-4 py-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-muted)]">
                  Unreferenced commits · {lostCommits.length}
                </span>
              </header>
              {lost.isLoading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-6 text-[12px] text-[var(--color-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Scanning for lost commits…
                </div>
              ) : lost.error ? (
                <ErrorCallout message={`Failed to scan lost commits: ${formatAppError(lost.error)}`} />
              ) : lostCommits.length === 0 ? (
                <p className="px-4 py-6 text-center text-[12px] text-[var(--color-text-muted)]">No dangling commits found.</p>
              ) : (
                <ul className="divide-y divide-[var(--color-border-muted)]">
                  {lostCommits.map((commit) => (
                    <li key={`${commit.source}-${commit.hash}`} data-recovery-hash={commit.hash} className="flex flex-wrap items-center gap-[var(--space-2)] px-[var(--space-4)] py-[var(--space-2)]">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] text-[var(--color-text-primary)]">{commit.message}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-[var(--color-text-muted)]">
                          {commit.shortHash} · {commit.source}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void recoverBranch(commit.hash, commit.hash)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-muted)] px-2 py-1 text-[11px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Create branch
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
        {checkout.error || createBranch.error ? (
          <div role="alert" className="shrink-0 border-t border-[var(--color-danger-border)] p-[var(--space-3)]">
            <ErrorCallout message={formatAppError(checkout.error ?? createBranch.error)} />
          </div>
        ) : busy ? (
          <p role="status" className="border-t border-[var(--color-border-muted)] p-[var(--space-3)] text-xs text-[var(--color-text-muted)]">Recovering commit…</p>
        ) : createBranch.isSuccess || checkout.isSuccess ? (
          <p role="status" className="border-t border-[var(--color-border-muted)] p-[var(--space-3)] text-xs text-[var(--color-success)]">
            {createBranch.isSuccess ? "Recovery branch created. Your working tree has not changed." : "Recorded commit checked out."}
          </p>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}