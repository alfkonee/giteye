import { afterEach, expect, test } from "bun:test";
import { useAppStore } from "../src/stores/app-store";
import {
  finishCommitInspection,
  getCommitDraft,
  runCommitOperation,
  setCommitOperation,
  updateCommitDraft,
  useCommitDraftStore,
} from "../src/components/working-tree/commit-drafts";

const initialAppState = useAppStore.getState();
const initialDraftState = useCommitDraftStore.getState();
afterEach(() => {
  useAppStore.setState(initialAppState, true);
  useCommitDraftStore.setState(initialDraftState, true);
});

function pendingCommit(repoPath: string, operation: "commit" | "amend" = "commit") {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const submitted = getCommitDraft(repoPath);
  setCommitOperation(repoPath, operation);
  const inspection = useAppStore.getState();
  const result = runCommitOperation(repoPath, submitted, () => promise).then((value) => {
    finishCommitInspection(repoPath, inspection, []);
    return value;
  });
  return { result, resolve, reject };
}

test("opening the composer exits file inspection even when already in Changes", () => {
  const store = useAppStore.getState();
  store.setActiveRepoPath("/repo");
  for (let attempt = 0; attempt < 2; attempt++) {
    store.setSelectedFile("staged.txt", true);
    store.openCommitComposer();
    const state = useAppStore.getState();
    expect(state.route).toEqual({ area: "repository", view: "changes", repoPath: "/repo" });
    expect(state.selectedFilePath).toBeNull();
    expect(state.selected.filePath).toBeNull();
    expect(state.commitComposerRequested).toBe(true);
    // The mounted composer consumes its one-shot focus request.
    useAppStore.setState({ commitComposerRequested: false });
  }
});

test("opening the composer leaves history for Changes and cancels stale focus on navigation", () => {
  const store = useAppStore.getState();
  store.setActiveRepoPath("/repo");
  store.setSelectedCommitRange(["base", "tip"]);
  store.openCommitComposer();
  expect(useAppStore.getState().selectedCommitRange).toEqual([]);
  expect(useAppStore.getState().activeView).toBe("changes");
  store.setActiveView("workspace");
  expect(useAppStore.getState().commitComposerRequested).toBe(false);
  store.openCommitComposer();
  store.setActiveRepoPath("/other");
  expect(useAppStore.getState().commitComposerRequested).toBe(false);
  store.openCommitComposer();
  store.setGlobalView("settings");
  expect(useAppStore.getState().commitComposerRequested).toBe(false);
  store.openCommitComposer();
  expect(useAppStore.getState().route.area).toBe("global");
  expect(useAppStore.getState().commitComposerRequested).toBe(false);
});

for (const operation of ["commit", "amend"] as const) {
  for (const destination of ["history", "working-file", "other-repo", "global", "return-to-repo"] as const) {
    test(`${operation} completion preserves newer ${destination} selection and route`, async () => {
      const store = useAppStore.getState();
      store.setActiveRepoPath("/repo");
      store.setSelectedFile("submitted.txt", true);
      updateCommitDraft("/repo", { message: "submitted", signOff: true });
      const pending = pendingCommit("/repo", operation);
      if (destination === "history") {
        store.setSelectedCommitRange(["older", "newer"]);
        store.setSelectedCommitFilePath("history.txt");
        store.setHistoryFocus({ hash: "newer", label: "newer" });
      } else if (destination === "working-file") {
        store.setSelectedFile("new-work.txt", false);
      } else if (destination === "global") {
        store.setGlobalView("settings");
      } else {
        store.setActiveRepoPath("/other");
        store.setSelectedFile("other-work.txt", false);
        updateCommitDraft("/other", { message: "other draft" });
        if (destination === "return-to-repo") {
          store.setActiveRepoPath("/repo");
          store.setSelectedGitRef({ kind: "tag", name: "v1", commitHash: "release" });
        }
      }
      const before = useAppStore.getState();
      pending.resolve("created");
      expect(await pending.result).toBe("created");
      expect(useAppStore.getState()).toBe(before);
      expect(getCommitDraft("/repo").message).toBe("");
      expect(getCommitDraft("/repo").signOff).toBe(true);
      expect(useCommitDraftStore.getState().operations["/repo"]).toBeUndefined();
      if (destination === "other-repo" || destination === "return-to-repo") {
        expect(getCommitDraft("/other").message).toBe("other draft");
      }
    });
  }

  test(`${operation} completion preserves a replacement draft even after leaving the repository`, async () => {
    const store = useAppStore.getState();
    store.setActiveRepoPath("/repo");
    updateCommitDraft("/repo", { message: "submitted" });
    const pending = pendingCommit("/repo", operation);
    updateCommitDraft("/repo", { message: "next commit", allowEmpty: true });
    const replacement = getCommitDraft("/repo");
    store.setActiveRepoPath("/other");
    updateCommitDraft("/other", { message: "parallel work" });
    const other = pendingCommit("/other", operation);
    pending.resolve("created");
    await pending.result;
    expect(getCommitDraft("/repo")).toBe(replacement);
    expect(useCommitDraftStore.getState().operations["/other"]).toBe(operation);
    other.resolve("other created");
    await other.result;
    expect(getCommitDraft("/other").message).toBe("");
  });

  test(`${operation} failure retains the submitted draft and releases its busy state`, async () => {
    updateCommitDraft("/repo", { message: "retry this", noVerify: true });
    const submitted = getCommitDraft("/repo");
    const pending = pendingCommit("/repo", operation);
    const failure = new Error("hook failed");
    pending.reject(failure);
    await expect(pending.result).rejects.toThrow("hook failed");
    expect(getCommitDraft("/repo")).toBe(submitted);
    expect(useCommitDraftStore.getState().operations["/repo"]).toBeUndefined();
  });
}

test("completion dismisses only the unchanged staged inspector when its refreshed entry is gone", () => {
  const store = useAppStore.getState();
  store.setActiveRepoPath("/repo");
  store.setSelectedFile("submitted.txt", true);
  const submitted = useAppStore.getState();
  finishCommitInspection("/repo", submitted, undefined);
  expect(useAppStore.getState()).toBe(submitted);
  finishCommitInspection("/repo", submitted, [{ path: "submitted.txt", staged: true }]);
  expect(useAppStore.getState()).toBe(submitted);
  finishCommitInspection("/repo", submitted, [{ path: "submitted.txt", staged: false }]);
  expect(useAppStore.getState().selectedFilePath).toBeNull();
});

test("returning to the same staged file is newer inspection, not submitted work", () => {
  const store = useAppStore.getState();
  store.setActiveRepoPath("/repo");
  store.setSelectedFile("submitted.txt", true);
  const submitted = useAppStore.getState();
  store.setSelectedFile("other.txt", false);
  store.setSelectedFile("submitted.txt", true);
  const newer = useAppStore.getState();
  finishCommitInspection("/repo", submitted, []);
  expect(useAppStore.getState()).toBe(newer);
});

test("successful commit does not dismiss an unstaged inspector", () => {
  const store = useAppStore.getState();
  store.setActiveRepoPath("/repo");
  store.setSelectedFile("working.txt", false);
  const submitted = useAppStore.getState();
  finishCommitInspection("/repo", submitted, []);
  expect(useAppStore.getState()).toBe(submitted);
});
