import { useLayoutEffect, useRef } from "react";
import {
  runCommitOperation,
  finishCommitInspection,
  getCommitDraft,
  setCommitOperation,
  updateCommitDraft,
  useCommitDraftStore,
} from "./commit-drafts";
import { useAppStore, type AppStore } from "../../stores/app-store";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { gitApi } from "../../lib/tauri-api";
import { Sparkles, GitCommitHorizontal } from "lucide-react";
import { Button, Textarea } from "../ui";
import { appDialog } from "../common/AppDialogProvider";
import { cn } from "../../lib/cn";
import { formatAppError } from "../../lib/app-error";

export function CommitBox() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  return activeRepoPath ? <RepositoryCommitBox key={activeRepoPath} repoPath={activeRepoPath} /> : null;
}

function RepositoryCommitBox({ repoPath: activeRepoPath }: { repoPath: string }) {
  const messageContainerRef = useRef<HTMLDivElement>(null);
  const composerRequested = useAppStore((state) => state.commitComposerRequested);
  useLayoutEffect(() => {
    if (!composerRequested) return;
    messageContainerRef.current?.querySelector("textarea")?.focus();
    useAppStore.setState({ commitComposerRequested: false });
  }, [composerRequested]);
  const draft = useCommitDraftStore((state) => state.drafts[activeRepoPath]) ?? getCommitDraft(activeRepoPath);
  const operation = useCommitDraftStore((state) => state.operations[activeRepoPath]);
  const { message, signOff, noVerify, allowEmpty } = draft;
  const setMessage = (value: string) => updateCommitDraft(activeRepoPath, { message: value });
  const queryClient = useQueryClient();
  const commitOptions = gitMutations.commit(queryClient, activeRepoPath);
  const amendOptions = gitMutations.amendCommit(queryClient, activeRepoPath);
  // Only reconcile the submitted inspector after the repository snapshot refreshes.
  type SubmittedInspection = Pick<AppStore, "selected" | "route">;
  const commitMutation = useMutation({
    ...commitOptions,
    mutationFn: async (
      { submittedDraft, submittedInspection: _submittedInspection, ...request }: Parameters<NonNullable<typeof commitOptions.mutationFn>>[0] & { submittedDraft: typeof draft; submittedInspection: SubmittedInspection },
      context,
    ) => runCommitOperation(activeRepoPath, submittedDraft, () => commitOptions.mutationFn!(request, context)),
    onSuccess: async (data, variables, context, mutationContext) => {
      await commitOptions.onSuccess?.(data, variables, context, mutationContext);
      finishCommitInspection(activeRepoPath, variables.submittedInspection, queryClient.getQueryData(gitQueries.repositorySnapshot(activeRepoPath).queryKey)?.files);
    },
  });
  const amendMutation = useMutation({
    ...amendOptions,
    mutationFn: async (
      { submittedDraft, submittedInspection: _submittedInspection, ...request }: Parameters<NonNullable<typeof amendOptions.mutationFn>>[0] & { submittedDraft: typeof draft; submittedInspection: SubmittedInspection },
      context,
    ) => runCommitOperation(activeRepoPath, submittedDraft, () => amendOptions.mutationFn!(request, context)),
    onSuccess: async (data, variables, context, mutationContext) => {
      await amendOptions.onSuccess?.(data, variables, context, mutationContext);
      finishCommitInspection(activeRepoPath, variables.submittedInspection, queryClient.getQueryData(gitQueries.repositorySnapshot(activeRepoPath).queryKey)?.files);
    },
  });
  const { data: repoInfo } = useQuery(gitQueries.repositoryInfo(activeRepoPath));
  const { data: snapshot } = useQuery(gitQueries.repositorySnapshot(activeRepoPath));
  const { data: aiConfig } = useQuery(gitQueries.aiConfig());

  const aiSuggestionMutation = useMutation({
    mutationFn: async () => {
      const submitted = getCommitDraft(activeRepoPath);
      const stagedFiles = snapshot?.files.filter((f) => f.staged) ?? [];
      const diffs = await Promise.all(stagedFiles.map(async (file) => {
        const diff = await gitApi.getFileDiff(activeRepoPath, file.path, true);
        return {
          filePath: file.path,
          status: file.status,
          diffText: diff.diffText || `${file.status} ${file.path}${file.oldPath ? ` (from ${file.oldPath})` : ""}`,
        };
      }));
      const suggestion = await gitApi.suggestCommitMessage(diffs);
      if (getCommitDraft(activeRepoPath) === submitted) {
        updateCommitDraft(activeRepoPath, { message: suggestion });
      }
      return suggestion;
    },
  });

  const branchName = repoInfo?.currentBranch ?? "current branch";
  const subjectLength = message.split("\n", 1)[0]?.length ?? 0;
  const stagedCount = snapshot?.summary.stagedCount ?? 0;
  const isBusy = Boolean(operation) || commitMutation.isPending || amendMutation.isPending;
  const commitBlocked = !message.trim() || (!allowEmpty && stagedCount === 0);
  const aiProviderLabel = aiConfig?.providers.find((provider) => provider.id === aiConfig.provider)?.label ?? "OpenAI";
  const aiStatus = `AI: ${aiProviderLabel} · ${aiConfig?.model ?? "gpt-4o-mini"}${aiConfig?.apiKeyConfigured === false ? " · key missing" : ""}`;
  const aiSuggestionError = aiSuggestionMutation.error ? formatAppError(aiSuggestionMutation.error) : null;

  const handleCommit = () => {
    const commitMessage = message.trim();
    if (
      !commitMessage || (!allowEmpty && stagedCount === 0) || isBusy ||
      useCommitDraftStore.getState().operations[activeRepoPath]
    ) return;
    setCommitOperation(activeRepoPath, "commit");
    commitMutation.mutate({ message: commitMessage, signOff, noVerify, allowEmpty, submittedDraft: draft, submittedInspection: useAppStore.getState() });
  };

  const handleAmend = async () => {
    if (!repoInfo?.headCommit || isBusy) return;
    const messageDetail = message.trim()
      ? "the replacement message shown below"
      : "the existing HEAD message";
    if (
      !(await appDialog.confirm(
        `Amend HEAD on ${branchName}?\n\nThis rewrites the current branch tip and replaces the HEAD commit. It will include ${stagedCount} currently staged file${stagedCount === 1 ? "" : "s"} and ${messageDetail}.`,
        "Amend HEAD?",
        "danger",
      ))
    ) {
      return;
    }
    if (
      useAppStore.getState().activeRepoPath !== activeRepoPath ||
      useCommitDraftStore.getState().operations[activeRepoPath] ||
      getCommitDraft(activeRepoPath) !== draft
    ) return;
    setCommitOperation(activeRepoPath, "amend");
    amendMutation.mutate({ message: message.trim() || null, signOff, noVerify, allowEmpty, submittedDraft: draft, submittedInspection: useAppStore.getState() });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleCommit();
    }
  };

  const statusMessage = operation === "commit" || commitMutation.isPending
    ? "Committing…"
    : operation === "amend" || amendMutation.isPending
      ? "Amending HEAD…"
      : aiSuggestionError
        ? `AI error: ${aiSuggestionError}`
        : commitMutation.isError
          ? `Error: ${formatAppError(commitMutation.error)}`
          : amendMutation.isError
            ? `Error: ${formatAppError(amendMutation.error)}`
            : commitMutation.isSuccess
              ? "Committed."
              : amendMutation.isSuccess
                ? "HEAD amended."
                : stagedCount === 0 && !allowEmpty
                  ? "Stage files first, or enable Allow empty for marker commits."
                  : "Write a concise summary; add details on following lines.";
  const hasError = commitMutation.isError || amendMutation.isError || Boolean(aiSuggestionError);

  return (
    <section className="flex shrink-0 flex-col border-t border-[var(--color-border)] bg-[var(--color-bg-primary)]">
      <header className="flex shrink-0 items-center gap-2 border-b border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-2.5 py-1">
        <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--color-accent)]" />
        <span className="text-[12px] font-semibold text-[var(--color-text-primary)]">Commit staged changes</span>
        <span className="min-w-0 truncate text-[11px] text-[var(--color-text-muted)]">
          → <span className="text-[var(--color-text-secondary)]">{branchName}</span>
        </span>
        <span className="giteye-chip shrink-0 tabular-nums" data-tone={subjectLength > 72 ? "warning" : undefined}>
          {subjectLength}/72
        </span>
      </header>

      <div ref={messageContainerRef} className="p-1.5">
        <Textarea
          aria-label="Commit message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={`Summary (required) — Ctrl+Enter commits to ${branchName}`}
          rows={4}
          className="max-h-[45vh] min-h-[56px] w-full resize-y text-[12.5px] leading-5"
        />
      </div>

      <div className="shrink-0 border-t border-[var(--color-border-muted)] px-2 py-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--color-text-muted)]">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={signOff}
              onChange={(event) => updateCommitDraft(activeRepoPath, { signOff: event.target.checked })}
              className="h-3 w-3 accent-[var(--color-accent)]"
            />
            <span>Sign-off <span className="text-[var(--color-text-subtle)]">(-s)</span></span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={noVerify}
              onChange={(event) => updateCommitDraft(activeRepoPath, { noVerify: event.target.checked })}
              className="h-3 w-3 accent-[var(--color-accent)]"
            />
            <span>Skip hooks <span className="text-[var(--color-text-subtle)]">(--no-verify)</span></span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={allowEmpty}
              onChange={(event) => updateCommitDraft(activeRepoPath, { allowEmpty: event.target.checked })}
              className="h-3 w-3 accent-[var(--color-accent)]"
            />
            <span>Allow empty <span className="text-[var(--color-text-subtle)]">(--allow-empty)</span></span>
          </label>
          <span className="ml-auto truncate text-[10.5px]" title={aiStatus}>
            {aiStatus}
          </span>
        </div>

        <p
          className={cn(
            "mt-1 truncate text-[11px]",
            hasError ? "text-[var(--color-danger)]" : "text-[var(--color-text-muted)]",
          )}
          title={statusMessage}
        >
          {statusMessage}
        </p>

        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            icon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={() => aiSuggestionMutation.mutate()}
            disabled={stagedCount === 0 || aiSuggestionMutation.isPending || isBusy}
            title={stagedCount === 0 ? "Stage files first to generate a suggestion" : `Generate a commit message using ${aiProviderLabel}${aiConfig?.apiKeyConfigured ? "" : " (API key missing)"}`}
          >
            {aiSuggestionMutation.isPending ? "Thinking…" : "Suggest"}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={handleAmend}
            disabled={!repoInfo?.headCommit || isBusy}
            title={`Amend HEAD with ${stagedCount} staged file${stagedCount === 1 ? "" : "s"}. Leave the message blank to reuse the current HEAD message.`}
          >
            Amend HEAD
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<GitCommitHorizontal className="h-3.5 w-3.5" />}
            onClick={handleCommit}
            disabled={commitBlocked || isBusy}
          >
            Commit staged
          </Button>
        </div>
      </div>
    </section>
  );
}
