import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { MutationObserver, QueryClient, QueryObserver } from "@tanstack/react-query";
import { AppCommandError } from "../src/lib/app-error";
import { gitMutations, gitQueries, invalidateGitStateByReason } from "../src/lib/git-data";
import { gitApi } from "../src/lib/tauri-api";
import { useNoticeStore } from "../src/stores/notice-store";
import type { RepositorySnapshot } from "../src/types/git";

function resetNotices() {
  useNoticeStore.setState(useNoticeStore.getInitialState(), true);
}

beforeEach(resetNotices);
afterEach(resetNotices);

function snapshot(path: string, name: string): RepositorySnapshot {
  return {
    repositoryInfo: {
      path,
      name,
      currentBranch: "main",
      isClean: true,
      headCommit: null,
      ahead: 0,
      behind: 0,
      submoduleParent: null,
    },
    files: [],
    summary: { stagedCount: 0, unstagedCount: 0, untrackedCount: 0, ignoredCount: 0, totalCount: 0 },
  };
}

test("out-of-order repository opens retain failures without replacing the latest inline status", async () => {
  const client = new QueryClient();
  const olderFailure = Promise.withResolvers<RepositorySnapshot>();
  const olderSuccess = Promise.withResolvers<RepositorySnapshot>();
  const latest = Promise.withResolvers<RepositorySnapshot>();
  const latestStarted = Promise.withResolvers<void>();
  const attempts: Record<string, Promise<RepositorySnapshot>> = {
    "/missing": olderFailure.promise,
    "/older": olderSuccess.promise,
    "/latest": latest.promise,
  };
  const open = spyOn(gitApi, "openRepository").mockImplementation((path) => {
    if (path === "/latest") latestStarted.resolve(undefined);
    return attempts[path];
  });
  const recoveryHint = "Choose the new folder where you moved this repository.";
  const failure = new AppCommandError("Repository folder does not exist.", { recoveryHint });
  let activePath: string | null = null;
  const options = gitMutations.openRepository(client, (path) => {
    activePath = path;
  });
  const openPath = (path: string) => new MutationObserver(client, options).mutate(path);

  try {
    const failingOpen = openPath("/missing").catch((error: unknown) => error);
    const olderOpen = openPath("/older");
    const latestOpen = openPath("/latest");
    await latestStarted.promise;

    olderSuccess.resolve(snapshot("/older", "older"));
    await olderOpen;
    expect(useNoticeStore.getState().repositoryOpenStatus).toMatchObject({ status: "pending", repoPath: "/latest" });
    expect(useNoticeStore.getState().notices).toEqual([]);
    expect(activePath).toBeNull();

    latest.resolve(snapshot("/latest", "latest"));
    await latestOpen;
    expect(activePath).toBe("/latest");
    expect(useNoticeStore.getState().repositoryOpenStatus).toMatchObject({ status: "success", repoPath: "/latest" });
    expect(useNoticeStore.getState().notices).toEqual([]);

    olderFailure.reject(failure);
    expect(await failingOpen).toBe(failure);
    expect(useNoticeStore.getState().notices).toMatchObject([
      { status: "error", repoPath: "/missing", recoveryHint },
    ]);
    expect(useNoticeStore.getState().notices[0]?.detail).toContain(failure.message);
    const status = useNoticeStore.getState().repositoryOpenStatus;
    expect(status).toMatchObject({ status: "success", repoPath: "/latest" });
    if (status?.expiresAt == null) throw new Error("The inline success needs an expiration.");
    useNoticeStore.getState().pruneExpired(status.expiresAt - 1);
    expect(useNoticeStore.getState().repositoryOpenStatus).toBe(status);
    useNoticeStore.getState().pruneExpired(status.expiresAt);
    expect(useNoticeStore.getState().repositoryOpenStatus).toBeNull();
    expect(useNoticeStore.getState().operationTranscript).toMatchObject([
      { status: "error", repoPath: "/missing", recoveryHint },
      { status: "success", repoPath: "/latest" },
      { status: "success", repoPath: "/older" },
    ]);
  } finally {
    open.mockRestore();
    client.clear();
  }
});

test("leaving the hub defers recent-list scans but the next visit sees the opened repository", async () => {
  const client = new QueryClient();
  let currentRecents: string[] = [];
  let scans = 0;
  const options = {
    queryKey: gitQueries.recentRepositories().queryKey,
    staleTime: Infinity,
    queryFn: async () => { scans++; return currentRecents; },
  };
  await client.fetchQuery(options);
  const stop = new QueryObserver(client, options).subscribe(() => {});
  const open = spyOn(gitApi, "openRepository").mockImplementation(async (path) => {
    currentRecents = [path];
    return snapshot(path, "new");
  });
  try {
    await new MutationObserver(client, gitMutations.openRepository(client, () => {})).mutate("/new");
    expect(scans).toBe(1);
    expect(await client.fetchQuery(options)).toEqual(["/new"]);
    expect(scans).toBe(2);
  } finally {
    open.mockRestore();
    stop();
    client.clear();
  }
});

test("inactive repository info retains the last snapshot and refreshes on activation after a change", async () => {
  const client = new QueryClient();
  const old = snapshot("/tab", "tab");
  const changed = { ...old, repositoryInfo: { ...old.repositoryInfo, currentBranch: "topic" } };
  const get = spyOn(gitApi, "getRepositorySnapshot").mockResolvedValue(changed);
  const options = (active: boolean) => ({ ...gitQueries.repositoryInfo("/tab", active), staleTime: Infinity });
  client.setQueryData(options(false).queryKey, old);
  const observer = new QueryObserver(client, options(false));
  const updated = Promise.withResolvers<void>();
  const stop = observer.subscribe(({ data }) => {
    if (data?.currentBranch === "topic") updated.resolve();
  });
  try {
    await invalidateGitStateByReason(client, "/tab", "refs");
    expect(get).not.toHaveBeenCalled();
    expect(observer.getCurrentResult().data?.currentBranch).toBe("main");
    observer.setOptions(options(true));
    await updated.promise;
    expect(get).toHaveBeenCalledTimes(1);
  } finally {
    get.mockRestore();
    stop();
    client.clear();
  }
});
