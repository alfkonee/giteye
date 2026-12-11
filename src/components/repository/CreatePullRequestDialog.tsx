import { useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitBranch, GitPullRequest, Sparkles, X } from "lucide-react";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { gitApi } from "../../lib/tauri-api";
import { useBranchPullRequests } from "../../lib/branch-pull-requests";
import type { Branch } from "../../types/git";
import { Button } from "../ui";

export function CreatePullRequestDialog({
  branch,
  repoPath,
  onClose,
}: {
  branch: Branch | null;
  repoPath: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [base, setBase] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [draft, setDraft] = useState(false);
  const { query: pullRequestsQuery, openPullRequest, isCurrentSelection } =
    useBranchPullRequests(repoPath, branch);
  const pullRequests = pullRequestsQuery.data ?? [];
  const canCreate = pullRequestsQuery.isSuccess && !pullRequestsQuery.isFetching
    && pullRequests.length === 0 && isCurrentSelection;
  const { data: aiConfig } = useQuery({ ...gitQueries.aiConfig(), enabled: canCreate });

  const suggestMutation = useMutation({
    mutationFn: async () => {
      if (!branch || !repoPath) throw new Error("No branch selected.");
      return gitApi.suggestPullRequest(
        repoPath,
        branch.shortName,
        base.trim() || null,
      );
    },
    onSuccess: (draftText) => {
      setTitle(draftText.title);
      setBody(draftText.body);
    },
  });

  const createMutation = useMutation(gitMutations.createPullRequest(queryClient, repoPath));

  if (!branch || branch.isRemote || !isCurrentSelection) return null;

  const busy = suggestMutation.isPending || createMutation.isPending;
  const error = createMutation.error ?? suggestMutation.error;
  const aiProviderLabel =
    aiConfig?.providers.find((provider) => provider.id === aiConfig.provider)?.label ?? "OpenAI";

  const handleCreate = () => {
    if (!title.trim() || !repoPath || !canCreate) return;
    createMutation.mutate(
      {
        head: branch.shortName,
        base: base.trim() || null,
        title: title.trim(),
        body: body.trim() ? body : null,
        draft,
      },
      { onSuccess: onClose },
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/60 px-4 backdrop-blur-[2px]"
      role="presentation"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-pr-title"
        className="flex max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-xl flex-col overflow-hidden rounded-md border border-[var(--color-border)] bg-[var(--color-bg-secondary)] shadow-[var(--shadow-elevated)]"
      >
        <header className="flex shrink-0 items-start gap-[var(--space-3)] border-b border-[var(--color-border-muted)] px-[var(--space-4)] py-[var(--space-3)]">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--color-border-muted)] text-[var(--color-text-secondary)]">
            <GitPullRequest className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="create-pr-title" className="text-sm font-semibold text-[var(--color-text-primary)]">
              {pullRequests.length > 0 ? "Open pull request" : "Create pull request"}
            </h2>
            <p className="mt-1 truncate font-mono text-xs text-[var(--color-text-secondary)]">{branch.shortName}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            icon={<X className="h-3.5 w-3.5" />}
            iconOnly
            type="button"
            onClick={onClose}
            aria-label="Close create pull request dialog"
          />
        </header>

        <div className="min-h-0 space-y-[var(--space-form-row)] overflow-y-auto px-[var(--space-4)] py-[var(--space-3)]">
          {pullRequestsQuery.isFetching ? (
            <p role="status" className="text-xs text-[var(--color-text-muted)]">
              Checking for an existing open pull request…
            </p>
          ) : pullRequestsQuery.isError ? (
            <div role="alert" className="space-y-2 text-xs text-[var(--color-danger)]">
              <p>Unable to check for existing pull requests: {formatAppError(pullRequestsQuery.error)}</p>
              <Button variant="secondary" size="sm" onClick={() => void pullRequestsQuery.refetch()}>
                Retry lookup
              </Button>
            </div>
          ) : pullRequests.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-[var(--color-text-secondary)]">
                {pullRequests.length === 1
                  ? "This branch already has an open pull request."
                  : "This branch has multiple open pull requests. Choose one to review."}
              </p>
              {pullRequests.map((pullRequest) => (
                <button
                  key={`${pullRequest.baseRepository}#${pullRequest.number}`}
                  type="button"
                  onClick={async () => { if (await openPullRequest(pullRequest)) onClose(); }}
                  className="block w-full rounded-md border border-[var(--color-border-muted)] px-[var(--space-3)] py-[var(--space-2)] text-left text-xs hover:bg-[var(--color-bg-hover)]"
                >
                  <span className="font-medium text-[var(--color-text-primary)]">
                    {pullRequest.reviewInApp ? "Open" : "Open on GitHub"} #{pullRequest.number} — {pullRequest.title}
                  </span>
                  <span className="mt-1 block text-[var(--color-text-muted)]">
                    {pullRequest.baseRepository} · {pullRequest.headRefName} → {pullRequest.baseRefName}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p role="status" className="text-xs text-[var(--color-text-muted)]">
              No open pull request found for this branch.
            </p>
          )}
          {canCreate ? (
            <>
          <div className="grid grid-cols-1 gap-[var(--space-3)] sm:grid-cols-2">
            <div className="min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-text-muted)]">
                Head branch
              </span>
              <div className="mt-1 flex items-center gap-1.5 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-2.5 py-1.5 font-mono text-xs text-[var(--color-text-primary)]">
                <GitBranch className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent)]" />
                <span className="truncate">{branch.shortName}</span>
              </div>
            </div>
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-text-muted)]">
                Base branch
              </span>
              <input
                value={base}
                onChange={(event) => setBase(event.target.value)}
                placeholder="Default branch"
                className="giteye-input mt-1 h-[var(--size-control)] w-full font-mono"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-text-muted)]">
              Title
            </span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Summarize the change"
              className="giteye-input mt-1 h-[var(--size-control)] w-full"
            />
          </label>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="create-pr-description" className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-text-muted)]">
                Description
              </label>
              <Button
                variant="ghost"
                size="sm"
                icon={<Sparkles className="h-3 w-3" />}
                type="button"
                onClick={() => suggestMutation.mutate()}
                disabled={busy}
                title={`Generate a title and description using ${aiProviderLabel}${aiConfig?.apiKeyConfigured ? "" : " (API key missing)"}`}
              >
                {suggestMutation.isPending ? "Thinking…" : "Generate with AI"}
              </Button>
            </div>
            <textarea
              id="create-pr-description"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={6}
              placeholder="What changed and why"
              className="giteye-input mt-1 w-full resize-y font-mono text-xs leading-5"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-[var(--space-2)] rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-primary)] px-[var(--space-3)] py-[var(--space-2)] text-xs">
            <input
              type="checkbox"
              checked={draft}
              disabled={busy}
              onChange={(event) => setDraft(event.target.checked)}
              className="mt-0.5 accent-[var(--color-accent)]"
            />
            <div>
              <p className="font-medium text-[var(--color-text-primary)]">Create as draft</p>
              <p className="mt-0.5 text-[var(--color-text-muted)]">Mark this pull request as not ready for review.</p>
            </div>
          </label>
            </>
          ) : null}

          {error ? (
            <p role="alert" className="rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3 py-2 text-xs text-[var(--color-danger)]">
              {formatAppError(error)}
            </p>
          ) : null}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-[var(--space-2)] border-t border-[var(--color-border-muted)] px-[var(--space-4)] py-[var(--space-3)]">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {canCreate ? (
          <Button
            variant="primary"
            icon={<GitPullRequest className="h-3.5 w-3.5" />}
            onClick={handleCreate}
            disabled={busy || !title.trim() || !canCreate}
          >
            {createMutation.isPending ? "Creating…" : "Create pull request"}
          </Button>
          ) : null}
        </footer>
      </section>
    </div>,
    document.body,
  );
}
