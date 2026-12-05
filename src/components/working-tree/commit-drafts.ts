import { create } from "zustand";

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
