import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { History, X } from "lucide-react";
import { gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { formatRelativeTime, truncateHash } from "../../lib/format";
import { LoadingSpinner } from "../common/LoadingSpinner";
import { ErrorCallout } from "../common/ErrorCallout";
import { buildHistoryRows } from "./history-rows";
import { CommitGraph } from "./CommitListItem";
import { buildDisplayRefs, RefPill } from "./commit-refs";
import { historyRowHeight, useCompactDensity } from "../../lib/density";

const PAGE_SIZE = 100;

/**
 * Read-only popup listing only the commits reachable from one revision, laid
 * out with its own lanes. Choosing a row closes the popup and locates that
 * commit in the main graph.
 */
export function RefHistoryDialog({
 repoPath,
 rev,
 label,
 onJumpToHash,
 onClose,
}: {
 repoPath: string;
 rev: string;
 label: string;
 onJumpToHash: (hash: string) => void;
 onClose: () => void;
}) {
 const rowHeight = historyRowHeight(useCompactDensity());
 const [limit, setLimit] = useState(PAGE_SIZE);
 const dialog = useRef<HTMLElement>(null);
 const onCloseRef = useRef(onClose);
 const { data: commits, isLoading, isFetching, error } = useQuery({
  ...gitQueries.refHistory(repoPath, rev, limit),
  placeholderData: (previous) => previous,
 });
 const { data: branches } = useQuery(gitQueries.branches(repoPath));
 const { data: tags } = useQuery(gitQueries.tags(repoPath));
 const { rows, graphWidth } = useMemo(
  () => buildHistoryRows(commits ?? [], [], null),
  [commits],
 );
 const hasMore = (commits?.length ?? 0) >= limit;

 useEffect(() => {
  onCloseRef.current = onClose;
 }, [onClose]);

 useEffect(() => {
  const restore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const backdrop = dialog.current?.parentElement;
  const background = Array.from(document.body.children)
   .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== backdrop)
   .map((element) => ({ element, inert: element.inert }));
  for (const { element } of background) element.inert = true;
  dialog.current?.focus();
  const isTopDialog = () => {
   const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
   return dialogs[dialogs.length - 1] === dialog.current;
  };
  // Query on each keypress so newly loaded rows and Load more stay in the trap.
  const focusables = () => Array.from(
   dialog.current?.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]',
   ) ?? [],
  ).filter((element) => element.getClientRects().length > 0);
  // Capture phase: Escape closes only the popup, not an active history focus.
  const onKeyDown = (event: KeyboardEvent) => {
   if (!isTopDialog()) return;
   if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onCloseRef.current();
    return;
   }
   if (event.key !== "Tab") return;
   const nodes = focusables();
   const first = nodes[0];
   const last = nodes[nodes.length - 1];
   const active = document.activeElement;
   if (!first) {
    event.preventDefault();
    dialog.current?.focus();
   } else if (event.shiftKey && (active === first || active === dialog.current || !dialog.current?.contains(active))) {
    event.preventDefault();
    last.focus();
   } else if (!event.shiftKey && (active === last || active === dialog.current || !dialog.current?.contains(active))) {
    event.preventDefault();
    first.focus();
   }
  };
  const onFocus = (event: FocusEvent) => {
   if (isTopDialog() && event.target instanceof Node && !dialog.current?.contains(event.target)) {
    (focusables()[0] ?? dialog.current)?.focus();
   }
  };
  window.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("focusin", onFocus);
  return () => {
   window.removeEventListener("keydown", onKeyDown, true);
   document.removeEventListener("focusin", onFocus);
   for (const { element, inert } of background) element.inert = inert;
   if (restore?.isConnected) restore.focus();
  };
 }, []);

 const gridTemplateColumns = `${graphWidth}px 58px minmax(0,1fr) 110px 62px`;

 return createPortal(
  <div
   className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 px-4"
   role="presentation"
   onMouseDown={onClose}
  >
   <section
    ref={dialog}
    tabIndex={-1}
    role="dialog"
    aria-modal="true"
    aria-labelledby="ref-history-title"
    data-scenario="ref-history"
    className="giteye-surface-elevated flex max-h-[min(80vh,720px)] w-[calc(100vw-2rem)] max-w-4xl flex-col overflow-hidden rounded-[var(--radius-panel)] outline-none"
    onMouseDown={(event) => event.stopPropagation()}
   >
    <header className="flex shrink-0 items-start gap-3 border-b border-[var(--color-border-muted)] p-[var(--space-4)]">
     <History className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
     <div className="min-w-0 flex-1">
      <h2 id="ref-history-title" className="text-sm font-semibold text-[var(--color-text-primary)]">Single-ref history</h2>
      <p className="mt-1 truncate text-xs text-[var(--color-text-muted)]">
       Reachable from <span className="font-mono text-[var(--color-accent)]">{label}</span>
      </p>
      <p className="mt-1 text-[11px] text-[var(--color-text-muted)]">Select a commit to locate it in the main graph. Esc closes this view.</p>
     </div>
     <span className="shrink-0 text-[11px] tabular-nums text-[var(--color-text-muted)]">{commits?.length ?? 0} commits</span>
     <button
      type="button"
      aria-label="Close history"
      className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
      onClick={onClose}
     >
      <X className="h-4 w-4" />
     </button>
    </header>
    <div className="min-h-0 flex-1 overflow-auto bg-[var(--color-bg-primary)] px-1 py-1">
     {isLoading ? (
      <div className="flex justify-center py-8"><LoadingSpinner /></div>
     ) : error ? (
      <div className="p-4">
       <ErrorCallout message={`Could not load history of ${label}: ${formatAppError(error)}`} />
      </div>
     ) : (
      <div role="table" aria-label={`History of ${label}`}>
       <div
        aria-hidden="true"
        className="sticky top-0 z-10 grid items-center gap-1.5 border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-2 py-[var(--space-table-cell)] text-[10px] font-medium text-[var(--color-text-muted)]"
        style={{ gridTemplateColumns }}
       >
        <span>Graph</span><span>Commit</span><span>Subject</span><span className="text-right">Author</span><span className="text-right">When</span>
       </div>
       {rows.map((row) => {
        if (row.kind !== "commit") return null;
        const refs = buildDisplayRefs(row.commit.refs, branches, tags, row.commit.hash);
        return (
         <button
          key={row.key}
          type="button"
          data-commit-hash={row.commit.hash}
          role="row"
          className="grid w-full items-center gap-1.5 rounded-md px-2 text-left hover:bg-[var(--color-bg-secondary)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-accent)]"
          style={{ gridTemplateColumns, height: `${rowHeight}px` }}
          title={`Locate ${row.commit.shortHash} in the history graph`}
          onClick={() => {
           onClose();
           onJumpToHash(row.commit.hash);
          }}
         >
          <CommitGraph graph={row.graph} selected={false} refs={refs} hash={row.commit.hash} />
          <span className="truncate font-mono text-[10.5px] text-[var(--color-accent)]">
           {truncateHash(row.commit.shortHash)}
          </span>
          <span className="flex min-w-0 items-center gap-2">
           <span className="truncate text-[11.5px] font-medium text-[var(--color-text-primary)]">
            {row.commit.message}
           </span>
           {refs.slice(0, 3).map((ref) => (
            <RefPill key={`${ref.label}:${ref.isTag}:${ref.isRemote}`} displayRef={ref} className="max-w-[110px] shrink-0" />
           ))}
          </span>
          <span className="truncate text-right text-[11px] text-[var(--color-text-secondary)]">
           {row.commit.authorName}
          </span>
          <span className="text-right text-[10px] text-[var(--color-text-muted)]">
           {formatRelativeTime(row.commit.timestamp)}
          </span>
         </button>
        );
       })}
       {hasMore ? (
        <div className="flex justify-center py-2">
         <button
          type="button"
          disabled={isFetching}
          className="giteye-btn giteye-btn-secondary giteye-btn-sm"
          onClick={() => setLimit((value) => value + PAGE_SIZE)}
         >
          {isFetching ? "Loading…" : "Load more"}
         </button>
        </div>
       ) : null}
      {!isLoading && !error && rows.length === 0 ? <p className="p-[var(--space-5)] text-center text-xs text-[var(--color-text-muted)]">No commits reachable from this ref.</p> : null}
      </div>
     )}
    </div>
   </section>
  </div>,
  document.body,
 );
}
