#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import {
  existsSync,
  constants,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

// Add only missing operation fixtures to an already seeded, disposable QA root.
// Usage: node scripts/quiet-workspace/seed-extra.mjs /absolute/tmp/qa-root
const argument = process.argv[2];
if (process.argv.length !== 3 || !argument || !isAbsolute(argument)) {
  throw new Error("Pass exactly one absolute, already-seeded disposable QA root.");
}
const root = realpathSync(argument);
if (root !== resolve(argument)) {
  throw new Error("The fixture root must not traverse symlinks.");
}

function inside(path) {
  const suffix = relative(root, path);
  if (!suffix || suffix === ".." || suffix.startsWith(`..${sep}`) || isAbsolute(suffix)) {
    throw new Error(`Refusing a path outside the fixture root: ${path}`);
  }
  return path;
}

function checkedDirectory(path) {
  inside(path);
  const entry = lstatSync(path);
  if (entry.isSymbolicLink() || realpathSync(path) !== path) {
    throw new Error(`Refusing a symlinked fixture path: ${path}`);
  }
  if (!entry.isDirectory()) throw new Error(`Not a fixture directory: ${path}`);
  return path;
}

const environment = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
);
Object.assign(environment, {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_ATTR_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_ALLOW_PROTOCOL: "",
  GIT_NO_LAZY_FETCH: "1",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_EDITOR: "true",
  GIT_SEQUENCE_EDITOR: "true",
  GIT_AUTHOR_NAME: "GitEye QA",
  GIT_AUTHOR_EMAIL: "qa@giteye.local",
  GIT_COMMITTER_NAME: "GitEye QA",
  GIT_COMMITTER_EMAIL: "qa@giteye.local",
});

function git(repo, args, extraEnvironment = {}) {
  checkedDirectory(repo);
  return execFileSync("git", [
    "-c", "core.hooksPath=/dev/null",
    "-c", "core.fsmonitor=false",
    "-c", "commit.gpgSign=false",
    "-c", "tag.gpgSign=false",
    "-c", "gc.auto=0",
    "-c", "maintenance.auto=false",
    "-c", "protocol.allow=never",
    ...args,
  ], {
    cwd: repo,
    encoding: "utf8",
    stdio: "pipe",
    env: { ...environment, ...extraEnvironment },
  }).trim();
}

function existingRepo(name) {
  const repo = checkedDirectory(join(root, name));
  checkedDirectory(join(repo, ".git"));
  return repo;
}

// Reuse these states from seed-qa-repositories.mjs; never rebuild or alter them.
const mergeConflict = existingRepo("merge-conflict");
const tagsStashes = existingRepo("tags-stashes-repo");
existingRepo("staged-unstaged-same-file-repo");
const seededSubmodule = existingRepo("submodule-parent");
const submoduleOrigin = existingRepo("submodule-child");
const pinnedChild = git(seededSubmodule, ["rev-parse", "HEAD:libs/child"]);
const latestChild = git(submoduleOrigin, ["rev-parse", "HEAD"]);
if (pinnedChild === latestChild) throw new Error("The seeded submodule origin must be ahead of its parent pin.");
const unmerged = git(mergeConflict, ["ls-files", "--unmerged"]);
if (!unmerged.includes("\tbinary.bin") || !unmerged.includes("\tdelete.txt")) {
  throw new Error("Seed the existing binary/deletion merge conflict before adding extras.");
}
const tagOnlyCommit = git(tagsStashes, ["rev-parse", "refs/tags/tag-only-release^{commit}"]);

const names = [
  "bisect-active", "rebase-todo", "merge-ready", "reflog-dangling",
  "lfs-repo", "lfs-origin.git", "workspace-branches", "workspace-branches-origin.git",
  "submodule-bump",
];
// Preflight every destination before making any writes; never replace existing work.
for (const name of names) {
  const target = inside(join(root, name));
  if (lstatSync(target, { throwIfNoEntry: false })) {
    checkedDirectory(target);
    if (readdirSync(target).length !== 0) {
      throw new Error(`Refusing nonempty fixture target: ${target}`);
    }
  }
}

git(tagsStashes, ["lfs", "version"]);

function file(repo, name, content) {
  checkedDirectory(repo);
  const path = inside(join(repo, name));
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry && (!entry.isFile() || entry.nlink !== 1)) {
    throw new Error(`Refusing a nonregular or linked fixture file: ${path}`);
  }
  writeFileSync(path, content, {
    flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW,
  });
}

function commit(repo, message) {
  git(repo, ["add", "--all"]);
  git(repo, ["commit", "-m", message]);
  return git(repo, ["rev-parse", "HEAD"]);
}

function prepareDirectory(name) {
  const repo = inside(join(root, name));
  if (!existsSync(repo)) mkdirSync(repo);
  checkedDirectory(repo);
  return repo;
}

function init(name) {
  const repo = prepareDirectory(name);
  git(repo, ["init", "--template=", "-b", "main"]);
  git(repo, ["config", "user.name", "GitEye QA"]);
  git(repo, ["config", "user.email", "qa@giteye.local"]);
  file(repo, "fixture.txt", `${name}: baseline\n`);
  commit(repo, "QA baseline");
  return repo;
}

const bisect = init("bisect-active");
const good = git(bisect, ["rev-parse", "HEAD"]);
for (let index = 1; index <= 8; index += 1) {
  file(bisect, "fixture.txt", `Bisect revision ${index}\n`);
  commit(bisect, `Bisect revision ${index}`);
}
const bad = git(bisect, ["rev-parse", "HEAD"]);
git(bisect, ["bisect", "start", bad, good]);

const rebase = init("rebase-todo");
const rebaseBase = git(rebase, ["rev-parse", "HEAD"]);
for (let index = 1; index <= 3; index += 1) {
  file(rebase, `step-${index}.txt`, `Interactive rebase step ${index}\n`);
  commit(rebase, `Review rebase step ${index}`);
}
file(rebase, "step-2.txt", "Interactive rebase step 2 with a fixup\n");
commit(rebase, "fixup! Review rebase step 2");
// Git appends the todo path to this command. Pause on the first edit, leaving
// three picks (one eligible for autosquash) for the operation editor.
const quote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
const editor = "const fs = require('node:fs'); const p = process.argv[1]; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/^pick /m, 'edit '));";
git(rebase, ["rebase", "--interactive", "--no-autosquash", rebaseBase], {
  GIT_SEQUENCE_EDITOR: `${quote(process.execPath)} -e ${quote(editor)}`,
});

const mergeReady = init("merge-ready");
git(mergeReady, ["switch", "-c", "incoming"]);
file(mergeReady, "fixture.txt", "Incoming side of the pending merge\n");
commit(mergeReady, "Incoming merge contribution");
git(mergeReady, ["switch", "main"]);
file(mergeReady, "fixture.txt", "Current side of the pending merge\n");
commit(mergeReady, "Current merge contribution");
try {
  git(mergeReady, ["merge", "--no-ff", "--no-commit", "incoming"]);
  throw new Error("Expected the disposable merge fixture to conflict.");
} catch (error) {
  if (error.status !== 1 || !git(mergeReady, ["ls-files", "--unmerged"]).includes("\tfixture.txt")) {
    throw error;
  }
}
file(mergeReady, "fixture.txt", "Resolved: keep contributions from both sides\n");
git(mergeReady, ["add", "fixture.txt"]);

const reflog = init("reflog-dangling");
const reflogBase = git(reflog, ["rev-parse", "HEAD"]);
file(reflog, "recoverable.txt", "Recover this commit from the reflog\n");
const reflogCommit = commit(reflog, "Recoverable reflog-only work");
// Only the disposable repository is reset; the commit remains in HEAD/main logs.
git(reflog, ["reset", "--hard", reflogBase]);
git(reflog, ["update-ref", "-d", "ORIG_HEAD"]);
// A separate object with no ref or reflog entry exercises genuinely dangling history.
const danglingTree = git(reflog, ["rev-parse", `${reflogCommit}^{tree}`]);
const danglingCommit = git(reflog, ["commit-tree", danglingTree, "-p", reflogBase, "-m", "Dangling QA recovery candidate"]);

const lfsOrigin = prepareDirectory("lfs-origin.git");
git(lfsOrigin, ["init", "--template=", "--bare", "-b", "main"]);
const lfs = init("lfs-repo");
const lfsOriginUrl = pathToFileURL(lfsOrigin).href;
const lfsAsset = "asset.bin";
git(lfs, ["remote", "add", "origin", lfsOriginUrl]);
git(lfs, ["config", "--local", "lfs.url", lfsOriginUrl]);
git(lfs, ["config", "--local", "lfs.pushurl", lfsOriginUrl]);
git(lfs, ["lfs", "install", "--local", "--skip-repo"]);
git(lfs, ["lfs", "track", "*.bin"]);
file(lfs, lfsAsset, Buffer.from([0, 71, 105, 116, 69, 121, 101, 255]));
commit(lfs, "Track binary fixture with Git LFS");
// Upload the real object without installing or running a pre-push hook. The
// explicit file URL selects Git LFS's local standalone transfer.
const localTransport = { GIT_ALLOW_PROTOCOL: "file" };
git(lfs, ["lfs", "push", "origin", "main"], localTransport);
git(lfs, ["push", "--set-upstream", "origin", "main"], localTransport);

const workspaceOrigin = prepareDirectory("workspace-branches-origin.git");
git(workspaceOrigin, ["init", "--template=", "--bare", "-b", "main"]);
const workspaceBranches = init("workspace-branches");
git(workspaceBranches, ["remote", "add", "origin", pathToFileURL(workspaceOrigin).href]);
const staleBranch = "feature/stale";
const publishedBranch = "feature/published";
git(workspaceBranches, ["switch", "-c", staleBranch]);
file(workspaceBranches, "merged.txt", "Already merged before the remote branch was deleted.\n");
commit(workspaceBranches, "Work from the stale upstream branch");
git(workspaceBranches, ["push", "--set-upstream", "origin", staleBranch], localTransport);
git(workspaceBranches, ["switch", "main"]);
git(workspaceBranches, ["merge", "--no-ff", "--no-edit", staleBranch]);
git(workspaceBranches, ["push", "--set-upstream", "origin", "main"], localTransport);
// Delete in the remote itself so the local remote-tracking ref survives until prune.
git(workspaceOrigin, ["update-ref", "-d", `refs/heads/${staleBranch}`]);
git(workspaceBranches, ["switch", "-c", publishedBranch]);
file(workspaceBranches, "published.txt", "Still published upstream and not merged.\n");
commit(workspaceBranches, "Work on the published upstream branch");
git(workspaceBranches, ["push", "--set-upstream", "origin", publishedBranch], localTransport);
git(workspaceBranches, ["switch", "main"]);

const submoduleBump = init("submodule-bump");
const childPath = "libs/child";
git(submoduleBump, ["submodule", "add", pathToFileURL(submoduleOrigin).href, childPath], localTransport);
const child = checkedDirectory(join(submoduleBump, childPath));
git(child, ["switch", "--detach", pinnedChild]);
commit(submoduleBump, "Record the earlier submodule revision");
git(child, ["switch", "--detach", latestChild]);

console.log(JSON.stringify({
  root,
  states: {
    binaryConflict: mergeConflict,
    deletionConflict: mergeConflict,
    bisectActive: bisect,
    interactiveRebaseRemainingTodo: rebase,
    resolvedMergeReady: mergeReady,
    tagOnlyHistory: tagsStashes,
    reflogDangling: reflog,
    lfs,
    workspaceBranches,
    submoduleBump,
  },
  details: {
    binaryConflict: { path: "binary.bin" },
    deletionConflict: { path: "delete.txt" },
    bisectActive: { good, bad },
    interactiveRebaseRemainingTodo: { remainingPicks: 3 },
    tagOnlyHistory: { tag: "tag-only-release", commit: tagOnlyCommit },
    reflogDangling: { reflogCommit, danglingCommit },
    lfs: { origin: lfsOrigin, asset: lfsAsset, pattern: "*.bin" },
    workspaceBranches: { origin: workspaceOrigin, staleBranch, publishedBranch },
    submoduleBump: { childPath, pinnedChild, latestChild },
  },
}, null, 2));
