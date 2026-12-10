import { useEffect, useMemo, useRef, useState } from "react";
import { formatAppError } from "../../lib/app-error";
import {
  captureDiagnosticSnapshot,
  createDiagnosticPreview,
  downloadDiagnosticPreview,
  type DiagnosticInput,
  type DiagnosticSelection,
  type DiagnosticSnapshot,
} from "../../lib/diagnostic-bundle";
import { getInvokeTraces } from "../../lib/invoke-trace";
import { useAppStore } from "../../stores/app-store";
import { useJobStore } from "../../stores/job-store";
import { useNoticeStore } from "../../stores/notice-store";
import { Button } from "../ui";

const EMPTY_SELECTION: DiagnosticSelection = { traceIds: [], jobIds: [], includeFailures: false };

export function DiagnosticBundle({ app, tools }: Pick<DiagnosticInput, "app" | "tools">) {
  const sectionRef = useRef<HTMLElement>(null);
  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null);
  const [selection, setSelection] = useState<DiagnosticSelection>(EMPTY_SELECTION);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [downloadRequested, setDownloadRequested] = useState(false);
  const preview = useMemo(() => snapshot ? createDiagnosticPreview(snapshot, selection) : null, [snapshot, selection]);
  const hasSnapshot = snapshot !== null;
  useEffect(() => {
    if (hasSnapshot) sectionRef.current?.scrollIntoView({ block: "start" });
  }, [hasSnapshot]);

  function capture() {
    const jobs = useJobStore.getState();
    setSnapshot(captureDiagnosticSnapshot({
      app,
      tools,
      settings: useAppStore.getState(),
      traces: getInvokeTraces(),
      jobs: jobs.jobOrder.map((id) => jobs.jobsById[id]).filter(Boolean),
      failures: useNoticeStore.getState().operationTranscript,
    }));
    setSelection(EMPTY_SELECTION);
    setSaveError(null);
    setDownloadRequested(false);
  }

  function selectRecord(group: "traceIds" | "jobIds", id: string, checked: boolean) {
    setSelection((current) => ({
      ...current,
      [group]: checked ? [...current[group], id] : current[group].filter((item) => item !== id),
    }));
    setDownloadRequested(false);
    setSaveError(null);
  }

  return <section ref={sectionRef} data-testid="diagnostic-bundle" aria-labelledby="diagnostic-bundle-title" className="@container space-y-[var(--space-4)] border-t border-[var(--color-border-muted)] p-[var(--space-4)]">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h4 id="diagnostic-bundle-title" className="text-sm font-semibold text-[var(--color-text-primary)]">Diagnostic bundle</h4>
        <p className="mt-1 text-xs text-[var(--color-text-muted)]">Select records, inspect the exact JSON, then save. Nothing is uploaded.</p>
      </div>
      <span className="rounded-full bg-[var(--color-bg-selected-muted)] px-2 py-1 text-[10px] font-medium text-[var(--color-text-secondary)]">Local only{snapshot ? " · Frozen" : ""}</span>
    </div>
    {!snapshot && <Button variant="secondary" size="sm" onClick={capture}>Create diagnostic bundle</Button>}
    {snapshot && preview !== null && <>
      <p className="text-xs text-[var(--color-text-muted)]">Snapshot frozen until refreshed. Times are Unix milliseconds; null means unavailable or omitted.</p>
      <div className="grid min-w-0 items-start gap-[var(--space-4)] @min-[34rem]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-[var(--space-4)] rounded-lg border border-[var(--color-border)] p-[var(--space-3)]">
          <fieldset className="min-w-0">
            <legend className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[var(--color-text-muted)]">Trace metadata ({snapshot.traces.length})</legend>
            <div className="max-h-40 space-y-2 overflow-auto">
              {snapshot.traces.length === 0 && <p className="text-xs text-[var(--color-text-muted)]">No recorded traces in this snapshot.</p>}
              {snapshot.traces.map((record) => <label key={record.id} className="flex items-start gap-2 text-xs text-[var(--color-text-secondary)]">
                <input type="checkbox" checked={selection.traceIds.includes(record.id)} onChange={(event) => selectRecord("traceIds", record.id, event.target.checked)} />
                <span className="break-words">{record.id} · {record.category ?? "unknown category"} · {record.status ?? "unknown status"} · {record.durationMs === null ? "duration unavailable" : `${record.durationMs} ms`} · started {record.startedAt ?? "unavailable"}</span>
              </label>)}
            </div>
          </fieldset>
          <fieldset className="min-w-0 border-t border-[var(--color-border-muted)] pt-[var(--space-3)]">
            <legend className="mb-2 text-[11px] font-medium uppercase tracking-wide text-[var(--color-text-muted)]">Job metadata ({snapshot.jobs.length})</legend>
            <div className="max-h-40 space-y-2 overflow-auto">
              {snapshot.jobs.length === 0 && <p className="text-xs text-[var(--color-text-muted)]">No jobs in this snapshot.</p>}
              {snapshot.jobs.map((record) => <label key={record.id} className="flex items-start gap-2 text-xs text-[var(--color-text-secondary)]">
                <input type="checkbox" checked={selection.jobIds.includes(record.id)} onChange={(event) => selectRecord("jobIds", record.id, event.target.checked)} />
                <span className="break-words">{record.id} · {record.status ?? "unknown status"} · exit {record.exitCode ?? "unavailable"} · started {record.startedAt ?? "unavailable"}</span>
              </label>)}
            </div>
          </fieldset>
          <label className="flex items-start gap-2 text-xs text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={selection.includeFailures} onChange={(event) => {
              setSelection((current) => ({ ...current, includeFailures: event.target.checked }));
              setDownloadRequested(false);
              setSaveError(null);
            }} />
            <span>Include recent failure summary ({snapshot.recentFailures.length}): generic code, category, and timing only.</span>
          </label>
          <details className="text-xs text-[var(--color-text-muted)]">
            <summary className="cursor-pointer font-medium">Details deliberately omitted</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">{snapshot.omittedDetails.map((detail) => <li key={detail}>{detail}</li>)}</ul>
            <p className="mt-2">Commands and original identifiers are excluded. Failures use OPERATION_FAILED, never exception text. Limited to 100 traces, 100 jobs, and 40 failures.</p>
          </details>
        </div>
        <label className="block min-w-0 space-y-2 text-xs font-medium text-[var(--color-text-secondary)]">
          <span>Exact JSON to be saved</span>
          <textarea data-testid="diagnostic-preview" readOnly value={preview} spellCheck={false} rows={18} className="giteye-input block w-full min-w-0 resize-y p-[var(--space-3)] font-mono text-[11px] text-[var(--color-text-primary)]" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={capture}>Refresh snapshot (clear selections)</Button>
        <Button variant="ghost" size="sm" onClick={() => {
          setSnapshot(null);
          setSelection(EMPTY_SELECTION);
          setSaveError(null);
          setDownloadRequested(false);
        }}>Cancel</Button>
        <Button variant="primary" size="sm" className="sm:ml-auto" onClick={() => {
          try {
            downloadDiagnosticPreview(preview);
            setDownloadRequested(true);
            setSaveError(null);
          } catch (error) {
            setSaveError(error);
            setDownloadRequested(false);
          }
        }}>Save previewed JSON</Button>
      </div>
      {downloadRequested && <p role="status" className="text-xs text-[var(--color-text-muted)]">Local download requested for giteye-diagnostics.json. Check your downloads; no data was uploaded.</p>}
      {saveError !== null && <p role="alert" className="text-xs text-[var(--color-danger)]">{formatAppError(saveError)}</p>}
    </>}
  </section>;
}
