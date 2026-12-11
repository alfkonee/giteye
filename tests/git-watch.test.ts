import { expect, test } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { gitKeys } from "../src/lib/git-data";
import { invalidateRepositoryChanges, RepositoryWatchRegistration } from "../src/lib/git-watch";

test("opening, switching and closing tabs leave the other repositories continuously watched", async () => {
  const starts: string[] = [];
  const stops: string[] = [];
  const watching = new RepositoryWatchRegistration({
    startRepositoryWatch: async (path) => { starts.push(path); },
    stopRepositoryWatch: async (path) => { stops.push(path); },
  });
  watching.setPaths(["A"]);
  await Promise.resolve();
  watching.setPaths(["A", "B"]);
  await Promise.resolve();
  watching.setPaths(["B", "A"]);
  watching.setPaths(["B"]);
  await Promise.resolve();
  expect(starts).toEqual(["A", "B"]);
  expect(stops).toEqual(["A"]);
});

test("a later tab change retries a failed watch without restarting healthy watches", async () => {
  const starts: string[] = [];
  const watching = new RepositoryWatchRegistration({
    startRepositoryWatch: async (path) => {
      starts.push(path);
      if (starts.length === 1) throw new Error("temporarily unavailable");
    },
    stopRepositoryWatch: async () => {},
  });
  watching.setPaths(["A", "B"]);
  await Promise.resolve();
  watching.setPaths(["A", "B", "C"]);
  await Promise.resolve();
  expect(starts).toEqual(["A", "B", "A", "C"]);
});

test("a pending stop cannot dispose the watch for a reopened repository", async () => {
  const stop = Promise.withResolvers<void>();
  const calls: string[] = [];
  const watching = new RepositoryWatchRegistration({
    startRepositoryWatch: async (path) => { calls.push(`start ${path}`); },
    stopRepositoryWatch: (path) => { calls.push(`stop ${path}`); return stop.promise; },
  });
  watching.setPaths(["A"]);
  await Promise.resolve();
  watching.setPaths([]);
  watching.setPaths(["A", "B"]);
  expect(calls).toEqual(["start A", "stop A", "start B"]);
  stop.resolve();
  await Promise.resolve();
  expect(calls).toEqual(["start A", "stop A", "start B", "start A"]);
});

test("a repository closed during start is released as soon as the start completes", async () => {
  const start = Promise.withResolvers<void>();
  const stopped: string[] = [];
  const watching = new RepositoryWatchRegistration({
    startRepositoryWatch: () => start.promise,
    stopRepositoryWatch: async (path) => { stopped.push(path); },
  });
  watching.setPaths(["A"]);
  watching.setPaths([]);
  expect(stopped).toEqual([]);
  start.resolve();
  await Promise.resolve();
  expect(stopped).toEqual(["A"]);
});

test("a shared metadata event refreshes a watched submodule parent only once", async () => {
  const client = new QueryClient();
  let parentReads = 0;
  const parent = { repositoryInfo: { submoduleParent: null } };
  const parentKey = gitKeys.repositorySnapshot("/parent");
  client.setQueryData(parentKey, parent);
  client.setQueryData(gitKeys.repositorySnapshot("/child"), {
    repositoryInfo: { submoduleParent: { relationshipKind: "submodule", path: "/parent" } },
  });
  const observer = new QueryObserver(client, {
    queryKey: parentKey,
    staleTime: Infinity,
    queryFn: async () => { parentReads++; return parent; },
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await invalidateRepositoryChanges(client, [
      { repoPath: "/child", reasons: ["refs"] },
      { repoPath: "/parent", reasons: ["worktree", "refs"] },
    ]);
    expect(parentReads).toBe(1);
    expect(client.getQueryState(gitKeys.repositorySnapshot("/child"))?.isInvalidated).toBe(true);
  } finally {
    unsubscribe();
    client.clear();
  }
});
