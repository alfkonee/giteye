import type { BlameLine, FileHistoryEntry } from "../../types/git";

function formatTime(value: string | null | undefined) {
  if (!value) return "unknown time";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

/**
 * Line-oriented blame view. Renders the commit that last touched each line
 * with the line content, mirroring the archaeology blame results.
 */
export function BlameTable({ lines }: { lines: BlameLine[] }) {
  if (lines.length === 0) {
    return (
      <p className="px-3 py-4 text-center text-[12px] text-[var(--color-text-muted)]">
        No blame information for this file.
      </p>
    );
  }

  return (
    <div data-scenario="file-blame" className="h-full min-h-0 overflow-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 z-10 bg-[var(--color-bg-secondary)] text-[10px] text-[var(--color-text-muted)]">
          <tr>
            {["Revision", "Author", "Line", "Contents"].map((label) => (
              <th key={label} scope="col" className="border-b border-[var(--color-border-muted)] px-3 py-[var(--space-table-cell)] font-medium">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={`${line.hash}-${line.lineNumber}-${index}`} data-line-number={line.lineNumber} className="border-b border-[var(--color-border-muted)] align-top last:border-b-0 hover:bg-[var(--color-bg-hover)]">
              <td className="w-[100px] px-3 py-[var(--space-table-cell)] font-mono text-[var(--color-accent)]">{line.hash.slice(0, 8)}</td>
              <td className="w-[150px] max-w-[150px] truncate px-3 py-[var(--space-table-cell)] text-[var(--color-text-muted)]" title={line.authorName || "unknown"}>{line.authorName || "unknown"}</td>
              <td className="w-[60px] px-3 py-[var(--space-table-cell)] text-right font-mono tabular-nums text-[var(--color-text-muted)]">{line.lineNumber}</td>
              <td className="px-3 py-[var(--space-table-cell)]"><code className="whitespace-pre-wrap break-words text-[var(--color-text-primary)]">{line.content}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Commit list for a single file's history. Mirrors the archaeology commit list
 * but without file-stats (those are per-search, not per-file).
 */
export function FileHistoryList({ commits }: { commits: FileHistoryEntry[] }) {
  if (commits.length === 0) {
    return (
      <p className="px-3 py-4 text-center text-[12px] text-[var(--color-text-muted)]">
        No history for this file.
      </p>
    );
  }

  return (
    <div data-scenario="file-history" className="h-full min-h-0 overflow-auto">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-3 py-[var(--space-table-cell)] text-[10px] text-[var(--color-text-muted)]">
        <span>Revisions for this path</span><span className="tabular-nums">{commits.length} commits</span>
      </div>
      {commits.map((commit, index) => (
        <article
          key={`${commit.hash}-${index}`}
          data-commit-hash={commit.hash}
          className="border-b border-[var(--color-border-muted)] px-3 py-[var(--space-3)] last:border-b-0"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[12px] text-[var(--color-accent)]">{commit.shortHash}</span>
            <h3 className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--color-text-primary)]">
              {commit.message}
            </h3>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-text-muted)]">
            <span>{commit.authorName || "unknown"}</span>
            <span>·</span>
            <span>{formatTime(commit.timestamp)}</span>
            {commit.refs?.length ? (
              <>
                <span>·</span>
                <span className="font-mono">{commit.refs.join(", ")}</span>
              </>
            ) : null}
          </div>
        </article>
      ))}
    </div>
  );
}
