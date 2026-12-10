import { useState, type MouseEvent, type UIEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CommitDetails as CommitDetailsType, GitTag } from "../../types/git";
import { truncateHash } from "../../lib/format";
import { cn } from "../../lib/cn";
import { gitQueries } from "../../lib/git-data";
import { useAppStore } from "../../stores/app-store";
import { Calendar, User, ChevronRight, ChevronDown, MessageSquare, Files, GitCommitHorizontal, ArrowUpRight } from "lucide-react";
import { FileTree } from "../common/FileTree";
import { CommitActionContextMenu, CommitActionStrip } from "./HistorySurgeryActions";
import { buildDisplayRefs, RefPill } from "./commit-refs";
import { GitRefContextMenu } from "./GitRefContextMenu";
import { SegmentedControl } from "../ui";
import "./commit-inspector.css";

interface CommitDetailsProps {
  commit: CommitDetailsType;
}

export function CommitDetails({ commit }: CommitDetailsProps) {
  const [viewMode, setViewMode] = useState<"tree" | "list">("tree");
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const selectedCommitFilePath = useAppStore((s) => s.selectedCommitFilePath);
  const setSelectedCommitFilePath = useAppStore((s) => s.setSelectedCommitFilePath);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [tagMenu, setTagMenu] = useState<{ tag: GitTag; x: number; y: number } | null>(null);
  const setSelectedGitRef = useAppStore((s) => s.setSelectedGitRef);
  const [descriptionExpanded, setDescriptionExpanded] = useState(true);
  const { data: branches } = useQuery(gitQueries.branches(activeRepoPath));
  const { data: tags } = useQuery(gitQueries.tags(activeRepoPath));
  const displayRefs = buildDisplayRefs(commit.refs ?? [], branches, tags, commit.hash);

  const openContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const handleFilesScroll = (event: UIEvent<HTMLDivElement>) => {
    if (commit.body && event.currentTarget.scrollTop > 0) {
      setDescriptionExpanded(false);
    }
  };

  return (
    <div className="giteye-commit-inspector flex h-full min-h-0 min-w-0 flex-col bg-[var(--color-bg-primary)]" onContextMenu={(event) => event.preventDefault()}>
      <header className="giteye-inspector-section shrink-0 border-b border-[var(--color-border-muted)]" onContextMenu={openContextMenu}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--color-text-muted)]">
          <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="font-medium">Commit detail</span>
          <span className="ml-auto">Committed snapshot</span>
        </div>
        <div className="mt-2 flex min-w-0 items-start gap-2">
          <code title={commit.hash} className="giteye-chip shrink-0 font-mono text-[11px]" data-tone="accent">
            {truncateHash(commit.hash, 8)}
          </code>
          <h3 className="min-w-0 break-words text-[13px] font-semibold leading-snug text-[var(--color-text-primary)]">
            {commit.message}
          </h3>
        </div>
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--color-text-secondary)]">
          <span className="inline-flex min-w-0 items-center gap-1.5" title={`${commit.authorName} <${commit.authorEmail}>`}>
            <User className="h-3 w-3 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
            <span className="truncate">{commit.authorName}</span>
          </span>
          <time dateTime={new Date(commit.timestamp).toISOString()} className="inline-flex items-center gap-1.5">
            <Calendar className="h-3 w-3 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
            {new Date(commit.timestamp).toLocaleString()}
          </time>
        </div>
        {displayRefs.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--color-text-muted)]">
              {displayRefs.length > 1 ? "Refs" : "Ref"}
            </span>
            {displayRefs.map((ref) => (
              <RefPill
                key={`${ref.label}-${ref.isTag ? "tag" : ref.isRemote ? "remote" : "local"}`}
                displayRef={ref}
                className={cn(
                  "max-w-full",
                  ref.isHead && "ring-1 ring-inset ring-[var(--color-accent)]/40",
                )}
                onInspect={ref.tag ? () => setSelectedGitRef({ kind: "tag", name: ref.tag!.name, commitHash: ref.tag!.commitHash }) : undefined}
                onOpenMenu={ref.tag ? (x, y) => setTagMenu({ tag: ref.tag!, x, y }) : undefined}
              />
            ))}
          </div>
        )}
        {commit.parents.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[var(--color-text-muted)]">
              {commit.parents.length > 1 ? "Parents" : "Parent"}
            </span>
            {commit.parents.map((p, i) => (
              <code
                key={i}
                title={p}
                className="rounded border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]"
              >
                {truncateHash(p, 8)}
              </code>
            ))}
          </div>
        )}
      </header>

      <div className="giteye-inspector-section shrink-0 border-b border-[var(--color-border-muted)]" onContextMenu={openContextMenu}>
        <CommitActionStrip target={commit} />
      </div>
      {contextMenu ? (
        <CommitActionContextMenu
          target={commit}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
      {tagMenu && (
        <GitRefContextMenu
          target={{ kind: "tag", tag: tagMenu.tag }}
          x={tagMenu.x}
          y={tagMenu.y}
          onClose={() => setTagMenu(null)}
        />
      )}
      {commit.body && (
        <div className="giteye-inspector-section shrink-0 border-b border-[var(--color-border-muted)]">
          <button
            type="button"
            onClick={() => setDescriptionExpanded((open) => !open)}
            className="flex min-h-[var(--size-control)] w-full items-center gap-1.5 text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            aria-expanded={descriptionExpanded}
            aria-controls={`commit-description-${commit.hash}`}
            title={descriptionExpanded ? "Collapse description" : "Expand description"}
          >
            <MessageSquare className="h-3 w-3" />
            Description
            {descriptionExpanded ? (
              <ChevronDown className="ml-auto h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="ml-auto h-3.5 w-3.5" />
            )}
          </button>
          {descriptionExpanded && (
            <pre id={`commit-description-${commit.hash}`} className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[12px] leading-relaxed text-[var(--color-text-secondary)]">
              {commit.body}
            </pre>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto" onScroll={handleFilesScroll}>
        <div className="giteye-inspector-section">
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[var(--color-text-secondary)]">
            <Files className="h-3.5 w-3.5" aria-hidden="true" />
            Changed files
            <span className="tabular-nums text-[var(--color-text-muted)]">
              {commit.changedFiles.length}
            </span>
            <SegmentedControl
              items={[
                { id: "tree", label: "Tree" },
                { id: "list", label: "List" },
              ]}
              value={viewMode}
              onChange={(id) => setViewMode(id as "tree" | "list")}
              className="ml-auto normal-case tracking-normal"
            />
          </div>
          {commit.changedFiles.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedCommitFilePath(commit.changedFiles[0])}
              className="giteye-btn giteye-btn-secondary giteye-btn-sm mb-2"
            >
              Open diff
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {commit.changedFiles.length === 0 ? (
            <p className="py-4 text-[12px] text-[var(--color-text-muted)]">
              No files changed
            </p>
          ) : (
            viewMode === "tree" ? (
              <FileTree
                items={commit.changedFiles}
                getPath={(file) => file}
                selectedKey={selectedCommitFilePath}
                onSelect={setSelectedCommitFilePath}
                className="border-0 bg-transparent"
              />
            ) : (
              <div>
                {commit.changedFiles.map((file) => {
                  const isSelected = selectedCommitFilePath === file;

                  return (
                    <button
                      key={file}
                      type="button"
                      onClick={() => setSelectedCommitFilePath(file)}
                      aria-current={isSelected ? "true" : undefined}
                      title={`Open diff for ${file}`}
                      className={cn(
                        "group flex min-h-[var(--size-file-row)] w-full cursor-pointer items-center gap-1.5 rounded-sm px-2 text-left text-[12px] transition-colors",
                        isSelected
                          ? "giteye-selected-row"
                          : "text-[var(--color-text-primary)] hover:bg-[var(--color-bg-hover)]",
                      )}
                    >
                      <ChevronRight className={cn("h-3.5 w-3.5 transition-colors", isSelected ? "text-[var(--color-accent)]" : "text-[var(--color-text-muted)] group-hover:text-[var(--color-accent)]")} />
                      <span className={cn("truncate font-mono", isSelected ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-secondary)]")}>
                        {file}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
