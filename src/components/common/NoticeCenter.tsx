import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, History, Info, Loader2, Trash2, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { useNoticeStore, type Notice, type OperationTranscriptEntry } from "../../stores/notice-store";
import { useJobStore } from "../../stores/job-store";

export function RepositoryOpenStatus() {
  const notice = useNoticeStore((state) => state.repositoryOpenStatus);

  return (
    <span
      role="status"
      aria-atomic="true"
      data-repository-open-status={notice?.status}
      title={notice?.repoPath ?? undefined}
      className="flex min-w-0 max-w-64 items-center gap-1"
    >
      {notice && (
        <>
          {notice.status === "pending" ? (
            <Loader2 aria-hidden="true" className="h-3 w-3 shrink-0 motion-safe:animate-spin" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="h-3 w-3 shrink-0" />
          )}
          <span className="truncate">{notice.detail}</span>
        </>
      )}
    </span>
  );
}

export function NoticeCenter() {
  const notices = useNoticeStore((state) => state.notices);
  const dismissNotice = useNoticeStore((state) => state.dismissNotice);
  const pruneExpired = useNoticeStore((state) => state.pruneExpired);
  const operationTranscript = useNoticeStore((state) => state.operationTranscript);
  const transcriptOpen = useNoticeStore((state) => state.transcriptOpen);
  const setTranscriptOpen = useNoticeStore((state) => state.setTranscriptOpen);
  const clearOperationTranscript = useNoticeStore((state) => state.clearOperationTranscript);
  const [now, setNow] = useState(() => Date.now());
  const expiringOpenStatus = useNoticeStore((state) => state.repositoryOpenStatus?.expiresAt != null);
  const clockNeeded = transcriptOpen || notices.length > 0 || expiringOpenStatus;

  useEffect(() => {
    if (!clockNeeded) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      pruneExpired(current);
    }, 1_000);

    return () => window.clearInterval(interval);
  }, [pruneExpired, clockNeeded]);

  const visibleNotices = useMemo(
    () => notices.filter((notice) => notice.status === "pending" || notice.expiresAt === null || notice.expiresAt > now),
    [notices, now],
  );

  if (visibleNotices.length === 0 && !transcriptOpen) {
    return null;
  }

  return (
    <aside
      aria-live="polite"
      aria-label="Action notices"
      className="pointer-events-none fixed bottom-[calc(var(--size-statusbar)+var(--space-3))] right-3 z-[80] flex max-h-[calc(100vh-var(--size-statusbar)-2rem)] w-[400px] max-w-[calc(100vw-1.5rem)] flex-col gap-[var(--space-2)] overflow-y-auto"
    >
      {transcriptOpen && (
        <OperationTranscriptPanel
          entries={operationTranscript}
          now={now}
          onClose={() => setTranscriptOpen(false)}
          onClear={clearOperationTranscript}
        />
      )}
      {visibleNotices.map((notice) => (
        <NoticeCard key={notice.id} notice={notice} now={now} onDismiss={dismissNotice} />
      ))}
    </aside>
  );
}

function NoticeCard({ notice, now, onDismiss }: { notice: Notice; now: number; onDismiss: (id: string) => void }) {
  const isPending = notice.status === "pending";
  const elapsedSeconds = Math.max(0, Math.floor(((notice.finishedAt ?? now) - notice.createdAt) / 1_000));
  const statusDetail = isPending ? runningDetail(notice.detail, elapsedSeconds) : notice.detail;
  const openCommandLog = useJobStore((state) => state.setCommandLogOpen);

  return (
    <div
      data-notice-status={notice.status}
      className={cn(
        "giteye-banner pointer-events-auto shrink-0 overflow-hidden rounded-[var(--radius-panel)] border bg-[var(--color-bg-secondary)] shadow-[var(--shadow-elevated)]",
        notice.status === "error"
          ? "border-[var(--color-danger)]/45"
          : notice.status === "success"
            ? "border-[var(--color-success)]/35"
            : "border-[var(--color-border)]",
      )}
    >
      <div className="flex gap-[var(--space-3)] p-[var(--space-3)]">
        <span
          className={cn(
            "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
            notice.status === "error"
              ? "border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 text-[var(--color-danger)]"
              : notice.status === "success"
                ? "border-[var(--color-success)]/35 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                : "border-[var(--color-accent)]/30 bg-[var(--color-accent)]/10 text-[var(--color-accent)]",
          )}
        >
          {notice.status === "pending" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : notice.status === "error" ? (
            <AlertCircle className="h-4 w-4" />
          ) : notice.status === "success" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <Info className="h-4 w-4" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-5 text-[var(--color-text-primary)]">{notice.title}</p>
              <p className="mt-1 line-clamp-3 text-[13px] leading-5 text-[var(--color-text-secondary)]">{statusDetail}</p>
              {notice.recoveryHint && (
                <p className="mt-2 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-2 py-1 text-[11px] leading-5 text-[var(--color-text-muted)]">
                  {notice.recoveryHint}
                </p>
              )}
              {notice.action?.target === "command-log" && (
                <button
                  type="button"
                  onClick={() => openCommandLog(true, notice.action?.jobId ?? null)}
                  className="giteye-btn giteye-btn-secondary giteye-btn-sm mt-2 text-[var(--color-accent)]"
                >
                  {notice.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(notice.id)}
              className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm -mr-1 text-[var(--color-text-muted)]"
              aria-label={`Dismiss ${notice.title}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]">
            <span>{notice.category}</span>
            <span>{notice.status}</span>
            <span className="h-1 w-1 rounded-full bg-[var(--color-border)]" />
            <span>{elapsedLabel(elapsedSeconds)}</span>
          </div>
        </div>
      </div>

      {isPending && (
        <div className="h-0.5 overflow-hidden bg-[var(--color-border-muted)]">
          <div className="h-full w-1/2 animate-[giteye-notice-progress_1.4s_ease-in-out_infinite] rounded-full bg-[var(--color-accent)]" />
        </div>
      )}
    </div>
  );
}

function OperationTranscriptPanel({
  entries,
  now,
  onClose,
  onClear,
}: {
  entries: OperationTranscriptEntry[];
  now: number;
  onClose: () => void;
  onClear: () => void;
}) {
  return (
    <section aria-label="Operation transcript" data-scenario="operation-transcript" className="giteye-banner pointer-events-auto shrink-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--menu-line)] bg-[var(--color-bg-secondary)] shadow-[var(--shadow-elevated)]">
      <header className="giteye-panel-header min-h-[var(--size-panel-header)] border-b border-[var(--menu-line)] bg-[var(--menu-surface)] px-[var(--space-3)] py-[var(--space-table-cell)]">
        <History className="h-4 w-4 text-[var(--color-accent)]" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-[var(--color-text-primary)]">Operation transcript</h2>
          <p className="text-[11px] text-[var(--color-text-muted)]">Recent completed Git actions</p>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm text-[var(--color-text-muted)] disabled:cursor-not-allowed disabled:opacity-40"
          aria-label="Clear operation transcript"
          title="Clear operation transcript"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="giteye-btn giteye-btn-ghost giteye-btn-icon giteye-btn-sm text-[var(--color-text-muted)]"
          aria-label="Close operation transcript"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </header>
      <div className="max-h-[360px] overflow-y-auto">
        {entries.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[var(--color-text-muted)]">
            Completed Git operations will appear here.
          </div>
        ) : (
          entries.map((entry) => (
            <TranscriptEntryRow key={entry.id} entry={entry} now={now} />
          ))
        )}
      </div>
    </section>
  );
}

function TranscriptEntryRow({ entry, now }: { entry: OperationTranscriptEntry; now: number }) {
  const elapsedSeconds = Math.max(0, Math.floor((entry.finishedAt - entry.createdAt) / 1_000));
  const ageSeconds = Math.max(0, Math.floor((now - entry.finishedAt) / 1_000));

  return (
    <article data-operation-status={entry.status} className="border-b border-[var(--color-border-muted)] px-[var(--space-3)] py-[var(--space-2)] last:border-b-0">
      <div className="flex items-start gap-2">
        <span
          className={cn(
            "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
            entry.status === "error"
              ? "border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 text-[var(--color-danger)]"
              : entry.status === "success"
                ? "border-[var(--color-success)]/35 bg-[var(--color-success)]/10 text-[var(--color-success)]"
                : "border-[var(--color-accent)]/30 bg-[var(--color-accent)]/10 text-[var(--color-accent)]",
          )}
        >
          {entry.status === "error" ? (
            <AlertCircle className="h-3 w-3" />
          ) : entry.status === "success" ? (
            <CheckCircle2 className="h-3 w-3" />
          ) : (
            <Info className="h-3 w-3" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3 className="truncate text-xs font-semibold text-[var(--color-text-primary)]">{entry.title}</h3>
            <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
              {elapsedLabel(ageSeconds)} ago
            </span>
          </div>
          <p className="mt-1 text-xs leading-5 text-[var(--color-text-secondary)]">{entry.detail}</p>
          {entry.recoveryHint && (
            <p className="mt-1 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-2 py-1 text-[11px] leading-5 text-[var(--color-text-muted)]">
              {entry.recoveryHint}
            </p>
          )}
          <div className="mt-1 flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]">
            <span>{entry.category}</span>
            <span>{entry.status}</span>
            <span className="h-1 w-1 rounded-full bg-[var(--color-border)]" />
            <span>duration {elapsedLabel(elapsedSeconds)}</span>
          </div>
        </div>
      </div>
    </article>
  );
}

function runningDetail(detail: string, elapsedSeconds: number) {
  if (elapsedSeconds >= 20) {
    return `${detail} Still running; watching for completion and repository state changes…`;
  }

  if (elapsedSeconds >= 6) {
    return `${detail} Git is still working; live views will refresh after completion…`;
  }

  return detail;
}

function elapsedLabel(elapsedSeconds: number) {
  if (elapsedSeconds < 1) {
    return "just now";
  }

  if (elapsedSeconds < 60) {
    return `${elapsedSeconds}s`;
  }

  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;
  return `${minutes}m ${seconds}s`;
}
