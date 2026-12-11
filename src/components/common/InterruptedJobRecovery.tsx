import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, RotateCcw, XCircle } from "lucide-react";
import { useAppStore } from "../../stores/app-store";
import { isTerminalStatus, useJobStore } from "../../stores/job-store";
import { gitApi } from "../../lib/tauri-api";
import { gitKeys, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { Button } from "../ui";
export function InterruptedJobRecovery() {
  const activeRepoPath = useAppStore((state) => state.activeRepoPath);
  const openCommandLog = useJobStore((state) => state.setCommandLogOpen);
  const selectJob = useJobStore((state) => state.selectJob);
  const queryClient = useQueryClient();
  const jobsQuery = useQuery({
    ...gitQueries.gitJobs(),
    // Interrupted records are recovered at process startup. Only a pending
    // recovery needs reconciliation with the backend's dismissal/success hook.
    refetchInterval: (query) => query.state.data?.some((job) =>
      job.status === "interrupted" && (!activeRepoPath || job.repoPath === activeRepoPath),
    ) ? 5_000 : false,
  });
  const allJobs = jobsQuery.data ?? [];
  const interruptedJobs = allJobs.filter((job) =>
    job.status === "interrupted" && (!activeRepoPath || job.repoPath === activeRepoPath),
  );
  const job = interruptedJobs[0];
  const recoveryRepoPath = job?.repoPath ?? null;
  const recoveryInProgress = allJobs.some(
    (entry) =>
      entry.repoPath === recoveryRepoPath && entry.kind.startsWith("recovery.") && !isTerminalStatus(entry.status),
  );
  const [abortArmed, setAbortArmed] = useState(false);
  const recoveryQuery = useQuery({
    queryKey: ["git-recovery-state", recoveryRepoPath],
    queryFn: () => gitApi.getGitRecoveryState(recoveryRepoPath!),
    enabled: Boolean(recoveryRepoPath),
  });
  const operationQuery = useQuery(
    gitQueries.operationSummary(recoveryRepoPath, !activeRepoPath),
  );
  useEffect(() => {
    setAbortArmed(false);
  }, [job?.jobId, operationQuery.data?.id]);
  const recoverMutation = useMutation({
    mutationFn: (action: "continue" | "abort") => {
      const operationId = operationQuery.data?.id;
      if (!operationId)
        throw new Error(
          "The operation has finished or changed. Refresh repository state.",
        );
      return gitApi.recoverGitOperation(recoveryRepoPath!, action, operationId);
    },
    onSuccess: () => {
      setAbortArmed(false);
      void queryClient.invalidateQueries({
        queryKey: gitKeys.gitJobs(null),
      });
      void queryClient.invalidateQueries({
        queryKey: ["git-recovery-state", recoveryRepoPath],
      });
    },
  });
  const dismissMutation = useMutation({
    mutationFn: () => gitApi.dismissInterruptedGitJob(job!.jobId),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: gitKeys.gitJobs(null),
      });
    },
  });

  if (!job) return null;

  const recovery = recoveryQuery.data;
  const canRecover =
    Boolean(recovery?.operation) &&
    (recovery?.lockPaths.length ?? 0) === 0 &&
    !recoverMutation.isPending &&
    !recoveryInProgress;

  return (
    <aside
      data-testid="interrupted-job-recovery"
      data-job-id={job.jobId}
      aria-label="Interrupted Git operation"
      className="fixed bottom-[var(--space-4)] left-1/2 z-[85] max-h-[calc(100vh-2rem)] w-[min(680px,calc(100vw-2rem))] -translate-x-1/2 overflow-y-auto rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-[var(--space-4)] text-[var(--color-text-primary)] shadow-[var(--shadow-elevated)]"
      aria-live="assertive"
    >
      <div className="flex gap-[var(--space-3)]">
        <AlertTriangle
          className="mt-0.5 size-5 shrink-0 text-[var(--color-warning)]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-warning)]">Recovery needed</p>
          <h2 className="mt-1 text-sm font-semibold">Git operation interrupted</h2>
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
            {interruptedJobs.length === 1
              ? job.title
              : `${interruptedJobs.length} Git jobs`}{" "}
            did not finish before GitEye closed. Inspect the repository before
            continuing or aborting.
          </p>
          <p className="mt-[var(--space-2)] truncate font-mono text-[11px] text-[var(--color-text-muted)]" title={job.repoPath}>
            {job.repoPath}
          </p>
          {recoveryQuery.error || operationQuery.error || dismissMutation.error ? (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger)]">
              {formatAppError(recoveryQuery.error ?? operationQuery.error ?? dismissMutation.error)}
            </p>
          ) : null}
          {recovery?.lockPaths.length ? (
            <p className="mt-2 text-sm text-[var(--color-warning)]">
              Git index lock detected: {recovery.lockPaths.join(", ")}. Close
              the process that owns it before recovering.
            </p>
          ) : recovery?.operation ? (
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              Git reports a {recovery.operation} in progress.
            </p>
          ) : (
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              No resumable Git operation is currently present; inspect the
              captured command output.
            </p>
          )}
          {recoverMutation.error ? (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger)]">
              {formatAppError(recoverMutation.error)}
            </p>
          ) : null}
          {recoveryInProgress ? (
            <p role="status" className="mt-2 text-xs text-[var(--color-text-secondary)]">
              Recovery in progress…
            </p>
          ) : null}
          {abortArmed ? (
            <p role="status" className="mt-[var(--space-3)] rounded-[var(--radius-control)] border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] p-[var(--space-2)] text-xs text-[var(--color-danger)]">
              Abort the {recovery?.operation ?? "active operation"} in this repository? Git will undo the in-progress operation. Inspect the job output before confirming.
              <button type="button" className="ml-2 underline" onClick={() => setAbortArmed(false)}>Keep operation</button>
            </p>
          ) : null}
          <div className="mt-[var(--space-3)] flex flex-wrap gap-[var(--space-2)]">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                selectJob(job.jobId);
                openCommandLog(true, job.jobId);
              }}
            >
              Inspect job &amp; logs
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={
                !canRecover ||
                !operationQuery.data?.allowedActions.includes("continue")
              }
              onClick={() => recoverMutation.mutate("continue")}
              icon={<RotateCcw className="size-3.5" aria-hidden="true" />}
            >
              Continue
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={
                !canRecover ||
                !operationQuery.data?.allowedActions.includes("abort")
              }
              onClick={() => {
                if (!abortArmed) {
                  setAbortArmed(true);
                  return;
                }
                recoverMutation.mutate("abort");
              }}
              icon={<XCircle className="size-3.5" aria-hidden="true" />}
            >
              {abortArmed ? "Confirm abort" : "Abort operation"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={dismissMutation.isPending}
              onClick={() => dismissMutation.mutate()}
            >
              Dismiss after inspection
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
}
