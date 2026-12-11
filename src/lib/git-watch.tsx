import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAppStore } from "../stores/app-store";
import { isTerminalStatus, useJobStore } from "../stores/job-store";
import { useNoticeStore, type NoticeStatus } from "../stores/notice-store";
import type {
  GitJobEvent,
  GitJobStatus,
  RepositorySnapshot,
} from "../types/git";
import { gitKeys, gitQueries, invalidateGitStateByReason } from "./git-data";
import { GIT_JOB_EVENT_NAME, gitApi } from "./tauri-api";

interface GitStateChangedPayload {
  repoPath: string;
  reasons: string[];
}

// Keep a single registration per path, even across unmount/remount. In
// particular, an old stop must not overtake a new start for the same tab.
export class RepositoryWatchRegistration {
  private desired = new Set<string>();
  private active = new Set<string>();
  private busy = new Set<string>();

  constructor(private api: Pick<typeof gitApi, "startRepositoryWatch" | "stopRepositoryWatch">) {}

  setPaths(paths: readonly string[]) {
    const previous = this.desired;
    this.desired = new Set(paths);
    for (const path of previous) {
      if (!this.desired.has(path)) void this.reconcile(path);
    }
    for (const path of this.desired) {
      if (!previous.has(path)) void this.reconcile(path);
    }
  }

  private async reconcile(path: string) {
    if (this.busy.has(path)) return;
    this.busy.add(path);
    try {
      while (this.desired.has(path) !== this.active.has(path)) {
        if (this.desired.has(path)) {
          await this.api.startRepositoryWatch(path);
          this.active.add(path);
        } else {
          await this.api.stopRepositoryWatch(path);
          this.active.delete(path);
        }
      }
    } catch (error) {
      console.warn(`Could not update repository watch for ${path}`, error);
    } finally {
      this.busy.delete(path);
    }
  }
}

const watchRegistration = new RepositoryWatchRegistration(gitApi);

export function GitStateWatcher() {
  // Tab switches do not change which repositories need external updates.
  const queryClient = useQueryClient();

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let unsubscribe: (() => void) | undefined;

    void listen<GitStateChangedPayload[]>("git-state-changed", (event) => {
      if (disposed) return;
      void invalidateRepositoryChanges(queryClient, event.payload);
    }).then((cleanup) => {
      if (disposed) {
        cleanup();
      } else {
        unlisten = cleanup;
        unsubscribe = useAppStore.subscribe((state, previous) => {
          if (state.openRepoPaths !== previous.openRepoPaths) {
            watchRegistration.setPaths(state.openRepoPaths);
          }
        });
        watchRegistration.setPaths(useAppStore.getState().openRepoPaths);
      }
    });

    return () => {
      disposed = true;
      unlisten?.();
      unsubscribe?.();
      watchRegistration.setPaths([]);
    };
  }, [queryClient]);

  return null;
}

export function GitJobEventListener() {
  const ingestEvent = useJobStore((state) => state.ingestEvent);
  const hydrateJobs = useJobStore((state) => state.hydrateJobs);
  const startNotice = useNoticeStore((state) => state.startNotice);
  const updateNotice = useNoticeStore((state) => state.updateNotice);
  const finishNotice = useNoticeStore((state) => state.finishNotice);
  const queryClient = useQueryClient();

  useEffect(() => {
    void queryClient
      .fetchQuery(gitQueries.gitJobs())
      .then(hydrateJobs)
      .catch(() => undefined);

    const jobNoticeIds = new Map<string, string>();
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void listen<GitJobEvent>(GIT_JOB_EVENT_NAME, (event) => {
      if (disposed) return;
      const payload = event.payload;
      ingestEvent(payload);
      updateJobNotice(
        payload,
        jobNoticeIds,
        startNotice,
        updateNotice,
        finishNotice,
      );
      refreshRepositoryListsForCompletedClone(queryClient, payload);
      refreshLfsDataForCompletedJob(queryClient, payload);
    }).then((cleanup) => {
      if (disposed) {
        cleanup();
      } else {
        unlisten = cleanup;
      }
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [
    finishNotice,
    hydrateJobs,
    ingestEvent,
    queryClient,
    startNotice,
    updateNotice,
  ]);

  return null;
}

export function invalidateRepositoryChanges(
  queryClient: QueryClient,
  changes: readonly GitStateChangedPayload[],
) {
  const byRepo = new Map<string, Set<string>>();
  function reasonsFor(repoPath: string) {
    let reasons = byRepo.get(repoPath);
    if (!reasons) {
      reasons = new Set<string>();
      byRepo.set(repoPath, reasons);
    }
    return reasons;
  }
  for (const change of changes) {
    const reasons = reasonsFor(change.repoPath);
    for (const reason of change.reasons) reasons.add(reason);
    const snapshot = queryClient.getQueryData<RepositorySnapshot>(
      gitKeys.repositorySnapshot(change.repoPath),
    );
    const parent = snapshot?.repositoryInfo.submoduleParent;
    if (parent?.relationshipKind === "submodule") {
      reasonsFor(parent.path).add("worktree");
    }
  }
  return Promise.all(Array.from(byRepo, ([path, reasons]) =>
    invalidateGitStateByReason(queryClient, path, [...reasons]),
  ));
}

function refreshRepositoryListsForCompletedClone(
  queryClient: QueryClient,
  event: GitJobEvent,
) {
  if (event.kind !== "clone" || event.status !== "succeeded") return;

  void Promise.all([
    queryClient.invalidateQueries({ queryKey: gitKeys.recentRepositories() }),
    queryClient.invalidateQueries({ queryKey: gitKeys.favoriteRepositories() }),
  ]);
}

function refreshLfsDataForCompletedJob(
  queryClient: QueryClient,
  event: GitJobEvent,
) {
  if (!event.kind.startsWith("lfs.") || !isTerminalStatus(event.status)) return;
  void Promise.all([
    queryClient.invalidateQueries({
      queryKey: gitKeys.lfsStatus(event.repoPath),
    }),
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey;
        return (
          key[0] === "git" &&
          key[1] === "repository" &&
          key[2] === event.repoPath &&
          key[3] === "lfs-locks"
        );
      },
    }),
  ]);
}

function updateJobNotice(
  event: GitJobEvent,
  jobNoticeIds: Map<string, string>,
  startNotice: ReturnType<typeof useNoticeStore.getState>["startNotice"],
  updateNotice: ReturnType<typeof useNoticeStore.getState>["updateNotice"],
  finishNotice: ReturnType<typeof useNoticeStore.getState>["finishNotice"],
) {
  let noticeId = jobNoticeIds.get(event.jobId);
  if (!noticeId) {
    noticeId = startNotice({
      title: event.title,
      detail: jobNoticeDetail(event),
      status: "pending",
      category: "git",
      repoPath: event.repoPath,
      action: {
        label: "Open command log",
        target: "command-log",
        jobId: event.jobId,
      },
    });
    jobNoticeIds.set(event.jobId, noticeId);
  }

  if (isTerminalStatus(event.status)) {
    finishNotice(
      noticeId,
      noticeStatusForJob(event.status),
      jobNoticeDetail(event),
      event.error
        ? "Open the command log for stdout, stderr, command arguments, and the final error."
        : null,
    );
    jobNoticeIds.delete(event.jobId);
    return;
  }

  updateNotice(noticeId, {
    title: event.title,
    detail: jobNoticeDetail(event),
    status: "pending",
    repoPath: event.repoPath,
    action: {
      label: "Open command log",
      target: "command-log",
      jobId: event.jobId,
    },
  });
}

function jobNoticeDetail(event: GitJobEvent) {
  if (event.status === "queued") {
    return "Queued; waiting for the repository job runner.";
  }

  if (event.status === "running") {
    return event.stream
      ? `Streaming ${event.stream.channel}: ${event.stream.line}`
      : "Running; output is streaming to the command log.";
  }

  if (event.status === "attentionRequired") {
    return "Paused for conflicts. Open the workspace resolver to review and continue.";
  }
  if (event.status === "interrupted")
    return "Interrupted; inspect repository state before resuming.";

  if (event.status === "succeeded") {
    return event.exitCode === null || event.exitCode === undefined
      ? "Finished successfully."
      : `Finished successfully with exit code ${event.exitCode}.`;
  }

  if (event.status === "failed") {
    return event.error ?? "Failed; open the command log for details.";
  }

  return "Canceled; open the command log for details.";
}

function noticeStatusForJob(
  status: GitJobStatus,
): Extract<NoticeStatus, "success" | "error" | "info"> {
  if (status === "succeeded") return "success";
  if (status === "failed") return "error";
  return "info";
}
