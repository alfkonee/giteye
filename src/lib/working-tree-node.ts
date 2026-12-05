/**
 * Sentinel "commit" that represents the uncommitted working tree in the graph.
 * Selecting it alone opens Changes; a range containing it still compares the
 * selected revision with the working tree.
 */
export const WORKING_TREE_COMMIT_HASH = "__giteye-working-tree__";

export function isWorkingTreeSelection(hash: string | null | undefined) {
  return hash === WORKING_TREE_COMMIT_HASH;
}
