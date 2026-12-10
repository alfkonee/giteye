import type { Branch } from "../../types/git";
import type { CheckoutBranchStrategy } from "../../lib/tauri-api";
import { AlertTriangle, Archive, ArrowRightLeft, GitBranch, Trash2, X } from "lucide-react";
import { Button } from "../ui/Button";
import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatAppError } from "../../lib/app-error";
import { useAppDialogSurface } from "../common/AppDialogProvider";

interface BranchSwitchDialogProps {
  branch: Branch | null;
  isClean: boolean;
  isPending: boolean;
  error?: Error | null;
  /** Extra action GitEye performs right after the checkout succeeds. */
  followUpNote?: string | null;
  onCancel: () => void;
  onConfirm: (strategy: CheckoutBranchStrategy) => void;
}

export function BranchSwitchDialog({ branch, isClean, isPending, error, followUpNote, onCancel, onConfirm }: BranchSwitchDialogProps) {
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  useEffect(() => {
    setConfirmingDiscard(false);
  }, [branch]);

  const surface = useAppDialogSurface(Boolean(branch), () => {
    if (isPending) return;
    if (confirmingDiscard) setConfirmingDiscard(false);
    else onCancel();
  });
  const discardWasOpen = useRef(false);
  useLayoutEffect(() => {
    if (confirmingDiscard || discardWasOpen.current) {
      const control = confirmingDiscard ? "[data-keep-branch-changes]" : "[data-open-branch-discard]";
      surface.ref.current?.querySelector<HTMLElement>(control)?.focus();
    }
    discardWasOpen.current = confirmingDiscard;
  }, [confirmingDiscard, surface.ref]);

  const confirm = (strategy: CheckoutBranchStrategy) => {
    surface.ref.current?.focus({ preventScroll: true });
    onConfirm(strategy);
  };

  if (!branch) return null;

  const branchKind = branch.isRemote ? "remote" : "local";

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 p-[var(--space-4)]" role="presentation">
      <section
        {...surface}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="branch-switch-title"
        aria-describedby="branch-switch-target"
        className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] shadow-[var(--shadow-elevated)] outline-none"
      >
        <header className="flex shrink-0 items-start justify-between gap-[var(--space-3)] border-b border-[var(--color-border-muted)] px-[var(--space-4)] py-[var(--space-3)]">
          <div className="min-w-0">
            <h2 id="branch-switch-title" className="text-base font-semibold text-[var(--color-text-primary)]">
              Switch branch?
            </h2>
            <div id="branch-switch-target" className="mt-1 text-xs text-[var(--color-text-muted)]">
              <p>{branch.isRemote ? "Create and check out a local tracking branch." : "Switch to local branch."}</p>
              <code className="mt-1 block break-all font-mono text-[var(--color-text-secondary)]">
                {branch.shortName}
              </code>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-[var(--color-border-muted)] px-2 py-0.5 text-[10px] uppercase tracking-wide text-[var(--color-text-muted)]">
            {branchKind}
          </span>
        </header>

        <div className="min-h-0 space-y-[var(--space-3)] overflow-y-auto px-[var(--space-4)] py-[var(--space-3)]">
          {isClean ? (
            <p className="rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-[var(--space-3)] py-[var(--space-2)] text-xs text-[var(--color-text-secondary)]">
              The working copy is clean. GitEye will switch branches directly.
            </p>
          ) : (
            <>
              <div className="flex items-start gap-[var(--space-2)] rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-[var(--space-3)] py-[var(--space-2)] text-xs text-[var(--color-warning)]">
                <Archive className="mt-0.5 h-4 w-4 shrink-0" />
                <p>This repository has uncommitted changes. Choose how to handle the existing working copy.</p>
              </div>
              <div className="grid gap-[var(--space-3)] text-xs min-[640px]:grid-cols-3">
                <div className="rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-[var(--space-3)]">
                  <div className="flex items-center gap-[var(--space-2)] font-medium text-[var(--color-text-primary)]">
                    <ArrowRightLeft className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                    <span>Move changes</span>
                  </div>
                  <p className="mt-1.5 text-[var(--color-text-muted)]">Keep modifications in the working copy while switching.</p>
                </div>
                <div className="rounded-lg border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-[var(--space-3)]">
                  <div className="flex items-center gap-[var(--space-2)] font-medium text-[var(--color-text-primary)]">
                    <Archive className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
                    <span>Stash changes</span>
                  </div>
                  <p className="mt-1.5 text-[var(--color-text-muted)]">Create a stash, including untracked files, before switching.</p>
                </div>
                <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-bg-tertiary)] p-[var(--space-3)]">
                  <div className="flex items-center gap-[var(--space-2)] font-medium text-[var(--color-danger)]">
                    <Trash2 className="h-4 w-4 shrink-0" />
                    <span>Discard changes</span>
                  </div>
                  <p className="mt-1.5 text-[var(--color-text-muted)]">Delete staged and unstaged edits and untracked files. Ignored files are kept. GitEye refuses unsafe nested repository or submodule changes.</p>
                </div>
              </div>
            </>
          )}

          {followUpNote ? (
            <p className="rounded-lg border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-[var(--space-3)] py-[var(--space-2)] text-xs text-[var(--color-text-secondary)]">
              {followUpNote}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className="whitespace-pre-wrap break-words text-xs text-[var(--color-danger)]">
              {formatAppError(error)}
            </p>
          ) : null}

          {confirmingDiscard ? (
            <div role="group" aria-labelledby="branch-discard-title" className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] p-[var(--space-3)] text-xs text-[var(--color-danger)]">
              <p id="branch-discard-title" className="flex items-center gap-[var(--space-2)] font-semibold"><AlertTriangle className="h-4 w-4 shrink-0" /> Permanently discard changes?</p>
              <p id="branch-discard-description" className="mt-[var(--space-2)]">Staged and unstaged edits and untracked files will be deleted when the switch succeeds. There is no undo in GitEye. Ignored files are preserved; nested repositories and submodule work are never silently deleted.</p>
              <div className="mt-[var(--space-3)] flex flex-wrap justify-end gap-[var(--space-2)]">
                <Button variant="secondary" data-keep-branch-changes disabled={isPending} onClick={() => setConfirmingDiscard(false)}>Keep changes</Button>
                <Button variant="danger" aria-describedby="branch-discard-description" disabled={isPending} onClick={() => confirm("discard")}>Discard changes and switch</Button>
              </div>
            </div>
          ) : null}
        </div>

        <footer className="flex shrink-0 flex-wrap justify-end gap-[var(--space-2)] border-t border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)]/70 px-[var(--space-4)] py-[var(--space-2)]">
          <Button
            variant="ghost"
            onClick={onCancel}
            disabled={isPending}
            icon={<X className="h-4 w-4" />}
            className="w-full min-[480px]:w-auto"
          >
            Cancel
          </Button>
          {!isClean && !confirmingDiscard && (
            <Button
              variant="danger"
              data-open-branch-discard
              onClick={() => setConfirmingDiscard(true)}
              disabled={isPending}
              icon={<Trash2 className="h-4 w-4" />}
              className="w-full min-[480px]:w-auto"
            >
              Discard changes…
            </Button>
          )}
          {!isClean && !confirmingDiscard && (
            <Button
              variant="secondary"
              onClick={() => confirm("stash")}
              disabled={isPending}
              icon={<Archive className="h-4 w-4" />}
              className="w-full min-[480px]:w-auto"
            >
              Stash and switch
            </Button>
          )}
          {!confirmingDiscard && <Button
            variant="primary"
            onClick={() => confirm("move")}
            disabled={isPending}
            icon={isClean ? <GitBranch className="h-4 w-4" /> : <ArrowRightLeft className="h-4 w-4" />}
            className="w-full min-[480px]:w-auto"
          >
            {isClean ? "Switch branch" : "Move changes and switch"}
          </Button>}
        </footer>
      </section>
    </div>,
    document.body,
  );
}
