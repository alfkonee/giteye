import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeftRight, GitBranch, Globe2, HardDrive, LockKeyhole, Pencil, Plus, RefreshCw, ShieldCheck, Tag as TagIcon, Trash2, UploadCloud, DownloadCloud, Wrench } from "lucide-react";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { formatDryRunPreview } from "../../lib/git-preview";
import { gitApi } from "../../lib/tauri-api";
import { useAppStore } from "../../stores/app-store";
import type { Branch, GitTag, LfsCommandPreview, LfsMigrationMode, LfsMigrationRequest, LfsTrackPattern, LfsTransferOperation, LfsTransferRequest, Remote, StashEntry } from "../../types/git";
import { appDialog } from "../common/AppDialogProvider";
import { EmptyState } from "../common/EmptyState";
import { Button, Select } from "../ui";
import { useGitRefActions } from "../../hooks/useGitRefActions";
import "./LocalGitViews.css";

function formatRelativeTime(value: string | null) {
  if (!value) return "—";

  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return value;

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (elapsedSeconds < 60) return "just now";

  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;

  const elapsedDays = Math.floor(elapsedHours / 24);
  return `${elapsedDays}d ago`;
}

function formatPreviewForDialog(lines: string[]) {
  if (lines.length === 0) {
    return "No file-level preview was returned.";
  }

  const visibleLines = lines.slice(0, 80);
  const suffix = lines.length > visibleLines.length
    ? `\n…${lines.length - visibleLines.length} more preview line(s) omitted.`
    : "";
  return `${visibleLines.join("\n")}${suffix}`;
}

function Header({ icon, title, detail, action }: { icon: ReactNode; title: string; detail: string; action?: ReactNode }) {
  return (
    <header className="local-git-header">
      <div className="local-git-heading">
        <span className="local-git-icon">{icon}</span>
        <div className="min-w-0">
          <h1>{title}</h1>
          <p>{detail}</p>
        </div>
      </div>
      <div className="local-git-header-action">{action}</div>
    </header>
  );
}





function currentOrFirstBranch(branches: Branch[], currentBranch?: string) {
  return currentBranch || branches.find((branch) => branch.isCurrent)?.shortName || branches[0]?.shortName || "";
}


export function RemotesView({ embedded = false }: { embedded?: boolean }) {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const queryClient = useQueryClient();
  const remotesQuery = useQuery(gitQueries.remotes(activeRepoPath));
  const branchesQuery = useQuery(gitQueries.branches(activeRepoPath));
  const snapshotQuery = useQuery(gitQueries.repositorySnapshot(activeRepoPath));
  const fetchMutation = useMutation(gitMutations.fetch(queryClient, activeRepoPath));
  const pullMutation = useMutation(gitMutations.pull(queryClient, activeRepoPath));
  const pushMutation = useMutation(gitMutations.push(queryClient, activeRepoPath));
  const addRemoteMutation = useMutation(gitMutations.addRemote(queryClient, activeRepoPath));
  const updateRemoteMutation = useMutation(gitMutations.updateRemote(queryClient, activeRepoPath));
  const deleteRemoteMutation = useMutation(gitMutations.deleteRemote(queryClient, activeRepoPath));
  const pruneRemoteMutation = useMutation(gitMutations.pruneRemote(queryClient, activeRepoPath));
  const pruneRemotePreviewMutation = useMutation(gitMutations.pruneRemoteDryRun(activeRepoPath));
  const pushBranchMutation = useMutation(gitMutations.pushBranch(queryClient, activeRepoPath));
  const pushBranchDryRunMutation = useMutation(gitMutations.pushBranchDryRun(activeRepoPath));
  const [remoteName, setRemoteName] = useState("");
  const [remoteUrl, setRemoteUrl] = useState("");

  const remotes = remotesQuery.data ?? [];
  const localBranches = (branchesQuery.data ?? []).filter((branch) => !branch.isRemote);
  const branchName = snapshotQuery.data?.repositoryInfo.currentBranch ?? undefined;
  const isMutating =
    fetchMutation.isPending ||
    pullMutation.isPending ||
    pushMutation.isPending ||
    addRemoteMutation.isPending ||
    updateRemoteMutation.isPending ||
    deleteRemoteMutation.isPending ||
    pruneRemoteMutation.isPending ||
    pruneRemotePreviewMutation.isPending ||
    pushBranchMutation.isPending ||
    pushBranchDryRunMutation.isPending;
  const failure =
    remotesQuery.error ??
    fetchMutation.error ??
    pullMutation.error ??
    pushMutation.error ??
    addRemoteMutation.error ??
    updateRemoteMutation.error ??
    deleteRemoteMutation.error ??
    pruneRemoteMutation.error ??
    pruneRemotePreviewMutation.error ??
    pushBranchMutation.error ??
    pushBranchDryRunMutation.error;
  const error = failure ? formatAppError(failure) : null;

  const addRemote = () => {
    const name = remoteName.trim();
    const url = remoteUrl.trim();
    if (!name || !url) return;
    addRemoteMutation.mutate(
      { name, url },
      {
        onSuccess: () => {
          setRemoteName("");
          setRemoteUrl("");
        },
      },
    );
  };

  const editRemote = async (remote: Remote) => {
    const fetchUrl = (await appDialog.prompt(
      `Fetch URL for ${remote.name}:`,
      remote.fetchUrl ?? remote.url,
      "Edit remote",
    ))?.trim();
    if (!fetchUrl) return;
    const pushUrl = (await appDialog.prompt(
      `Push URL for ${remote.name}:`,
      remote.pushUrl ?? remote.fetchUrl ?? remote.url,
      "Edit remote",
    ))?.trim();
    if (pushUrl === undefined) return;
    updateRemoteMutation.mutate({ name: remote.name, fetchUrl, pushUrl: pushUrl || null });
  };

  const deleteRemote = async (remote: Remote) => {
    if (!(await appDialog.confirm(
      `Delete remote "${remote.name}"? This removes the remote and its remote-tracking refs from this repository.`,
      "Delete remote?",
      "danger",
    ))) return;
    deleteRemoteMutation.mutate(remote.name);
  };

  const pruneRemote = async (remote: Remote) => {
    let previewLines: string[];
    try {
      previewLines = await pruneRemotePreviewMutation.mutateAsync(remote.name);
    } catch (error) {
      await appDialog.alert(
        `Unable to preview remote prune for "${remote.name}": ${formatAppError(error)}`,
        "Prune preview failed",
      );
      return;
    }

    const preview = previewLines.length > 0
      ? previewLines.slice(0, 12).join("\n")
      : "No stale remote-tracking refs reported by dry run.";
    const overflow = previewLines.length > 12 ? `\n…and ${previewLines.length - 12} more` : "";
    if (
      !(await appDialog.confirm(
        `Prune stale remote-tracking refs from "${remote.name}"?\n\nPreview:\n${preview}${overflow}\n\nRecovery: stale tracking refs can be recreated by fetching if the branch still exists on the remote; otherwise recover from a local branch or reflog tip.`,
        "Prune stale branches?",
      ))
    ) return;
    pruneRemoteMutation.mutate(remote.name);
  };

  const pushBranchToRemote = async (remote: Remote, forceWithLease: boolean) => {
    const defaultBranch = currentOrFirstBranch(localBranches, branchName);
    const localBranch = (await appDialog.prompt("Choose the local branch to push.", defaultBranch, "Push branch"))?.trim();
    if (!localBranch) return;
    const remoteBranch = (await appDialog.prompt("Choose the remote branch name.", localBranch, "Remote branch"))?.trim();
    if (remoteBranch === undefined) return;
    const target = `${remote.name}/${remoteBranch || localBranch}`;
    const setUpstream = !forceWithLease && await appDialog.confirm(
      `Set "${localBranch}" to track ${target} after push?`,
      "Set tracking upstream?",
    );
    const request = {
      remote: remote.name,
      localBranch,
      remoteBranch: remoteBranch || null,
      setUpstream,
      forceWithLease,
    };
    let previewText: string;
    try {
      previewText = formatDryRunPreview(
        await pushBranchDryRunMutation.mutateAsync(request),
        "Git did not report any ref updates for this push dry run.",
      );
    } catch (error) {
      await appDialog.alert(`Unable to preview push to ${target}: ${formatAppError(error)}`, "Push preview failed");
      return;
    }
    const forceWarning = forceWithLease
      ? "\n\nThis can rewrite the remote branch if your lease is current. Recovery: keep the old remote tip from a collaborator, reflog, or host audit log and push a recovery branch if this is wrong."
      : "";
    if (!(await appDialog.confirm(
      `Push "${localBranch}" to ${target}?${forceWarning}\n\nPreview:\n${previewText}`,
      forceWithLease ? "Force-with-lease push?" : "Push branch?",
      forceWithLease ? "danger" : "warning",
    ))) return;
    pushBranchMutation.mutate(request);
  };

  const pushCurrentBranch = async (remote: Remote) => {
    if (!branchName) return;
    const request = {
      remote: remote.name,
      localBranch: branchName,
      remoteBranch: branchName,
      setUpstream: false,
      forceWithLease: false,
    };
    let previewText: string;
    try {
      previewText = formatDryRunPreview(
        await pushBranchDryRunMutation.mutateAsync(request),
        "Git did not report any ref updates for this push dry run.",
      );
    } catch (error) {
      await appDialog.alert(
        `Unable to preview push to ${remote.name}/${branchName}: ${formatAppError(error)}`,
        "Push preview failed",
      );
      return;
    }
    if (!(await appDialog.confirm(
      `Push current branch "${branchName}" to ${remote.name}/${branchName}?\n\nPreview:\n${previewText}`,
      "Push current branch?",
    ))) return;
    pushMutation.mutate({ remote: remote.name, branch: branchName });
  };

  const scope = branchName ? `Current branch · ${branchName}` : "Repository remotes · No current branch";
  const fetchAll = <Button variant="primary" size="sm" disabled={!activeRepoPath || isMutating} onClick={() => fetchMutation.mutate(undefined)}><RefreshCw className="h-3.5 w-3.5" />Fetch all</Button>;
  return (
    <section className={`local-git-view${embedded ? " local-git-view-embedded" : ""}`} aria-label={embedded ? "Repository remotes" : undefined}>
      {embedded ? <div className="local-git-embedded-header"><span className="local-git-badge">{scope}</span>{fetchAll}</div> : (
        <Header icon={<Globe2 className="h-5 w-5" />} title="Remotes" detail={scope} action={fetchAll} />
      )}
      <div className="local-git-content">
        <div className="local-git-form-panel">
          <div className="local-git-create-remotes">
            <label className="local-git-field"><span>New remote name</span><input value={remoteName} onChange={(event) => setRemoteName(event.target.value)} placeholder="origin" /></label>
            <label className="local-git-field"><span>Remote URL</span><input value={remoteUrl} onChange={(event) => setRemoteUrl(event.target.value)} placeholder="SSH or HTTPS URL" /></label>
            <Button variant="primary" size="sm" disabled={!activeRepoPath || isMutating || !remoteName.trim() || !remoteUrl.trim()} onClick={addRemote}><Plus className="h-3.5 w-3.5" />Add remote</Button>
          </div>
        </div>
        {error && <div className="local-git-error local-git-error-inset" role="alert">{error}</div>}
        {remotesQuery.isLoading ? <EmptyState title="Loading remotes…" /> : remotesQuery.isError ? <EmptyState title="Remotes could not be loaded." /> : remotes.length === 0 ? <EmptyState title="No Git remotes configured for this repository." /> : (
          <div className="grid gap-3">
            {remotes.map((remote) => (
              <RemoteCard
                key={remote.name}
                remote={remote}
                branchName={branchName}
                disabled={isMutating}
                onFetch={() => fetchMutation.mutate(remote.name)}
                onPull={() => pullMutation.mutate({ remote: remote.name, branch: branchName })}
                onPush={() => pushCurrentBranch(remote)}
                onPushBranch={() => pushBranchToRemote(remote, false)}
                onForcePushBranch={() => pushBranchToRemote(remote, true)}
                onEdit={() => editRemote(remote)}
                onPrune={() => pruneRemote(remote)}
                onDelete={() => deleteRemote(remote)}
              />
            ))}
          </div>
        )}
        <p className="local-git-note">Push and prune actions show a dry run before confirmation. Pull and push current operate on {branchName || "the current branch"}.</p>
      </div>
    </section>
  );
}

function RemoteCard({
  remote,
  branchName,
  disabled,
  onFetch,
  onPull,
  onPush,
  onPushBranch,
  onForcePushBranch,
  onEdit,
  onPrune,
  onDelete,
}: {
  remote: Remote;
  branchName?: string;
  disabled: boolean;
  onFetch: () => void;
  onPull: () => void;
  onPush: () => void;
  onPushBranch: () => void;
  onForcePushBranch: () => void;
  onEdit: () => void;
  onPrune: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="local-git-card">
      <div className="local-git-card-layout">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-semibold"><Globe2 className="h-4 w-4 text-[var(--color-accent)]" />{remote.name}</h2>
          <dl className="mt-3 grid gap-2 text-sm">
            <div className="local-git-url"><dt>Fetch</dt><dd title={remote.fetchUrl ?? remote.url}>{remote.fetchUrl ?? remote.url}</dd></div>
            <div className="local-git-url"><dt>Push</dt><dd title={remote.pushUrl ?? remote.url}>{remote.pushUrl ?? remote.url}</dd></div>
          </dl>
        </div>
        <div className="local-git-actions">
          <Button variant="secondary" size="sm" disabled={disabled} onClick={onEdit}><Pencil className="h-3.5 w-3.5" />Edit URLs…</Button>
          <Button variant="secondary" size="sm" disabled={disabled} onClick={onPrune}>Prune…</Button>
          <Button variant="danger" size="sm" disabled={disabled} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />Delete…</Button>
        </div>
      </div>
      <div className="local-git-actions local-git-remote-sync">
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onFetch}><RefreshCw className="h-3.5 w-3.5" />Fetch</Button>
        <Button variant="ghost" size="sm" disabled={disabled || !branchName} onClick={onPull}><DownloadCloud className="h-3.5 w-3.5" />Pull current</Button>
        <Button variant="ghost" size="sm" disabled={disabled || !branchName} onClick={onPush}><UploadCloud className="h-3.5 w-3.5" />Push current…</Button>
        <Button variant="ghost" size="sm" disabled={disabled} onClick={onPushBranch}><GitBranch className="h-3.5 w-3.5" />Push branch…</Button>
        <Button variant="danger" size="sm" disabled={disabled} onClick={onForcePushBranch}>Force-with-lease push…</Button>
      </div>
    </article>
  );
}

export function StashesView() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const queryClient = useQueryClient();
  const stashesQuery = useQuery(gitQueries.stashes(activeRepoPath));
  const createStash = useMutation(gitMutations.createStash(queryClient, activeRepoPath));
  const actions = useGitRefActions();
  const [message, setMessage] = useState("");
  const [includeUntracked, setIncludeUntracked] = useState(true);
  const [restoreSelection, setRestoreSelection] = useState<{ repoPath: string | null; stash: StashEntry } | null>(null);
  const restoreStash = restoreSelection?.repoPath === activeRepoPath ? restoreSelection?.stash : undefined;
  const restoreDialog = useRef<HTMLDialogElement>(null);
  const restoreTitleId = useId();

  useEffect(() => {
    const dialog = restoreDialog.current;
    if (restoreStash && !dialog?.open) dialog?.showModal();
    if (!restoreStash && dialog?.open) dialog.close();
  }, [restoreStash]);

  const stashes = stashesQuery.data ?? [];
  const isMutating = createStash.isPending || actions.isBusy;
  const failure = stashesQuery.error ?? createStash.error ?? actions.error;
  const error = failure ? formatAppError(failure) : null;

  const create = () => {
    createStash.mutate(
      { message: message.trim() || undefined, includeUntracked },
      { onSuccess: () => setMessage("") },
    );
  };


  return (
    <section className="local-git-view">
      <Header icon={<Archive className="h-5 w-5" />} title="Stashes" detail="Local work-in-progress · This repository only" />
      <main className="local-git-content">
        <div className="local-git-form-panel">
          <div className="local-git-create-stash">
            <label className="local-git-field"><span>Stash message · optional</span><input
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Describe the work to save"
            /></label>
            <label className="inline-flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
              <input type="checkbox" checked={includeUntracked} onChange={(event) => setIncludeUntracked(event.target.checked)} />
              Include untracked
            </label>
            <Button variant="primary" size="sm" disabled={!activeRepoPath || isMutating} onClick={create}><Plus className="h-3.5 w-3.5" />Create stash</Button>
          </div>
        </div>
        {error && <div className="local-git-error local-git-error-inset" role="alert">{error}</div>}
        {stashesQuery.isLoading ? <EmptyState title="Loading stashes…" /> : stashesQuery.isError ? <EmptyState title="Stashes could not be loaded." /> : stashes.length === 0 ? <EmptyState title="No stashes in this repository." /> : (
          <div className="grid gap-3">
            {stashes.map((stash) => (
              <StashCard
                key={`${stash.name}-${stash.commitHash}`}
                stash={stash}
                disabled={isMutating}
                onRestore={() => setRestoreSelection({ repoPath: activeRepoPath, stash })}
                onDrop={() => void actions.dropStash(stash)}
                onBranch={() => void actions.branchFromStash(stash)}
              />
            ))}
          </div>
        )}
      </main>
      <dialog ref={restoreDialog} className="local-git-dialog" aria-labelledby={restoreTitleId} onClose={() => setRestoreSelection(null)}>
        {restoreStash && <>
          <h2 id={restoreTitleId}>Apply or pop {restoreStash.name}?</h2>
          <p className="font-semibold">{restoreStash.message || "Stashed changes"}</p>
          <p className="local-git-muted font-mono">{restoreStash.branch ? `${restoreStash.branch} · ` : ""}{restoreStash.shortHash}</p>
          <aside className="local-git-notice">
            <p>Apply restores changes and keeps the stash. Pop removes the stash only after a successful apply.</p>
            <p>If conflicts occur, resolve them in Workspace before continuing.</p>
          </aside>
          <p className="local-git-muted">Branch creates a branch from the stash for separate work.</p>
          <div className="local-git-actions local-git-dialog-actions">
            <Button variant="secondary" size="sm" onClick={() => restoreDialog.current?.close()}>Cancel</Button>
            <Button variant="primary" size="sm" disabled={isMutating} onClick={() => { restoreDialog.current?.close(); void actions.applyStash(restoreStash); }}>Apply · keep stash</Button>
            <Button variant="secondary" size="sm" disabled={isMutating} onClick={() => { restoreDialog.current?.close(); void actions.popStash(restoreStash); }}>Pop stash</Button>
          </div>
        </>}
      </dialog>
    </section>
  );
}

function StashCard({ stash, disabled, onRestore, onDrop, onBranch }: { stash: StashEntry; disabled: boolean; onRestore: () => void; onDrop: () => void; onBranch: () => void }) {
  return (
    <article className="local-git-card">
      <div className="local-git-card-layout">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm text-[var(--color-text-muted)]"><Archive className="h-4 w-4" />{stash.name} · {formatRelativeTime(stash.timestamp)}</div>
          <h2 className="mt-2 break-words font-semibold">{stash.message || "Stashed changes"}</h2>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{stash.branch ? `${stash.branch} · ` : ""}{stash.shortHash}</p>
        </div>
        <div className="local-git-actions">
          <Button variant="secondary" size="sm" disabled={disabled} onClick={onRestore}>Restore…</Button>
          <Button variant="secondary" size="sm" disabled={disabled} onClick={onBranch}><GitBranch className="h-3.5 w-3.5" />Branch…</Button>
          <Button variant="danger" size="sm" disabled={disabled} onClick={onDrop}><Trash2 className="h-3.5 w-3.5" />Drop…</Button>
        </div>
      </div>
    </article>
  );
}

export function TagsView() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const queryClient = useQueryClient();
  const tagsQuery = useQuery(gitQueries.tags(activeRepoPath));
  const createTag = useMutation(gitMutations.createTag(queryClient, activeRepoPath));
  const actions = useGitRefActions();
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [selectedTagName, setSelectedTagName] = useState<string | null>(null);

  const tags = tagsQuery.data;
  const isMutating = createTag.isPending || actions.isBusy;
  const failure = tagsQuery.error ?? createTag.error ?? actions.error;
  const error = failure ? formatAppError(failure) : null;
  const sortedTags = useMemo(() => tags ? [...tags].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : [], [tags]);
  const selectedTag = sortedTags.find((tag) => tag.name === selectedTagName) ?? sortedTags[0];

  const create = () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;

    createTag.mutate(
      { name: trimmedName, target: target.trim() || undefined, message: message.trim() || undefined },
      {
        onSuccess: () => {
          setName("");
          setTarget("");
          setMessage("");
        },
      },
    );
  };


  return (
    <section className="local-git-view">
      <Header icon={<TagIcon className="h-5 w-5" />} title="Tags" detail="Local tags · Remote changes are reviewed separately" />
      <main className="local-git-content">
        <div className="local-git-form-panel">
          <div className="local-git-create-tags">
            <label className="local-git-field"><span>Tag name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="v1.0.0" /></label>
            <label className="local-git-field"><span>Target · default HEAD</span><input value={target} onChange={(event) => setTarget(event.target.value)} placeholder="HEAD" /></label>
            <label className="local-git-field"><span>Annotation · optional</span><input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Leave empty for a lightweight tag" /></label>
            <Button variant="primary" size="sm" disabled={!activeRepoPath || isMutating || !name.trim()} onClick={create}><Plus className="h-3.5 w-3.5" />Create</Button>
          </div>
        </div>
        {error && <div className="local-git-error local-git-error-inset" role="alert">{error}</div>}
        {tagsQuery.isLoading ? <EmptyState title="Loading tags…" /> : tagsQuery.isError ? <EmptyState title="Tags could not be loaded." /> : sortedTags.length === 0 ? <EmptyState title="No local tags in this repository." /> : (
          <>
            <div className="local-git-table-scroll" role="region" aria-label="Local tag list" tabIndex={0}>
              <table className="local-git-table">
                <caption className="sr-only">Local tags. Select a tag to inspect its actions.</caption>
                <thead><tr><th scope="col">Tag</th><th scope="col">Kind</th><th scope="col">Subject</th><th scope="col">Target</th></tr></thead>
                <tbody>{sortedTags.map((tag) => (
                  <tr key={tag.name} className={selectedTag?.name === tag.name ? "is-selected" : undefined}>
                    <td><button type="button" className="local-git-tag-select" aria-pressed={selectedTag?.name === tag.name} onClick={() => setSelectedTagName(tag.name)}>{tag.name}</button></td>
                    <td>{tag.annotated ? "Annotated" : "Lightweight"}</td>
                    <td>{tag.subject ?? "No tag subject"}</td>
                    <td className="font-mono">{tag.shortHash}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {selectedTag && <TagCard
              tag={selectedTag}
              disabled={isMutating}
              onPush={() => void actions.pushTag(selectedTag)}
              onDeleteRemote={() => void actions.deleteRemoteTag(selectedTag)}
              onDelete={() => void actions.deleteLocalTag(selectedTag)}
            />}
          </>
        )}
      </main>
    </section>
  );
}
export function LfsView() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const queryClient = useQueryClient();
  const { data: lfsStatus, isLoading, error } = useQuery(gitQueries.lfsStatus(activeRepoPath));
  const branchName = useQuery(gitQueries.repositorySnapshot(activeRepoPath)).data?.repositoryInfo.currentBranch;
  const installMutation = useMutation(gitMutations.installLfs(queryClient, activeRepoPath));
  const trackMutation = useMutation(gitMutations.trackLfsPattern(queryClient, activeRepoPath));
  const untrackMutation = useMutation(gitMutations.untrackLfsPattern(queryClient, activeRepoPath));
  const lockMutation = useMutation(gitMutations.lockLfsFile(queryClient, activeRepoPath));
  const unlockMutation = useMutation(gitMutations.unlockLfsFile(queryClient, activeRepoPath));
  const transferMutation = useMutation(gitMutations.startLfsTransfer(queryClient, activeRepoPath));
  const pruneMutation = useMutation(gitMutations.startLfsPrune(queryClient, activeRepoPath));
  const fsckMutation = useMutation(gitMutations.startLfsFsck(queryClient, activeRepoPath));
  const migrationMutation = useMutation(gitMutations.startLfsMigration(queryClient, activeRepoPath));
  const transferPreviewMutation = useMutation({
    mutationFn: ({ repoPath, request }: { repoPath: string; request: LfsTransferRequest }) => gitApi.previewLfsTransfer(repoPath, request),
  });
  const [pattern, setPattern] = useState("");
  const [lockPath, setLockPath] = useState("");
  const [lockRemote, setLockRemote] = useState("origin");
  const [remote, setRemote] = useState("origin");
  const [transferOperation, setTransferOperation] = useState<LfsTransferOperation>("fetch");
  const [transferRef, setTransferRef] = useState("");
  const [transferInclude, setTransferInclude] = useState("");
  const [transferExclude, setTransferExclude] = useState("");
  const [transferAll, setTransferAll] = useState(false);
  const [pruneVerifyRemote, setPruneVerifyRemote] = useState(true);
  const [pruneForce, setPruneForce] = useState(false);
  const [fsckRevision, setFsckRevision] = useState("");
  const [migrationMode, setMigrationMode] = useState<LfsMigrationMode>("import");
  const [migrationInclude, setMigrationInclude] = useState("");
  const [migrationExclude, setMigrationExclude] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<"tracking" | "transfers" | "cleanup" | "migration">("tracking");
  const previewBusyRef = useRef(false);
  const locksQuery = useQuery(gitQueries.lfsLocks(activeRepoPath, lockRemote.trim() || null, Boolean(lfsStatus?.available) && activeTab === "tracking"));
  const pending = previewBusy || [installMutation, trackMutation, untrackMutation, lockMutation, unlockMutation, transferMutation, transferPreviewMutation, pruneMutation, fsckMutation, migrationMutation].some((mutation) => mutation.isPending);
  const mutationError = [installMutation, trackMutation, untrackMutation, lockMutation, unlockMutation, transferMutation, transferPreviewMutation, pruneMutation, fsckMutation, migrationMutation].find((mutation) => mutation.error)?.error;
  const statusError = error ?? mutationError ?? (activeTab === "tracking" ? locksQuery.error : null) ?? lfsStatus?.error;
  const transferPreview = transferPreviewMutation.variables?.repoPath === activeRepoPath ? transferPreviewMutation.data : undefined;

  const trackPattern = () => {
    const nextPattern = pattern.trim();
    if (pending || !nextPattern) return;
    trackMutation.mutate(nextPattern, { onSuccess: () => setPattern("") });
  };

  const previewAndConfirm = async (loadPreview: () => Promise<LfsCommandPreview>, action: string) => {
    if (previewBusyRef.current) return false;
    previewBusyRef.current = true;
    setPreviewBusy(true);
    try {
      const preview = await loadPreview();
      const warning = preview.destructive
        ? "\n\nWarning: the requested operation is destructive. Review the preview carefully."
        : "";
      return await appDialog.confirm(
        `${action}?\n\n${preview.description}\n\nCommand:\n${preview.command.join(" ")}\n\nPreview:\n${formatPreviewForDialog(preview.lines)}${warning}`,
        `${action}?`,
        preview.destructive ? "danger" : "warning",
      );
    } catch (previewError) {
      await appDialog.alert(
        `Unable to preview ${action.toLowerCase()}: ${formatAppError(previewError)}`,
        "LFS preview failed",
      );
      return false;
    } finally {
      previewBusyRef.current = false;
      setPreviewBusy(false);
    }
  };

  const startTransfer = () => {
    if (!activeRepoPath) return;
    const request: LfsTransferRequest = {
      operation: transferOperation,
      remote: remote.trim() || null,
      reference: transferOperation === "pull" || (transferOperation === "push" && transferAll) ? null : transferRef.trim() || null,
      include: transferAll || transferOperation === "push" ? null : transferInclude.trim() || null,
      exclude: transferAll || transferOperation === "push" ? null : transferExclude.trim() || null,
      all: transferAll,
    };
    transferPreviewMutation.mutate({ repoPath: activeRepoPath, request });
  };

  const startPrune = async () => {
    if (!activeRepoPath) return;
    const request = { verifyRemote: pruneVerifyRemote, force: pruneForce };
    if (await previewAndConfirm(() => gitApi.previewLfsPrune(activeRepoPath, request), "Prune local LFS objects")) {
      pruneMutation.mutate(request);
    }
  };

  const startFsck = async () => {
    if (!activeRepoPath) return;
    const revision = fsckRevision.trim() || null;
    if (await previewAndConfirm(() => gitApi.previewLfsFsck(activeRepoPath, revision), "Run LFS integrity repair")) {
      fsckMutation.mutate(revision);
    }
  };

  const startMigration = async () => {
    if (!activeRepoPath || !migrationInclude.trim()) return;
    const request: LfsMigrationRequest = {
      mode: migrationMode,
      include: migrationInclude.trim(),
      exclude: migrationExclude.trim() || null,
      includeRefs: [],
      everything: false,
      remote: remote.trim() || null,
    };
    const confirmed = await previewAndConfirm(
      () => gitApi.previewLfsMigration(activeRepoPath, request),
      `Rewrite Git history with LFS migrate ${migrationMode}`,
    );
    if (confirmed && await appDialog.confirm(
      "This rewrites commit history and requires a clean worktree. GitEye will create a recovery branch before starting. Continue?",
      "Rewrite Git history?",
      "danger",
    )) {
      migrationMutation.mutate(request);
    }
  };

  const fieldClass = "local-git-input";
  const locks = [...(locksQuery.data?.ours ?? []), ...(locksQuery.data?.theirs ?? [])];
  const unlockLfsFile = async (lock: { id: string; path: string; ours: boolean; owner: string | null }) => {
    const force = !lock.ours;
    if (force && !(await appDialog.confirm(
      `Force unlock ${lock.path}, owned by ${lock.owner ?? "another user"}, on ${lockRemote.trim() || "the default remote"}?`,
      "Force unlock LFS file?",
      "danger",
    ))) return;
    unlockMutation.mutate({ lockId: lock.id, remote: lockRemote.trim() || null, force });
  };

  return (
    <section className="local-git-view">
      <Header
        icon={<HardDrive className="h-4 w-4" />}
        title="Git LFS"
        detail={lfsStatus?.available ? `${lfsStatus.version ?? "Git LFS available"}${lfsStatus.gitVersion ? ` · ${lfsStatus.gitVersion}` : ""}` : "Large file storage status"}
        action={<Button variant="primary" size="sm" disabled={pending || !activeRepoPath} onClick={() => installMutation.mutate()}>Install local hooks</Button>}
      />
      <nav className="local-git-tabs" aria-label="Git LFS sections">
        {([
          ["tracking", "Tracking & locks"],
          ["transfers", "Transfers"],
          ["cleanup", "Integrity & cleanup"],
          ["migration", "History migration"],
        ] as const).map(([tab, label]) => (
          <button key={tab} type="button" aria-current={activeTab === tab ? "page" : undefined} onClick={() => setActiveTab(tab)}>{label}</button>
        ))}
      </nav>
      {statusError && <div className="local-git-error" role="alert">{formatAppError(statusError)}</div>}
      <div className="local-git-content">
        {isLoading ? (
          <EmptyState title="Loading Git LFS status…" />
        ) : error ? (
          <EmptyState title="Git LFS status could not be loaded." />
        ) : !lfsStatus?.available ? (
          <EmptyState title="Git LFS is not available for this repository. Install git-lfs, then install local hooks here." />
        ) : (
          <div className="local-git-stack">
            {activeTab === "tracking" && <>
            <div className="local-git-status-grid">
              <LfsStatusCard label="Hooks" value={lfsStatus.hooksInstalled ? "Installed" : "Missing"} />
              <LfsStatusCard label="Endpoint" value={lfsStatus.endpoint ?? "Default / not reported"} mono />
              <LfsStatusCard label="Media directory" value={lfsStatus.localMediaDir ?? "Not reported"} mono />
              <LfsStatusCard label="Concurrent transfers" value={lfsStatus.concurrentTransfers?.toString() ?? "Default"} />
            </div>
            <div className="local-git-tracking">
            <div className="local-git-panel">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Tracked patterns</h3>
                  <p className="text-xs text-[var(--color-text-muted)]">Stored in .gitattributes or local attributes.</p>
                </div>
              </div>
              <div className="local-git-field mt-3"><label htmlFor="lfs-track-pattern">New pattern</label><div className="flex gap-2">
                 <input
                  id="lfs-track-pattern"
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value)}
                  onKeyDown={(event) => event.key === "Enter" && trackPattern()}
                  placeholder="*.psd or assets/**"
                   className={`${fieldClass} flex-1`}
                />
                <Button variant="primary" size="sm" disabled={pending || !pattern.trim()} onClick={trackPattern}>Track</Button>
             </div></div>
              <div className="mt-4 space-y-2">
                {lfsStatus.trackedPatterns.length > 0 ? (
                  lfsStatus.trackedPatterns.map((trackedPattern) => (
                    <LfsPatternRow
                      key={`${trackedPattern.source ?? "local"}-${trackedPattern.pattern}`}
                      trackedPattern={trackedPattern}
                      disabled={pending}
                      onUntrack={() => untrackMutation.mutate(trackedPattern.pattern)}
                    />
                  ))
                ) : (
                  <EmptyState title={lfsStatus.error ? "Tracked LFS patterns could not be loaded." : "No Git LFS patterns configured."} />
                )}
              </div>
            </div>
            <div className="local-git-panel">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Tracked files</h3>
                  <p className="text-xs text-[var(--color-text-muted)]">Objects currently reported by git lfs ls-files.</p>
                </div>
                <span className="rounded bg-[var(--color-bg-tertiary)] px-2 py-1 text-xs text-[var(--color-text-secondary)]">{lfsStatus.files.length} files</span>
              </div>
              <div className="local-git-table-scroll mt-4" role="region" aria-label="Tracked LFS objects" tabIndex={0}>
                {lfsStatus.files.length > 0 ? (
                  <table className="local-git-table">
                    <caption className="sr-only">Tracked LFS files</caption>
                    <thead><tr><th scope="col">Tracked file</th><th scope="col">Object / size</th><th scope="col">Action</th></tr></thead>
                    <tbody>{lfsStatus.files.map((file) => {
                      const locked = locks.some((lock) => lock.path === file.path);
                      return (
                    <tr key={`${file.oid}-${file.path}`}>
                      <td className="font-mono">{file.path}</td>
                      <td><div className="local-git-object" title={file.oid}>{file.oid}</div><span>{file.size ?? "—"}</span></td>
                      <td>
                        <Button variant="secondary" size="sm" disabled={pending || locked} onClick={() => lockMutation.mutate({ path: file.path, remote: lockRemote.trim() || null })}><LockKeyhole className="h-3 w-3" />{locked ? "Locked" : "Lock"}</Button>
                      </td>
                    </tr>
                      );
                    })}</tbody>
                  </table>
                ) : (
                  <div className="p-4"><EmptyState title="No Git LFS files found." /></div>
                )}
              </div>
            </div>
            </div>

            <div className="local-git-panel">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]"><LockKeyhole className="h-4 w-4 text-[var(--color-accent)]" />Remote file locks · {lockRemote.trim() || "default remote"}</h3><p className="text-xs text-[var(--color-text-muted)]">Coordinate edits through the selected remote. Force unlock requires confirmation.</p></div>
                <Button variant="secondary" size="sm" disabled={pending || locksQuery.isFetching} onClick={() => locksQuery.refetch()}><RefreshCw className="h-3.5 w-3.5" />Refresh</Button>
              </div>
              <div className="local-git-create-remotes local-git-lock-form">
                <label className="local-git-field"><span>Path to lock</span><input className={fieldClass} value={lockPath} onChange={(event) => setLockPath(event.target.value)} placeholder="assets/hero.psd" /></label>
                <label className="local-git-field"><span>Lock remote</span><input className={fieldClass} value={lockRemote} onChange={(event) => setLockRemote(event.target.value)} placeholder="Default remote" /></label>
                <Button variant="primary" size="sm" disabled={pending || !lockPath.trim()} onClick={() => lockMutation.mutate({ path: lockPath.trim(), remote: lockRemote.trim() || null }, { onSuccess: () => setLockPath("") })}>Lock file</Button>
              </div>
              <div className="local-git-table-scroll mt-4" role="region" aria-label="Remote LFS file locks" tabIndex={0}>
                {locksQuery.isLoading ? <div className="p-4"><EmptyState title="Loading LFS locks…" /></div> : locksQuery.isError ? <div className="p-4"><EmptyState title="Remote locks could not be loaded." /></div> : locks.length === 0 ? <div className="p-4"><EmptyState title="No LFS locks reported by the remote." /></div> : <table className="local-git-table">
                  <caption className="sr-only">File locks on {lockRemote.trim() || "the default remote"}</caption>
                  <thead><tr><th scope="col">File</th><th scope="col">Owner</th><th scope="col">Lock ID</th><th scope="col">Action</th></tr></thead>
                  <tbody>{locks.map((lock) => (
                  <tr key={lock.id}>
                    <td className="font-mono">{lock.path}</td>
                    <td>{lock.ours ? "You" : lock.owner ?? "Another user"}{lock.lockedAt && <div className="local-git-muted">{formatRelativeTime(lock.lockedAt)}</div>}</td>
                    <td className="font-mono">{lock.id}</td>
                    <td>
                    <Button variant={lock.ours ? "secondary" : "danger"} size="sm" disabled={pending} onClick={() => void unlockLfsFile(lock)}>
                      {lock.ours ? "Unlock" : "Force unlock"}
                    </Button>
                    </td>
                  </tr>
                ))}</tbody></table>}
              </div>
            </div>
            </>}

            {activeTab === "transfers" && <div className="local-git-two-column">
              <div className="local-git-panel">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><ArrowLeftRight className="h-4 w-4 text-[var(--color-accent)]" />Transfer objects</h3>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">Preview downloads, worktree population, or uploads before queuing them.</p>
                <fieldset className="mt-3 grid gap-2" disabled={pending} onChange={() => transferPreviewMutation.reset()}>
                  <span className="local-git-label">Operation</span>
                  <Select
                    ariaLabel="Transfer operation"
                    className={fieldClass}
                    value={transferOperation}
                    disabled={pending}
                    onValueChange={(operation) => {
                      setTransferOperation(operation as LfsTransferOperation);
                      setTransferAll(false);
                      transferPreviewMutation.reset();
                    }}
                    options={[
                      { value: "fetch", label: "Fetch" },
                      { value: "pull", label: "Pull" },
                      { value: "push", label: "Push" },
                    ]}
                  />
                  <div className={`grid gap-2 ${transferOperation === "pull" ? "" : "sm:grid-cols-2"}`}><label className="local-git-field"><span>Remote</span><input className={fieldClass} value={remote} onChange={(event) => setRemote(event.target.value)} placeholder="Default remote" /></label>{transferOperation !== "pull" ? <label className="local-git-field"><span>Ref {transferOperation === "push" && !transferAll ? "· required" : "· optional"}</span><input className={fieldClass} value={transferRef} onChange={(event) => setTransferRef(event.target.value)} placeholder="main" disabled={transferOperation === "push" && transferAll} /></label> : null}</div>
                  {transferOperation !== "push" ? <div className="grid gap-2 sm:grid-cols-2"><label className="local-git-field"><span>Include paths</span><input className={fieldClass} value={transferInclude} onChange={(event) => setTransferInclude(event.target.value)} placeholder="All paths" disabled={transferAll} /></label><label className="local-git-field"><span>Exclude paths</span><input className={fieldClass} value={transferExclude} onChange={(event) => setTransferExclude(event.target.value)} placeholder="None" disabled={transferAll} /></label></div> : null}
                  {transferOperation !== "pull" ? <LfsCheckbox checked={transferAll} onChange={setTransferAll} label="All refs / objects" /> : null}
                  <Button variant="primary" size="sm" disabled={pending || (transferOperation === "push" && (!remote.trim() || (!transferAll && !transferRef.trim())))} onClick={startTransfer}>{transferPreviewMutation.isPending ? "Loading transfer preview…" : "Preview and start"}</Button>
                </fieldset>
              </div>
              <aside className="local-git-notice">
                <h3>Transfer scope</h3>
                <dl className="local-git-scope">
                  <dt>Operation</dt><dd>{transferOperation}</dd>
                  <dt>Remote</dt><dd>{remote.trim() || "Default remote"}</dd>
                  <dt>Refs</dt><dd>{transferOperation === "pull" ? branchName || "Current checkout" : transferOperation === "fetch" && transferRef.trim() ? transferRef.trim() : transferAll ? "All refs / objects" : transferRef.trim() || "Default ref"}</dd>
                  {transferOperation !== "push" && !transferAll && <>
                    <dt>Include</dt><dd>{transferInclude.trim() || "Git LFS default"}</dd>
                    <dt>Exclude</dt><dd>{transferExclude.trim() || "Git LFS default"}</dd>
                  </>}
                </dl>
                <p>Fetch downloads objects without changing files. Pull populates files in the working tree. Push uploads objects for the chosen ref or all refs.</p>
                {transferPreview ? <>
                  <h3>Transfer preview</h3>
                  <p>{transferPreview.description}</p>
                  <pre className="local-git-preview">{transferPreview.command.join(" ")}{"\n\n"}{formatPreviewForDialog(transferPreview.lines)}</pre>
                  <div className="local-git-actions">
                    <Button variant="secondary" size="sm" onClick={() => transferPreviewMutation.reset()}>Cancel preview</Button>
                    <Button variant="primary" size="sm" disabled={pending} onClick={() => {
                      const request = transferPreviewMutation.variables?.request;
                      if (!request) return;
                      transferPreviewMutation.reset();
                      transferMutation.mutate(request);
                    }}>Confirm LFS {transferOperation}</Button>
                  </div>
                </> : <p>Load the dry-run command and results before confirming. Queued progress appears in Activity.</p>}
              </aside>
            </div>}

            {activeTab === "cleanup" && <div className="local-git-two-column"><div className="local-git-panel">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-[var(--color-accent)]" />Integrity repair</h3>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">Verify LFS pointers and object contents. Repair may move corrupt objects to the LFS bad-object directory.</p>
                <div className="mt-3 grid gap-2">
                  <label className="local-git-field"><span>Fsck revision · default HEAD</span><input className={fieldClass} value={fsckRevision} onChange={(event) => setFsckRevision(event.target.value)} placeholder="HEAD" /></label>
                  <Button variant="secondary" size="sm" disabled={pending} onClick={startFsck}>Preview and run fsck</Button>
                </div>
              </div>
              <div className="local-git-panel">
                <h3 className="text-sm font-semibold">Prune local LFS objects</h3>
                <p className="local-git-note">Review the dry run before deleting local objects.</p>
                <div className="mt-3 grid gap-2">
                  <LfsCheckbox checked={pruneVerifyRemote} onChange={setPruneVerifyRemote} label="Verify objects exist remotely" />
                  <LfsCheckbox checked={pruneForce} onChange={setPruneForce} label="Force prune" />
                  <Button variant="danger" size="sm" disabled={pending} onClick={startPrune}>Preview and prune</Button>
                </div>
                <p className="local-git-note">{pruneVerifyRemote ? "Remote verification is enabled." : "Remote verification is disabled. Objects may have no recoverable remote copy."} {pruneForce ? "Force prune is enabled." : ""}</p>
              </div>
            </div>}

            {activeTab === "migration" && <div className="local-git-two-column"><div className="local-git-panel">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><Wrench className="h-4 w-4 text-[var(--color-danger)]" />History migration</h3>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">Rewrite selected history. A clean worktree is required and a recovery branch is created automatically.</p>
                <div className="mt-3 grid gap-2">
                  <span className="local-git-label">Mode</span>
                  <Select
                    ariaLabel="Migration mode"
                    className={fieldClass}
                    value={migrationMode}
                    onValueChange={(mode) => setMigrationMode(mode as LfsMigrationMode)}
                    options={[
                      { value: "import", label: "Import into LFS" },
                      { value: "export", label: "Export from LFS" },
                    ]}
                  />
                  <label className="local-git-field"><span>Include pattern · required</span><input className={fieldClass} value={migrationInclude} onChange={(event) => setMigrationInclude(event.target.value)} placeholder="*.psd" /></label>
                  <label className="local-git-field"><span>Exclude pattern</span><input className={fieldClass} value={migrationExclude} onChange={(event) => setMigrationExclude(event.target.value)} placeholder="None" /></label>
                  {migrationMode === "export" && <label className="local-git-field"><span>Export object remote</span><input className={fieldClass} value={remote} onChange={(event) => { setRemote(event.target.value); transferPreviewMutation.reset(); }} placeholder="Default remote" /></label>}
                  <Button variant="danger" size="sm" disabled={pending || !migrationInclude.trim()} onClick={startMigration}>Preview history rewrite</Button>
                </div>
              </div>
              <aside className="local-git-notice local-git-notice-danger">
                <h3>This rewrites commit history</h3>
                <p>A clean working tree is required. GitEye creates a recovery branch before starting.</p>
                <h3>Preview scope</h3>
                <dl className="local-git-scope">
                  <dt>Branch</dt><dd>{branchName ? `${branchName} · checked-out branch only` : "Checked-out branch only"}</dd>
                  <dt>Mode</dt><dd>{migrationMode}</dd>
                  <dt>Include</dt><dd>{migrationInclude.trim() || "Required"}</dd>
                  <dt>Exclude</dt><dd>{migrationExclude.trim() || "None"}</dd>
                  {migrationMode === "export" && <><dt>Object remote</dt><dd>{remote.trim() || "Default remote"}</dd></>}
                </dl>
                <p>No remote refs are fetched. Review the preview, then confirm the history rewrite. Use the recovery branch to retain the pre-migration history.</p>
              </aside>
            </div>}
          </div>
        )}
      </div>
    </section>
  );
}

function LfsStatusCard({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return <div className="local-git-status"><div className="local-git-label">{label}</div><div className={`mt-1 truncate text-xs ${mono ? "font-mono" : ""}`} title={value}>{value}</div></div>;
}

function LfsCheckbox({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)]"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="accent-[var(--color-accent)]" />{label}</label>;
}

function LfsPatternRow({ trackedPattern, disabled, onUntrack }: { trackedPattern: LfsTrackPattern; disabled: boolean; onUntrack: () => void }) {
  return (
    <div className="local-git-pattern">
      <div className="min-w-0">
        <div className="truncate font-mono text-[var(--color-text-primary)]">{trackedPattern.pattern}</div>
        <div className="truncate text-[10px] text-[var(--color-text-muted)]">{trackedPattern.source ?? "local attributes"}</div>
      </div>
      <Button variant="danger" size="sm" disabled={disabled} onClick={onUntrack}>Untrack</Button>
    </div>
  );
}


function TagCard({
  tag,
  disabled,
  onPush,
  onDeleteRemote,
  onDelete,
}: {
  tag: GitTag;
  disabled: boolean;
  onPush: () => void;
  onDeleteRemote: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="local-git-card local-git-tag-detail" aria-label={`Selected tag ${tag.name}`}>
      <div className="local-git-card-layout">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><TagIcon className="h-4 w-4 text-[var(--color-accent)]" /><h2 className="break-all font-semibold">{tag.name}</h2><span className="local-git-badge">{tag.annotated ? "Annotated" : "Lightweight"}</span></div>
          <p className="mt-2 truncate text-sm text-[var(--color-text-secondary)]">{tag.subject ?? "No tag subject"}</p>
          <p className="mt-1 font-mono text-xs text-[var(--color-text-muted)]">{tag.shortHash}{tag.tagger ? ` · ${tag.tagger}` : ""}{tag.timestamp ? ` · ${formatRelativeTime(tag.timestamp)}` : ""}</p>
        </div>
        <div className="local-git-actions">
          <Button variant="secondary" size="sm" disabled={disabled} onClick={onPush}><UploadCloud className="h-3.5 w-3.5" />Push tag…</Button>
          <Button variant="danger" size="sm" disabled={disabled} onClick={onDeleteRemote}>Delete remote…</Button>
          <Button variant="danger" size="sm" disabled={disabled} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />Delete local…</Button>
        </div>
      </div>
    </article>
  );
}
