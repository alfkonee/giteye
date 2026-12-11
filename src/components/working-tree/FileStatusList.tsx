import type { GitStatusFile, FileStatus } from "../../types/git";
import { parseFileStatus } from "../../types/git";
import { StatusBadge } from "../common/StatusBadge";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { useAppStore } from "../../stores/app-store";
import { Plus, Minus, ChevronDown, ChevronRight, Archive, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { LoadingSpinner } from "../common/LoadingSpinner";
import { EmptyState } from "../common/EmptyState";
import { cn } from "../../lib/cn";
import { FileTree } from "../common/FileTree";
import { Button, SegmentedControl } from "../ui";
import {
  WorkingTreePathContextMenu,
  type WorkingTreePathTarget,
} from "./WorkingTreePathContextMenu";
import { IgnorePathDialog } from "./IgnorePathDialog";
import type { IgnoreScope } from "../../types/git";
import { appDialog } from "../common/AppDialogProvider";
import { WorkingTreeColumnPicker } from "./WorkingTreeColumnPicker";
import { listGridTemplate, STATUS_TEXT, useWorkingTreeColumns } from "./working-tree-columns";

interface FileStatusListProps {
  title: string;
  files: GitStatusFile[];
  isLoading: boolean;
  repoPath: string | null;
  staged: boolean;
}

type FileGroup = {
  key: string;
  title: string;
  files: GitStatusFile[];
  accentClass: string;
};

function groupFiles(files: GitStatusFile[], staged: boolean): FileGroup[] {
  if (staged) {
    return [
      {
        key: "staged",
        title: "Staged",
        files,
        accentClass: "bg-[var(--color-success)]",
      },
    ];
  }

  const ignored: GitStatusFile[] = [];
  const unstaged: GitStatusFile[] = [];

  for (const file of files) {
    if (parseFileStatus(file.status) === "ignored") {
      ignored.push(file);
    } else {
      unstaged.push(file);
    }
  }

  return [
    {
      key: "unstaged",
      title: "Unstaged",
      files: unstaged,
      accentClass: "bg-[var(--color-accent)]",
    },
    {
      key: "ignored",
      title: "Ignored",
      files: ignored,
      accentClass: "bg-[var(--color-text-muted)]",
    },
  ].filter((group) => group.files.length > 0);
}

function statusTone(status: FileStatus): string {
  switch (status) {
    case "added":
    case "untracked":
      return "text-[var(--color-success)]";
    case "deleted":
    case "conflict":
      return "text-[var(--color-danger)]";
    case "modified":
    case "typechange":
      return "text-[var(--color-warning)]";
    case "renamed":
    case "copied":
      return "text-[var(--color-accent)]";
    case "ignored":
      return "text-[var(--color-text-muted)]";
  }
}


export function FileStatusList({ title, files, isLoading, repoPath, staged }: FileStatusListProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [viewMode, setViewMode] = useState<"tree" | "list">("tree");
  const columns = useWorkingTreeColumns();
  const listColumns = listGridTemplate(columns);
  const [contextTarget, setContextTarget] = useState<WorkingTreePathTarget | null>(null);
  const [ignoreTarget, setIgnoreTarget] = useState<{
    target: WorkingTreePathTarget;
    scope: IgnoreScope;
  } | null>(null);
  const setSelectedFile = useAppStore((s) => s.setSelectedFile);
  const setActiveRepoPath = useAppStore((s) => s.setActiveRepoPath);
  const queryClient = useQueryClient();
  const stageMutation = useMutation(gitMutations.stageFile(queryClient, repoPath));
  const unstageMutation = useMutation(gitMutations.unstageFile(queryClient, repoPath));
  const stageAllMutation = useMutation(gitMutations.stageAll(queryClient, repoPath));
  const unstageAllMutation = useMutation(gitMutations.unstageAll(queryClient, repoPath));
  const stashPathMutation = useMutation(gitMutations.createStashForPaths(queryClient, repoPath));
  const discardFileMutation = useMutation(gitMutations.discardFile(queryClient, repoPath));
  const discardFilesMutation = useMutation(gitMutations.discardFiles(queryClient, repoPath));
  const addIgnoreRulesMutation = useMutation(gitMutations.addIgnoreRules(queryClient, repoPath));
  const submodulesQuery = useQuery(gitQueries.submodules(repoPath, contextTarget?.kind === "file"));
  const openSubmodule = useMutation(gitMutations.openSubmodule(repoPath));
  const openRepository = useMutation(gitMutations.openRepository(queryClient, setActiveRepoPath));
  const selectedFilePath = useAppStore((s) => s.selectedFilePath);
  const selectedFileStaged = useAppStore((s) => s.selectedFileStaged);
  const groups = groupFiles(files, staged);
  const isBulkMutating =
    (staged ? unstageAllMutation.isPending : stageAllMutation.isPending) ||
    discardFilesMutation.isPending;
  const rowActionsPending =
    stageMutation.isPending ||
    unstageMutation.isPending ||
    stashPathMutation.isPending ||
    discardFileMutation.isPending ||
    discardFilesMutation.isPending;

  const handleFileClick = (file: GitStatusFile) => {
    setSelectedFile(file.path, staged);
  };

  const handleStageToggle = (file: GitStatusFile) => {
    if (staged) {
      unstageMutation.mutate(file.path);
    } else {
      stageMutation.mutate(file.path);
    }
  };

  const handleStashFile = async (file: GitStatusFile) => {
    if (
      file.staged &&
      file.unstaged &&
      !(await appDialog.confirm(
        `"${file.path}" has both staged and unstaged changes. Stashing the path will stash both. Continue?`,
        "Stash both change sets?",
      ))
    ) {
      return;
    }
    const message = `WIP ${file.path}`;
    stashPathMutation.mutate({
      message,
      includeUntracked: parseFileStatus(file.status) === "untracked",
      paths: [file.path],
    });
  };

  const handleDiscardFile = async (file: GitStatusFile) => {
    const status = parseFileStatus(file.status);
    const scope = staged
      ? file.unstaged
        ? "staged and unstaged file changes"
        : "staged file changes"
      : status === "untracked"
        ? "untracked file"
        : "unstaged file changes";
    if (
      !(await appDialog.confirm(
        `Discard ${scope} for "${file.path}"?\n\nThis cannot be undone from GitEye. Recovery may only be possible from editor/OS backups; stash or commit first if you need a Git safety net.`,
        "Discard file changes?",
        "danger",
      ))
    ) {
      return;
    }
    discardFileMutation.mutate({
      filePath: file.path,
      staged,
      untracked: status === "untracked",
    });
  };

  /**
   * Section-wide counterpart to "Stage all" / "Unstage all": throws away every
   * change this list is showing. Untracked entries are deleted rather than
   * checked out, which `discard_files` handles per file.
   *
   * Discarding a staged file runs `git restore --staged --worktree`, so a file
   * carrying both staged and unstaged edits loses both. The confirmation has to
   * say so, matching the per-file and per-directory discard wording.
   */
  const handleDiscardAll = async () => {
    if (files.length === 0) return;
    const includesPartialChanges = staged && files.some((file) => file.unstaged);
    const scope = includesPartialChanges
      ? "staged and unstaged changes"
      : staged
        ? "staged changes"
        : "unstaged changes";
    const partialCount = includesPartialChanges
      ? files.filter((file) => file.unstaged).length
      : 0;
    const partialNote = partialCount
      ? `\n\n${partialCount} of them ${partialCount === 1 ? "also has" : "also have"} unstaged edits, which will be discarded too.`
      : "";
    if (
      !(await appDialog.confirm(
        `Discard ${scope} in all ${files.length} ${files.length === 1 ? "file" : "files"}?${partialNote}\n\nThis cannot be undone from GitEye. Recovery may only be possible from editor/OS backups; stash or commit first if you need a Git safety net.`,
        "Discard all changes?",
        "danger",
      ))
    ) {
      return;
    }
    discardFilesMutation.mutate({
      path: staged ? "all staged files" : "all unstaged files",
      files: files.map((file) => ({
        filePath: file.path,
        staged,
        untracked: parseFileStatus(file.status) === "untracked",
      })),
    });
  };

  const openFileContextMenu = (event: MouseEvent, file: GitStatusFile) => {
    event.preventDefault();
    setContextTarget({
      kind: "file",
      path: file.path,
      files: [file],
      x: event.clientX,
      y: event.clientY,
    });
  };

  const openDirectoryContextMenu = (
    event: MouseEvent,
    path: string,
    directoryFiles: GitStatusFile[],
  ) => {
    event.preventDefault();
    setContextTarget({
      kind: "directory",
      path,
      files: directoryFiles,
      x: event.clientX,
      y: event.clientY,
    });
  };

  const handleStashTarget = async (target: WorkingTreePathTarget) => {
    const includesPartialChanges = target.files.some((file) => file.staged && file.unstaged);
    if (
      includesPartialChanges &&
      !(await appDialog.confirm(
        `"${target.path}" includes files with both staged and unstaged changes. Stashing this ${target.kind} will stash both. Continue?`,
        "Stash both change sets?",
      ))
    ) {
      return;
    }
    stashPathMutation.mutate({
      message: `WIP ${target.path}`,
      includeUntracked: target.files.some(
        (file) => parseFileStatus(file.status) === "untracked",
      ),
      paths: [target.path],
    });
  };

  const handleDiscardTarget = async (target: WorkingTreePathTarget) => {
    if (target.kind === "file") {
      handleDiscardFile(target.files[0]);
      return;
    }

    const includesPartialChanges = staged && target.files.some((file) => file.unstaged);
    const scope = includesPartialChanges
      ? "staged and unstaged changes"
      : staged
        ? "staged changes"
        : "unstaged changes";
    if (
      !(await appDialog.confirm(
        `Discard ${scope} for ${target.files.length} files in "${target.path}"?\n\nThis cannot be undone from GitEye. Recovery may only be possible from editor/OS backups; stash or commit first if you need a Git safety net.`,
        "Discard folder changes?",
        "danger",
      ))
    ) {
      return;
    }

    discardFilesMutation.mutate({
      path: target.path,
      files: target.files.map((file) => ({
        filePath: file.path,
        staged,
        untracked: parseFileStatus(file.status) === "untracked",
      })),
    });
  };

  const handleIgnoreTarget = (patterns: string[], scope: IgnoreScope, affectTracked: boolean) => {
    if (!ignoreTarget) return;
    addIgnoreRulesMutation.mutate(
      { path: ignoreTarget.target.path, patterns, scope, affectTracked },
      { onSuccess: () => setIgnoreTarget(null) },
    );
  };

  const contextMenuPending =
    stageMutation.isPending ||
    unstageMutation.isPending ||
    stashPathMutation.isPending ||
    discardFileMutation.isPending ||
    discardFilesMutation.isPending ||
    openSubmodule.isPending ||
    openRepository.isPending ||
    addIgnoreRulesMutation.isPending;
  const contextSubmodule = contextTarget?.kind === "file"
    ? (submodulesQuery.data ?? []).find((submodule) => submodule.path === contextTarget.path)
    : null;

  const handleOpenSubmodule = (submodulePath: string) => {
    openSubmodule.mutate(submodulePath, {
      onSuccess: (absolutePath) => openRepository.mutate(absolutePath),
    });
  };
  const inspectSelection = (event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) => {
    if ("key" in event && event.key !== "Enter" && event.key !== " ") return;
    const target = event.target;
    if (!(target instanceof Element) || target.closest("button, a, input, textarea, select")) return;
    const trigger = target.closest<HTMLElement>('[role="button"]');
    if (!trigger || !event.currentTarget.contains(trigger)) return;
    trigger.dispatchEvent(new CustomEvent("giteye:inspect-selection", { bubbles: true }));
  };

  return (
    <div
      className="giteye-working-files border-b border-[var(--color-border)] bg-[var(--color-bg-primary)]"
      onClick={inspectSelection}
      onKeyDown={inspectSelection}
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1.5 border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)]/95 px-2 py-1 backdrop-blur">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]"
          aria-label={collapsed ? `Expand ${title}` : `Collapse ${title}`}
        >
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
          {title}
        </span>
        <span className="rounded-full border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-1 text-[10px] tabular-nums text-[var(--color-text-muted)]">
          {files.length}
        </span>
        <div className="flex-1" />
        {viewMode === "list" && <WorkingTreeColumnPicker />}
        <SegmentedControl
          items={[
            { id: "tree", label: "Tree" },
            { id: "list", label: "List" },
          ]}
          value={viewMode}
          onChange={(id) => setViewMode(id as "tree" | "list")}
          className="text-[10px]"
        />
        {files.length > 0 && (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => (staged ? unstageAllMutation.mutate() : stageAllMutation.mutate())}
              disabled={isBulkMutating}
            >
              {staged ? "Unstage all" : "Stage all"}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={handleDiscardAll}
              disabled={isBulkMutating}
              title={`Discard every ${staged ? "staged" : "unstaged"} change in this section`}
            >
              Discard all
            </Button>
          </>
        )}
      </div>

      {!collapsed && (
        <div className="px-1.5 py-1">
          {isLoading ? (
            <div className="flex justify-center py-6">
              <LoadingSpinner size="md" />
            </div>
          ) : files.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)]/40 py-5">
              <EmptyState
                title={staged ? "No staged files" : "No unstaged files"}
                description={
                  staged
                    ? "Stage files from the unstaged list to prepare a commit"
                    : "Working tree is clean"
                }
              />
            </div>
          ) : (
            <div className="space-y-1">
              {groups.map((group) => (
                <div key={group.key} className="overflow-hidden rounded-md bg-[var(--color-bg-secondary)]/35 ring-1 ring-inset ring-[var(--color-border-muted)]/70">
                  {group.title !== title ? (
                  <div className="flex items-center gap-1.5 border-b border-[var(--color-border-muted)]/60 bg-[var(--color-bg-tertiary)]/30 px-2 py-1">
                    <span className={cn("h-2 w-2 rounded-full", group.accentClass)} />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
                      {group.title}
                    </span>
                    <span className="ml-auto text-[10px] tabular-nums text-[var(--color-text-muted)]">
                      {group.files.length}
                    </span>
                  </div>
                  ) : null}
                  {viewMode === "tree" ? (
                    <FileTree
                      items={group.files}
                      getPath={(file) => file.path}
                      className="rounded-none border-0 bg-transparent"
                      selectedKey={selectedFileStaged === staged ? selectedFilePath : null}
                      onSelect={handleFileClick}
                      onFileContextMenu={openFileContextMenu}
                      onDirectoryContextMenu={openDirectoryContextMenu}
                      renderIcon={(file) => (
                        <StatusBadge status={parseFileStatus(file.status)} className="h-3.5 w-3.5 text-[8.5px]" />
                      )}
                      renderSubtext={(file) =>
                        file.oldPath ? (
                          <span className="block truncate text-[10px] leading-3 text-[var(--color-text-muted)]">
                            renamed from {file.oldPath}
                          </span>
                        ) : null
                      }
                      renderTrailing={(file, isSelected) => (
                        <PathActions
                          staged={staged}
                          kind="file"
                          isSelected={isSelected}
                          pending={rowActionsPending}
                          statusClass={statusTone(parseFileStatus(file.status))}
                          onStash={() => handleStashFile(file)}
                          onDiscard={() => handleDiscardFile(file)}
                          onStageToggle={() => handleStageToggle(file)}
                        />
                      )}
                      renderDirectoryTrailing={(path, directoryFiles) => (
                        <PathActions
                          staged={staged}
                          kind="folder"
                          isSelected={false}
                          pending={rowActionsPending}
                          onStash={() =>
                            handleStashTarget({ kind: "directory", path, files: directoryFiles, x: 0, y: 0 })
                          }
                          onDiscard={() =>
                            handleDiscardTarget({ kind: "directory", path, files: directoryFiles, x: 0, y: 0 })
                          }
                          onStageToggle={() =>
                            staged ? unstageMutation.mutate(path) : stageMutation.mutate(path)
                          }
                        />
                      )}
                    />
                  ) : (
                    <div className="divide-y divide-[var(--color-border-muted)]/70">
                      {group.files.map((file) => {
                        const status = parseFileStatus(file.status);
                        const isSelected =
                          selectedFilePath === file.path && selectedFileStaged === staged;
                        const slash = file.path.lastIndexOf("/");
                        const directory = slash === -1 ? "" : file.path.slice(0, slash + 1);
                        const name = slash === -1 ? file.path : file.path.slice(slash + 1);

                        return (
                          <div
                            key={file.path}
                            role="button"
                            tabIndex={0}
                            aria-pressed={isSelected}
                            aria-label={`${file.path}, ${staged ? "staged" : "unstaged"}`}
                            className={cn(
                              "giteye-file-row group grid min-h-[24px] cursor-pointer items-center gap-1.5 px-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]",
                              isSelected
                                ? "giteye-selected-row"
                                : "hover:bg-[var(--color-bg-hover)]",
                            )}
                            style={{ gridTemplateColumns: listColumns }}
                            onClick={() => handleFileClick(file)}
                            onContextMenu={(event) => openFileContextMenu(event, file)}
                            onKeyDown={(event) => {
                              if (event.target !== event.currentTarget) return;
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                handleFileClick(file);
                              }
                            }}
                          >
                            <StatusBadge status={status} className="h-3.5 w-3.5 text-[8.5px]" />
                            <div className="min-w-0">
                              <div className="truncate text-[11.5px] font-medium leading-4 text-[var(--color-text-primary)]">
                                {directory && !columns.includes("directory") && (
                                  <span className="font-normal text-[var(--color-text-muted)]">
                                    {directory}
                                  </span>
                                )}
                                <span>{name}</span>
                              </div>
                              {file.oldPath && !columns.includes("oldPath") && (
                                <div className="truncate text-[10px] leading-3 text-[var(--color-text-muted)]">
                                  renamed from {file.oldPath}
                                </div>
                              )}
                            </div>
                            {columns.includes("statusLabel") && (
                              <span className={cn("truncate text-[10.5px]", statusTone(status))}>
                                {STATUS_TEXT[status]}
                              </span>
                            )}
                            {columns.includes("directory") && (
                              <span className="truncate text-[10.5px] text-[var(--color-text-muted)]" title={directory || "(repository root)"}>
                                {directory || "/"}
                              </span>
                            )}
                            {columns.includes("oldPath") && (
                              <span className="truncate text-[10.5px] text-[var(--color-text-muted)]" title={file.oldPath ?? undefined}>
                                {file.oldPath ?? "—"}
                              </span>
                            )}
                            {columns.includes("partial") && (
                              <span className="truncate text-[10px]">
                                {file.staged && file.unstaged ? (
                                  <span className="giteye-chip" data-tone="warning" title="This file has both staged and unstaged changes">
                                    {staged ? "also unstaged" : "also staged"}
                                  </span>
                                ) : null}
                              </span>
                            )}
                            <PathActions
                              staged={staged}
                              kind="file"
                              isSelected={isSelected}
                              pending={rowActionsPending}
                              statusClass={statusTone(status)}
                              onStash={() => handleStashFile(file)}
                              onDiscard={() => handleDiscardFile(file)}
                              onStageToggle={() => handleStageToggle(file)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <WorkingTreePathContextMenu
        target={contextTarget}
        repoPath={repoPath}
        staged={staged}
        pending={contextMenuPending}
        submodulePath={contextSubmodule?.path}
        onStage={(path) => stageMutation.mutate(path)}
        onUnstage={(path) => unstageMutation.mutate(path)}
        onStash={handleStashTarget}
        onDiscard={handleDiscardTarget}
        onIgnore={(target, scope) => setIgnoreTarget({ target, scope })}
        onOpenSubmodule={handleOpenSubmodule}
        onClose={() => setContextTarget(null)}
      />
      {ignoreTarget && (
        <IgnorePathDialog
          key={`${ignoreTarget.target.kind}:${ignoreTarget.target.path}:${ignoreTarget.scope}`}
          target={ignoreTarget.target}
          initialScope={ignoreTarget.scope}
          isPending={addIgnoreRulesMutation.isPending}
          onCancel={() => setIgnoreTarget(null)}
          onConfirm={handleIgnoreTarget}
        />
      )}
    </div>
  );
}

/**
 * Hover actions shared by file rows and folder rows: stash (unstaged only),
 * discard, and stage/unstage. Folder rows pass the directory path so Git
 * applies the action to everything beneath it.
 */
function PathActions({
  staged,
  kind,
  isSelected,
  pending,
  statusClass,
  onStash,
  onDiscard,
  onStageToggle,
}: {
  staged: boolean;
  kind: "file" | "folder";
  isSelected: boolean;
  pending: boolean;
  statusClass?: string;
  onStash: () => void;
  onDiscard: () => void;
  onStageToggle: () => void;
}) {
  const base =
    "inline-flex h-5 w-5 items-center justify-center rounded transition-all disabled:cursor-not-allowed disabled:opacity-50";
  const idle = isSelected
    ? ""
    : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100";

  return (
    <div className="ml-auto flex shrink-0 items-center gap-0.5">
      {!staged && (
        <button
          onClick={(event) => {
            event.stopPropagation();
            onStash();
          }}
          disabled={pending}
          className={cn(
            base,
            idle,
            "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]",
            isSelected && "text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10",
          )}
          title={`Stash ${kind} changes`}
        >
          <Archive className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        onClick={(event) => {
          event.stopPropagation();
          onDiscard();
        }}
        disabled={pending}
        className={cn(
          base,
          idle,
          "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-danger)]",
          isSelected && "text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10",
        )}
        title={`Discard ${kind} changes`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={(event) => {
          event.stopPropagation();
          onStageToggle();
        }}
        disabled={pending}
        className={cn(
          base,
          idle,
          "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-hover)] hover:text-[var(--color-text-primary)]",
          isSelected && "text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10",
          statusClass,
        )}
        title={`${staged ? "Unstage" : "Stage"} ${kind}`}
      >
        {staged ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
