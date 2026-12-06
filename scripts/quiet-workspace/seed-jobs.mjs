#!/usr/bin/env node
import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, normalize } from "node:path";

const [dataPath, fixturePath, ...extra] = process.argv.slice(2);
if (extra.length || !isAbsolute(dataPath ?? "") || !isAbsolute(fixturePath ?? "")) {
  throw new Error("Usage: node scripts/quiet-workspace/seed-jobs.mjs <new isolated app-data directory> <seeded fixture root>; both paths must be absolute");
}

// Require a fresh, explicitly named QA application directory. Never use the
// default app-data directory or add state to an existing application profile.
const dataDir = normalize(dataPath).replace(/\/$/, "");
const dataName = basename(dataDir);
if (!/[.-]qa(?:[.-]|$)/.test(dataName) || dirname(dataDir) !== realpathSync(dirname(dataDir))) {
  throw new Error("Use a canonical path under an existing parent with a QA-specific app identifier");
}
const root = normalize(fixturePath).replace(/\/$/, "");
if (root !== realpathSync(root) || lstatSync(root).isSymbolicLink()) {
  throw new Error("Use the canonical path to the disposable fixture root");
}

function fixture(name) {
  const path = join(root, name);
  const git = join(path, ".git");
  if (realpathSync(path) !== path || realpathSync(git) !== git || !lstatSync(git).isDirectory()) {
    throw new Error(`Expected a standalone fixture beneath the disposable root: ${name}`);
  }
  return path;
}

const clean = fixture("clean-repo");
const resolvedMergeReady = fixture("merge-ready");
if (existsSync(join(clean, ".git", "MERGE_HEAD")) || !lstatSync(join(resolvedMergeReady, ".git", "MERGE_HEAD")).isFile()) {
  throw new Error("Expected the generated clean and paused merge fixtures");
}

const timestamp = "2025-01-15T12:00:00Z";
function interrupted(jobId, repoPath, kind, title, args, line) {
  return {
    jobId, repoPath, kind, title, status: "running", command: "git", args,
    createdAt: timestamp, startedAt: timestamp, finishedAt: null,
    exitCode: null, error: null, invalidationReasons: [],
    logs: [{ channel: "stderr", line, timestamp }],
  };
}

const records = [
  interrupted("quiet-qa-interrupted-fetch", clean, "fetch", "QA interrupted fetch", ["fetch", "origin"], "QA captured before restart"),
  interrupted("quiet-qa-interrupted-merge", resolvedMergeReady, "merge", "QA interrupted merge", ["merge", "--no-ff", "incoming"], "QA merge paused before recording a commit"),
];
mkdirSync(dataDir, { mode: 0o700 });
writeFileSync(join(dataDir, "interrupted_git_jobs.json"), `${JSON.stringify(records, null, 2)}\n`, { flag: "wx", mode: 0o600 });
console.log(JSON.stringify({ dataDir, fixtures: { clean, resolvedMergeReady } }, null, 2));
