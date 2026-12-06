import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { AppCommandError } from "../src/lib/app-error";
import { gitMutations } from "../src/lib/git-data";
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
