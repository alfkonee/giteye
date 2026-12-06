import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, X } from "lucide-react";
import {
  SHORTCUTS,
  type ShortcutId,
  bindingFromEvent,
  bindingsCollide,
  getShortcutBinding,
  resetShortcuts,
  saveShortcutBinding,
} from "../../lib/shortcuts";

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [bindings, setBindings] = useState<Record<string, string>>(() =>
    Object.fromEntries(SHORTCUTS.map((shortcut) => [shortcut.id, getShortcutBinding(shortcut.id)])),
  );
  const dialogRef = useRef<HTMLDivElement>(null);

  const refresh = () =>
    setBindings(
      Object.fromEntries(SHORTCUTS.map((shortcut) => [shortcut.id, getShortcutBinding(shortcut.id)])),
    );

  // Capture the next keypress while recording a binding.
  useEffect(() => {
    if (!open || !recording) return;
    const onCapture = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (event.key === "Escape") {
        setRecording(null);
        return;
      }
      const binding = bindingFromEvent(event);
      if (binding) {
        saveShortcutBinding(recording, binding);
        setRecording(null);
        refresh();
      }
    };
    window.addEventListener("keydown", onCapture, true);
    return () => window.removeEventListener("keydown", onCapture, true);
  }, [open, recording]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key !== "Tab") return;
      const controls = dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialogRef.current)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      setRecording(null);
      previousFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/35 p-[var(--space-page)] pt-[10vh]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        data-testid="shortcut-editor"
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] shadow-[var(--shadow-panel)] outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--color-border)] px-4 py-[var(--space-form-row)]">
          <div><p className="mb-1 text-[10px] font-medium text-[var(--color-accent)]">Workspace · Keyboard</p><h2 className="text-sm font-semibold">Your shortcuts</h2><p className="mt-1 text-xs text-[var(--color-text-muted)]">Select a binding to make it your own.</p></div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="rounded-md p-1 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="divide-y divide-[var(--color-border-muted)]">
          {SHORTCUTS.map((shortcut) => {
            const binding = bindings[shortcut.id] ?? shortcut.defaultBinding;
            const isRecording = recording === shortcut.id;
            const collision = SHORTCUTS.some(
              (other) =>
                other.id !== shortcut.id &&
                bindingsCollide(binding, bindings[other.id] ?? other.defaultBinding),
            );
            return (
              <li key={shortcut.id} data-shortcut={shortcut.id} className="flex items-center gap-3 px-4 py-[var(--space-form-row)]">
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-medium text-[var(--color-text-primary)]">{shortcut.label}</p>
                  <p className="text-[11px] text-[var(--color-text-muted)]">{shortcut.description}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {collision ? (
                    <span role="status" className="text-[10px] font-medium text-[var(--color-warning)]">Shared binding</span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setRecording(isRecording ? null : shortcut.id)}
                    aria-label={`Change shortcut: ${shortcut.label}`}
                    aria-pressed={isRecording}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
                      isRecording
                        ? "border-[var(--color-accent)] bg-[var(--color-bg-selected-muted)] text-[var(--color-accent)]"
                        : "border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-strong)] hover:text-[var(--color-text-primary)]"
                    }`}
                  >
                    {isRecording ? "Press keys…" : binding}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] px-4 py-[var(--space-form-row)]">
          <span role="status" aria-live="polite" className="text-[11px] text-[var(--color-text-muted)]">
            {recording ? "Listening for keys · Escape cancels" : "Changes save automatically · Mod means Ctrl or ⌘"}
          </span>
          <button
            type="button"
            onClick={() => {
              resetShortcuts();
              setRecording(null);
              refresh();
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--color-border-muted)] px-2 py-1 text-[11px] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset all
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
