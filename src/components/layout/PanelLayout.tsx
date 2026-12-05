import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Group, Panel, Separator } from "react-resizable-panels";
import { useAppStore } from "../../stores/app-store";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { getViewDefinition } from "../../lib/view-registry";
import { CommitDetails } from "../commit-history/CommitDetails";
import { GitRefDetails } from "../commit-history/GitRefDetails";
import { DiffViewer } from "../diff-viewer/DiffViewer";
import type { DiffHunkActionContext } from "../diff-viewer/DiffViewer.types";
import { BlameTable, FileHistoryList } from "../diff-viewer/FileDetailsViews";
import { EmptyState } from "../common/EmptyState";
import { FileTree } from "../common/FileTree";
import { ErrorCallout } from "../common/ErrorCallout";
import { ArrowLeft, FolderOpen, GitBranch, Loader2 } from "lucide-react";
import { appDialog } from "../common/AppDialogProvider";
import { isWorkingTreeSelection } from "../../lib/working-tree-node";

export function PanelLayout() {
  const activeView = useAppStore((s) => s.activeView);
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const selectedFilePath = useAppStore((s) => s.selectedFilePath);
  const selectedFileStaged = useAppStore((s) => s.selectedFileStaged);
  const diffMode = useAppStore((s) => s.diffMode);
  const selectedCommitHash = useAppStore((s) => s.selectedCommitHash);
  const selectedCommitRange = useAppStore((s) => s.selectedCommitRange);
  const selectedCommitFilePath = useAppStore((s) => s.selectedCommitFilePath);
  const selectedGitRef = useAppStore((s) => s.selectedGitRef);
  const setActiveRepoPath = useAppStore((s) => s.setActiveRepoPath);
  const queryClient = useQueryClient();
  const isNarrowLayout = useMediaQuery("(max-width: 820px)");
  const activeViewDefinition = getViewDefinition(activeView);
  const layoutRef = useRef<HTMLDivElement>(null);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const rememberedSizes = useRef({ horizontal: 40, vertical: 40, changes: 65 });
  useLayoutEffect(() => {
    const element = layoutRef.current;
    if (!element) return;
    const updateWidth = () => setLayoutWidth(element.getBoundingClientRect().width);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const stacked = isNarrowLayout || (layoutWidth > 0 && layoutWidth < 640);
  const direction = stacked ? "vertical" : "horizontal";
  const detailMinSize = stacked ? 20 : layoutWidth > 1 ? 320 / (layoutWidth - 1) * 100 : 20;
  const isChanges = activeView === "changes";
  const isHistory = activeView === "workspace";
  const isWorkspaceView = isChanges || isHistory;
  const narrowWorkspace = stacked && isWorkspaceView;
  const sizeKey = isChanges && !stacked ? "changes" : direction;
  const mainRef = useRef<HTMLDivElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const inspectionTrigger = useRef<HTMLElement | null>(null);
  const restoreInspectionFocus = useRef(false);
  const [detailDismissed, setDetailDismissed] = useState(false);


  useEffect(() => {
    const element = layoutRef.current;
    if (!element) return;
    const inspect = (event: Event) => {
      if (!(event.target instanceof HTMLElement) || !mainRef.current?.contains(event.target)) return;
      inspectionTrigger.current = event.target.closest<HTMLElement>("button, [tabindex]") ?? event.target;
      setDetailDismissed(false);
    };
    element.addEventListener("giteye:inspect-selection", inspect);
    return () => element.removeEventListener("giteye:inspect-selection", inspect);
  }, []);

  useEffect(() => {
    setDetailDismissed(false);
  }, [activeRepoPath, activeView, selectedFilePath, selectedFileStaged, selectedCommitHash, selectedCommitRange, selectedGitRef]);

  const dismissDetail = useCallback(() => {
    restoreInspectionFocus.current = true;
    setDetailDismissed(true);
  }, []);

  const { data: fileDiff, isLoading: diffLoading, error: diffError } = useQuery(
    gitQueries.fileDiff(activeRepoPath, isHistory ? null : selectedFilePath, selectedFileStaged)
  );
  const { data: submodules } = useQuery(
    gitQueries.submodules(activeRepoPath, activeViewDefinition.detailPane && Boolean(activeRepoPath))
  );
  const selectedSubmodule = submodules?.find((submodule) => submodule.path === selectedFilePath) ?? null;
  const openSubmodule = useMutation(gitMutations.openSubmodule(activeRepoPath));
  const openRepository = useMutation(gitMutations.openRepository(queryClient, setActiveRepoPath));
  const { mutate: stageHunk, isPending: isStageHunkPending } = useMutation(gitMutations.stageHunk(queryClient, activeRepoPath));
  const { mutate: unstageHunk, isPending: isUnstageHunkPending } = useMutation(gitMutations.unstageHunk(queryClient, activeRepoPath));
  const { mutate: discardHunk, isPending: isDiscardHunkPending } = useMutation(gitMutations.discardHunk(queryClient, activeRepoPath));

  const [fileDetailMode, setFileDetailMode] = useState<"diff" | "blame" | "history">("diff");

  // Reset to diff whenever the selected file changes so a stale blame/history
  // view never renders for the wrong path.
  useEffect(() => {
    setFileDetailMode("diff");
  }, [selectedFilePath]);

  const blameRequest =
    selectedFilePath && fileDetailMode === "blame"
      ? { filePath: selectedFilePath, limit: 500 }
      : null;
  const historyRequest =
    selectedFilePath && fileDetailMode === "history"
      ? { filePath: selectedFilePath, limit: 100 }
      : null;
  const { data: blameLines, isLoading: blameLoading, error: blameError } = useQuery(
    gitQueries.blameFile(activeRepoPath, blameRequest),
  );
  const { data: historyEntries, isLoading: historyLoading, error: historyError } = useQuery(
    gitQueries.fileHistory(activeRepoPath, historyRequest),
  );

  const handleStageHunk = useCallback((hunk: DiffHunkActionContext) => {
    if (!activeRepoPath) return;
    stageHunk({ filePath: hunk.filePath, hunkPatch: hunk.patchText });
  }, [activeRepoPath, stageHunk]);

  const handleUnstageHunk = useCallback((hunk: DiffHunkActionContext) => {
    if (!activeRepoPath) return;
    unstageHunk({ filePath: hunk.filePath, hunkPatch: hunk.patchText });
  }, [activeRepoPath, unstageHunk]);

  const handleDiscardHunk = useCallback(async (hunk: DiffHunkActionContext) => {
    if (!activeRepoPath) return;
    if (
      !(await appDialog.confirm(
        `Discard this hunk from "${hunk.filePath}"?\n\nThis cannot be undone from GitEye. Recovery may only be possible from editor/OS backups, so stash or commit first if you need a Git safety net.`,
        "Discard hunk?",
        "danger",
      ))
    ) {
      return;
    }
    discardHunk({ filePath: hunk.filePath, hunkPatch: hunk.patchText, staged: Boolean(hunk.staged) });
  }, [activeRepoPath, discardHunk]);
  const mainContent = activeViewDefinition.render();

  const renderDetailPane = useCallback(() => {
    if (!isChanges && selectedGitRef) {
      return <GitRefDetails selection={selectedGitRef} />;
    }

    if (!isChanges && selectedCommitRange.length === 2) {
      return <CommitRangeDiffWrapper />;
    }

    if (!isChanges && selectedCommitHash && !isWorkingTreeSelection(selectedCommitHash) && selectedCommitFilePath) {
      return <CommitDiffWrapper />;
    }

    if (!isChanges && selectedCommitHash && !isWorkingTreeSelection(selectedCommitHash)) {
      return <CommitDetailsWrapper />;
    }

    if (isHistory) return null;

    if (selectedFilePath && fileDiff) {
      return (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-2.5 py-1">
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--color-text-muted)]">
              {fileDiff.filePath}
            </span>
            <span className="giteye-chip shrink-0 px-1.5 text-[10.5px]" data-tone={selectedFileStaged ? "accent" : "warning"}>
              {selectedFileStaged ? "staged" : "unstaged"}
            </span>
            <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-0.5">
              {(["diff", "blame", "history"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFileDetailMode(mode)}
                  className={`rounded px-2 py-0.5 text-[10.5px] capitalize transition-colors ${fileDetailMode === mode
                    ? "bg-[var(--color-bg-primary)] text-[var(--color-text-primary)] shadow-sm"
                    : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                    }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          {selectedSubmodule ? (
            <div className="flex shrink-0 items-center gap-3 border-b border-[var(--color-accent)]/25 bg-[var(--color-accent)]/10 px-3 py-2 text-xs">
              <GitBranch className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
              <span className="min-w-0 flex-1 truncate text-[var(--color-text-secondary)]">
                This change updates submodule <b className="text-[var(--color-text-primary)]">{selectedSubmodule.name || selectedSubmodule.path}</b>.
              </span>
              <button
                type="button"
                disabled={openSubmodule.isPending || openRepository.isPending}
                onClick={() => openSubmodule.mutate(selectedSubmodule.path, {
                  onSuccess: (absolutePath) => openRepository.mutate(absolutePath),
                })}
                className="giteye-btn giteye-btn-secondary giteye-btn-sm shrink-0 disabled:opacity-50"
              >
                Switch to submodule
              </button>
            </div>
          ) : null}
          <div className="min-h-0 flex-1">
            {fileDetailMode === "blame" ? (
              blameLoading ? (
                <div className="flex h-full items-center justify-center gap-2 text-[12px] text-[var(--color-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading blame…
                </div>
              ) : blameError ? (
                <ErrorCallout message={`Failed to load blame: ${formatAppError(blameError)}`} />
              ) : (
                <BlameTable lines={blameLines ?? []} />
              )
            ) : fileDetailMode === "history" ? (
              historyLoading ? (
                <div className="flex h-full items-center justify-center gap-2 text-[12px] text-[var(--color-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading history…
                </div>
              ) : historyError ? (
                <ErrorCallout message={`Failed to load history: ${formatAppError(historyError)}`} />
              ) : (
                <FileHistoryList commits={historyEntries ?? []} />
              )
            ) : (
              <DiffViewer
                diffText={fileDiff.diffText}
                filePath={fileDiff.filePath}
                oldFilePath={fileDiff.oldFilePath ?? undefined}
                isBinary={fileDiff.isBinary}
                truncated={fileDiff.truncated}
                isLoading={diffLoading}
                error={diffError ? formatAppError(diffError) : null}
                mode={diffMode}
                isStaged={selectedFileStaged}
                isHunkActionPending={isStageHunkPending || isUnstageHunkPending || isDiscardHunkPending}
                onStageHunk={selectedFileStaged ? undefined : handleStageHunk}
                onUnstageHunk={selectedFileStaged ? handleUnstageHunk : undefined}
                onDiscardHunk={handleDiscardHunk}
              />
            )}
          </div>
        </div>
      );
    }

    if (selectedFilePath && diffLoading) {
      return (
        <DiffViewer
          diffText=""
          filePath={selectedFilePath}
          isLoading={true}
          error={null}
          mode={diffMode}
        />
      );
    }

    return selectedFilePath ? (
      <ErrorCallout message={diffError ? formatAppError(diffError) : "Unable to load the selected file."} />
    ) : (
      <EmptyState
        icon={<FolderOpen className="h-8 w-8" />}
        title="Select a changed file"
        description="Choose an unstaged or staged file to review its diff and stage, unstage or discard individual hunks."
      />
    );
  }, [isChanges, isHistory, selectedGitRef, selectedFilePath, selectedCommitHash, selectedCommitRange, selectedCommitFilePath, fileDiff, diffLoading, diffError, diffMode, selectedFileStaged, selectedSubmodule, openSubmodule, openRepository, isStageHunkPending, isUnstageHunkPending, isDiscardHunkPending, handleStageHunk, handleUnstageHunk, handleDiscardHunk, fileDetailMode, blameLines, blameLoading, blameError, historyEntries, historyLoading, historyError]);

  const hasSelection = isChanges
    ? Boolean(selectedFilePath)
    : isHistory
      ? Boolean(selectedGitRef || (selectedCommitHash && !isWorkingTreeSelection(selectedCommitHash)) || selectedCommitRange.length === 2)
      : Boolean(selectedGitRef || selectedCommitHash || selectedCommitRange.length > 0 || selectedFilePath);
  const showDetailPane = Boolean(
    activeRepoPath && activeViewDefinition.detailPane &&
    (isChanges && !narrowWorkspace || hasSelection),
  );
  const showNarrowDetail = narrowWorkspace && showDetailPane && !detailDismissed;
  const showSplitDetail = showDetailPane && !narrowWorkspace;

  useLayoutEffect(() => {
    if (showNarrowDetail) {
      backButtonRef.current?.focus({ preventScroll: true });
    } else if (restoreInspectionFocus.current) {
      restoreInspectionFocus.current = false;
      const trigger = inspectionTrigger.current;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      else mainRef.current?.focus({ preventScroll: true });
    }
  }, [showNarrowDetail]);
  // v4 registers conditional panels after rendering; supply a matching default
  // layout rather than applying an imperative split to the previous panel set.
  const desiredDetailSize = Math.min(70, Math.max(detailMinSize, rememberedSizes.current[sizeKey]));
  const defaultLayout: Record<string, number> = showSplitDetail
    ? { "repository-main": 100 - desiredDetailSize, "repository-details": desiredDetailSize }
    : { "repository-main": 100 };

  return (
    <div
      ref={layoutRef}
      className="relative h-full min-w-0 overflow-hidden bg-[var(--color-bg-primary)]"
      onKeyDown={(event) => {
        if (showNarrowDetail && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          event.stopPropagation();
          dismissDetail();
        }
      }}
    >
      <Group
        key={sizeKey}
        defaultLayout={defaultLayout}
        orientation={direction}
        className="h-full"
        onLayoutChanged={(layout, { isUserInteraction }) => {
          // Ignore initialization/constraint updates and the main-only layout.
          // Each orientation keeps its own user-selected split.
          const detailSize = layout["repository-details"];
          if (showSplitDetail && isUserInteraction && detailSize !== undefined) {
            rememberedSizes.current[sizeKey] = Math.min(70, Math.max(detailMinSize, detailSize));
          }
        }}
      >
        <Panel id="repository-main" defaultSize={showSplitDetail ? `${100 - desiredDetailSize}%` : "100%"} minSize="30%">
          <div
            ref={mainRef}
            tabIndex={-1}
            inert={showNarrowDetail}
            aria-hidden={showNarrowDetail || undefined}
            className={`h-full overflow-hidden ${showNarrowDetail ? "invisible" : ""}`}
          >{mainContent}</div>
        </Panel>
        {showSplitDetail ? (
          <>
            <Separator
              id="repository-details-resize"
              aria-label="Resize details sidebar"
              className={stacked
                ? "group relative h-px cursor-row-resize bg-[var(--color-border-muted)] transition-colors hover:bg-[var(--color-accent)] active:bg-[var(--color-accent)]"
                : "group relative w-px cursor-col-resize bg-[var(--color-border-muted)] transition-colors hover:bg-[var(--color-accent)] active:bg-[var(--color-accent)]"}
            >
              <div className={stacked ? "absolute -inset-y-1.5 inset-x-0" : "absolute inset-y-0 -inset-x-1.5"} />
            </Separator>
            <Panel
              id="repository-details"
              defaultSize={`${desiredDetailSize}%`}
              minSize={`${detailMinSize}%`}
              maxSize="70%"
            >
              <div className="h-full min-w-0 overflow-auto bg-[var(--color-bg-primary)]">
                {renderDetailPane()}
              </div>
            </Panel>
          </>
        ) : null}
      </Group>
      {showNarrowDetail ? (
        <section aria-label={isChanges ? "File detail" : "History detail"} className="absolute inset-0 z-10 flex min-h-0 flex-col bg-[var(--color-bg-primary)]">
          <div className="shrink-0 border-b border-[var(--color-border)] px-3 py-2">
            <button ref={backButtonRef} type="button" onClick={dismissDetail} className="giteye-btn giteye-btn-ghost giteye-btn-sm gap-1">
              <ArrowLeft className="h-3.5 w-3.5" />
              {isChanges ? "Back to files" : "Back to History"}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">{renderDetailPane()}</div>
        </section>
      ) : null}
    </div>
  );
}

function CommitDetailsWrapper() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const selectedCommitHash = useAppStore((s) => s.selectedCommitHash);
  const { data: details, isLoading, error } = useQuery(gitQueries.commitDetails(activeRepoPath, selectedCommitHash));

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full text-sm text-[var(--color-text-muted)]">
        Loading commit details...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4">
        <ErrorCallout message={`Failed to load commit details: ${formatAppError(error)}`} />
      </div>
    );
  }

  if (!details) {
    return (
      <EmptyState
        icon={<FolderOpen className="w-8 h-8" />}
        title="Commit Not Found"
        description="The selected commit could not be loaded"
      />
    );
  }

  return <CommitDetails commit={details} />;
}

function CommitDiffWrapper() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const selectedCommitHash = useAppStore((s) => s.selectedCommitHash);
  const selectedCommitFilePath = useAppStore((s) => s.selectedCommitFilePath);
  const setSelectedCommitFilePath = useAppStore((s) => s.setSelectedCommitFilePath);
  const diffMode = useAppStore((s) => s.diffMode);
  const { data: commitDiff, isLoading, error } = useQuery(gitQueries.commitDiff(activeRepoPath, selectedCommitHash));

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
        <button
          type="button"
          onClick={() => setSelectedCommitFilePath(null)}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-2 py-1 text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Commit details
        </button>
        <span className="min-w-0 truncate text-[var(--color-text-muted)]">
          Focusing <span className="font-mono text-[var(--color-text-secondary)]">{selectedCommitFilePath}</span> inside the full commit diff
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <DiffViewer
          diffText={commitDiff?.diffText ?? ""}
          filePath={commitDiff?.filePath ?? selectedCommitHash ?? "commit"}
          oldFilePath={commitDiff?.oldFilePath ?? undefined}
          isBinary={commitDiff?.isBinary}
          truncated={commitDiff?.truncated}
          isLoading={isLoading}
          error={error ? formatAppError(error) : null}
          mode={diffMode}
          focusedFilePath={selectedCommitFilePath ?? undefined}
        />
      </div>
    </div>
  );
}

function CommitRangeDiffWrapper() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const [baseHash, targetHash] = useAppStore((s) => s.selectedCommitRange);
  const setSelectedCommitRange = useAppStore((s) => s.setSelectedCommitRange);
  const diffMode = useAppStore((s) => s.diffMode);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const {
    data: changedFiles,
    isLoading: isFilesLoading,
    error: filesError,
  } = useQuery(
    gitQueries.commitRangeFiles(activeRepoPath, baseHash ?? null, targetHash ?? null),
  );
  const { data: commitDiff, isLoading, error } = useQuery(
    gitQueries.commitRangeDiff(
      activeRepoPath,
      baseHash ?? null,
      targetHash ?? null,
      selectedFilePath,
    ),
  );
  const rangeLabel = `${baseHash?.slice(0, 8) ?? "base"} → ${targetHash?.slice(0, 8) ?? "target"}`;

  useEffect(() => {
    setSelectedFilePath((current) =>
      current && changedFiles?.includes(current) ? current : changedFiles?.[0] ?? null,
    );
  }, [baseHash, changedFiles, targetHash]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-3 py-2 text-xs">
        <button
          type="button"
          onClick={() => setSelectedCommitRange(targetHash ? [targetHash] : [])}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-2 py-1 text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Target commit
        </button>
        <span className="min-w-0 truncate text-[var(--color-text-muted)]">
          Comparing <span className="font-mono text-[var(--color-text-secondary)]">{rangeLabel}</span>
        </span>
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-52 shrink-0 flex-col border-r border-[var(--color-border)] bg-[var(--color-bg-secondary)]/45">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-border-muted)] px-3 py-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
              Changed files
            </span>
            <span className="rounded-full border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-1.5 py-0.5 text-[10px] tabular-nums text-[var(--color-text-muted)]">
              {changedFiles?.length ?? 0}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-2">
            {isFilesLoading ? (
              <p className="px-1 py-2 text-[11px] text-[var(--color-text-muted)]">Loading files...</p>
            ) : filesError ? (
              <ErrorCallout message={`Failed to load changed files: ${formatAppError(filesError)}`} />
            ) : changedFiles?.length ? (
              <FileTree
                items={changedFiles}
                getPath={(file) => file}
                selectedKey={selectedFilePath}
                onSelect={setSelectedFilePath}
                className="rounded-md"
              />
            ) : (
              <p className="px-1 py-2 text-[11px] text-[var(--color-text-muted)]">No files changed</p>
            )}
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          {selectedFilePath ? (
            <DiffViewer
              diffText={commitDiff?.diffText ?? ""}
              filePath={commitDiff?.filePath ?? selectedFilePath}
              oldFilePath={commitDiff?.oldFilePath ?? undefined}
              isBinary={commitDiff?.isBinary}
              truncated={commitDiff?.truncated}
              isLoading={isLoading}
              error={error ? formatAppError(error) : null}
              mode={diffMode}
            />
          ) : (
            <EmptyState
              icon={<FolderOpen className="w-8 h-8" />}
              title="No Changed Files"
              description="The selected commits have no file differences"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const mediaQuery = window.matchMedia(query);
    const handleChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(mediaQuery.matches);
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, [query]);

  return matches;
}
