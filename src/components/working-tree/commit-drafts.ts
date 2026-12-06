import { create } from "zustand";
import { useAppStore, type AppStore } from "../../stores/app-store";

interface CommitDraft {
  message: string;
  signOff: boolean;
  noVerify: boolean;
  allowEmpty: boolean;
}

type CommitOperation = "commit" | "amend";

const emptyDraft: CommitDraft = {
  message: "",
  signOff: false,
  noVerify: false,
  allowEmpty: false,
};

// Like conflict drafts, these survive workspace unmounts for the app session.
export const useCommitDraftStore = create<{
  drafts: Record<string, CommitDraft>;
  operations: Record<string, CommitOperation | undefined>;
}>(() => ({ drafts: {}, operations: {} }));

export function getCommitDraft(repoPath: string): CommitDraft {
  return useCommitDraftStore.getState().drafts[repoPath] ?? emptyDraft;
}

export function updateCommitDraft(repoPath: string, update: Partial<CommitDraft>) {
  useCommitDraftStore.setState((state) => ({
    drafts: { ...state.drafts, [repoPath]: { ...(state.drafts[repoPath] ?? emptyDraft), ...update } },
  }));
}

export function finishCommitDraft(repoPath: string, submitted: CommitDraft) {
  if (getCommitDraft(repoPath) === submitted) {
    updateCommitDraft(repoPath, { message: "" });
  }
}

export function setCommitOperation(repoPath: string, operation: CommitOperation | undefined) {
  useCommitDraftStore.setState((state) => ({
    operations: { ...state.operations, [repoPath]: operation },
  }));
}

export async function runCommitOperation<T>(
  repoPath: string,
  submitted: CommitDraft,
  run: () => Promise<T>,
): Promise<T> {
  try {
    const result = await run();
    finishCommitDraft(repoPath, submitted);
    return result;
  } finally {
    setCommitOperation(repoPath, undefined);
  }
}

export function finishCommitInspection(
  repoPath: string,
  submitted: Pick<AppStore, "selected" | "route">,
  files: readonly { path: string; staged: boolean }[] | undefined,
) {
  const current = useAppStore.getState();
  const path = submitted.selected.filePath;
  if (
    files && path && submitted.selected.fileStaged &&
    current.activeRepoPath === repoPath &&
    current.route === submitted.route && current.selected === submitted.selected &&
    !files.some((file) => file.path === path && file.staged)
  ) {
    current.setSelectedFile(null, false);
  }
}
