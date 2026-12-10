import { useQuery } from "@tanstack/react-query";
import {
  GitPullRequest,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { useAppStore } from "../../stores/app-store";
import { EmptyState } from "../common/EmptyState";
import { ErrorCallout } from "../common/ErrorCallout";
import { LoadingSpinner } from "../common/LoadingSpinner";
import { Button } from "../ui";

export function CollaborationConnect({ embedded = false }: { embedded?: boolean }) {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const providerQuery = useQuery(
    gitQueries.githubOverview(activeRepoPath, Boolean(activeRepoPath)),
  );
  const overview = providerQuery.data;
  const providerLabel =
    overview?.owner && overview.repo
      ? `${overview.owner}/${overview.repo}`
      : "this repository";
  const canOpenProviderViews = Boolean(
    overview?.providerAvailable && overview.isGithubRepository,
  );
  const openPullRequestCount =
    overview?.pullRequests.filter((pr) => pr.state.toLowerCase() === "open")
      .length ?? 0;

  if (!activeRepoPath) {
    return (
      <EmptyState
        icon={<PlugZap className="h-8 w-8" />}
        title="Open a repository"
        description="Provider collaboration is scoped to the active local repository."
      />
    );
  }

  return (
    <section aria-label="Provider connection" className={embedded ? undefined : "h-full overflow-auto bg-[var(--color-bg-primary)] p-[var(--space-page)]"}>
      <div className={embedded ? undefined : "mx-auto max-w-3xl overflow-hidden rounded-md border border-[var(--color-border)] bg-[var(--color-bg-secondary)]"}>
        {!embedded ? <header className="flex items-start gap-[var(--space-3)] border-b border-[var(--color-border-muted)] p-[var(--space-4)]">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--color-border-muted)] text-[var(--color-text-secondary)]">
            <PlugZap className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-text-muted)]">
              Collaboration
            </p>
            <h1 className="mt-1 text-base font-semibold tracking-tight text-[var(--color-text-primary)]">
              Connect provider context
            </h1>
            <p className="mt-2 text-xs leading-5 text-[var(--color-text-secondary)]">
              GitEye keeps local Git tools primary. Provider views load only
              after this explicit entry is opened, so background PR/review
              requests do not run while you are working in core repository
              views.
            </p>
          </div>
        </header> : null}

        <div className={embedded ? undefined : "p-[var(--space-4)]"}>
          {providerQuery.isLoading ? (
            <div className="flex items-center gap-3 text-sm text-[var(--color-text-secondary)]">
              <LoadingSpinner size="sm" />
              Checking provider capability for the active repository…
            </div>
          ) : providerQuery.error ? (
            <ErrorCallout
              message={`Provider metadata unavailable: ${formatAppError(providerQuery.error)}`}
            />
          ) : canOpenProviderViews ? (
            <div className="space-y-[var(--space-4)]">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-success)]" />
                <div>
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                    GitHub collaboration is available for {providerLabel}.
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[var(--color-text-secondary)]">
                    {overview?.account
                      ? `Connected as ${overview.account.login}.`
                      : "No account login was returned; public repository data may still be available."}{" "}
                    {openPullRequestCount} open pull requests,{" "}
                    {overview?.checkRuns.length ?? 0} checks, and{" "}
                    {overview?.reviews.length ?? 0} reviews are cached for this
                    repository.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-[var(--space-2)]">
                <Button
                  variant="primary"
                  type="button"
                  onClick={() => setActiveView("review-studio")}
                >
                  <GitPullRequest className="h-4 w-4" />
                  Open Review Studio
                </Button>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => setActiveView("ci-status")}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Open CI Status
                </Button>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => void providerQuery.refetch()}
                >
                  <RefreshCw className="h-4 w-4" />
                  Refresh Capability
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-[var(--space-3)] text-xs text-[var(--color-text-secondary)]">
              <p className="font-semibold text-[var(--color-text-primary)]">
                Provider collaboration is not active for this repository.
              </p>
              <p className="leading-6">
                {overview?.isGithubRepository === false
                  ? "No GitHub remote was detected for the active repository. Add a GitHub remote to enable collaboration features."
                  : overview?.providerAvailable === false
                    ? "The GitHub provider (gh CLI) is not available in the current backend session. Install the GitHub CLI and authenticate to enable pull request reviews, CI status, and stacked PRs."
                    : "Open this panel again after adding a supported provider remote or account."}
              </p>
              <div className="space-y-2 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-primary)] p-[var(--space-3)]">
                <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                  How to connect GitHub
                </p>
                <div className="flex items-start gap-3">
                  <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-text-muted)]" />
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      GitEye uses the{" "}
                      <code className="rounded bg-[var(--color-bg-surface)] px-1 py-0.5 font-mono text-[10px]">
                        gh
                      </code>{" "}
                      CLI for GitHub integration. Authenticate in your terminal:
                    </p>
                    <code className="mt-1.5 block rounded bg-[var(--color-bg-surface)] px-3 py-2 font-mono text-xs text-[var(--color-text-primary)]">
                      gh auth login
                    </code>
                    <p className="mt-2 text-[11px] text-[var(--color-text-muted)]">
                      After authentication, return here and click "Check Again"
                      to load pull requests, CI checks, and review data.
                    </p>
                  </div>
                </div>
              </div>
              <Button
                variant="secondary"
                type="button"
                onClick={() => void providerQuery.refetch()}
              >
                <RefreshCw className="h-4 w-4" />
                Check Again
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
