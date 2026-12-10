#!/usr/bin/env node
/**
 * Opt-in gh replacement for a disposable local repository, never a provider.
 * Setup (done by the QA launcher, not by this program):
 *  1. Seed a standalone fixture repo with origin exactly
 *     https://github.com/giteye-qa/quiet-workspace.git (no pushes/fetches).
 *  2. Put a symlink to this executable named `gh` in a dedicated bin directory
 *     and prepend it to PATH only for the isolated Tauri app and its child
 *     processes. Keep review-data.mjs alongside the original executable.
 *  3. Set GITEYE_QA_GH_FIXTURE=read-only and GITEYE_QA_GH_REPO to the absolute
 *     fixture repo root. App cwd for each invocation must be within that repo.
 *     Optional GITEYE_QA_GH_AUTH=unavailable simulates disconnected GitHub;
 *     otherwise omit it or use available. Never change the user's shell PATH.
 *     Disable network Git transports for this app (e.g. GIT_ALLOW_PROTOCOL=file);
 *     configure no Git/tool directory ahead of the shim. Do not open external links.
 * Branches: main, qa/review-base, qa/review-detail; qa/create-preview has no PR.
 * Limitations: no network, subprocesses, tokens, writes, gh passthrough, checkout,
 * AI generation, or mutations. PR contents are synthetic, not local Git history.
 * Cancel completion/stack confirmations; fill then cancel create-PR. No command
 * can create/merge/review/comment/retry CI. Unknown arguments fail closed.
 */
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import {
  repository, origin, account, summaryFields, checkFields, pullRequests,
  patch, overviewChecks, readyChecks, detail, reviews, comments, timeline, activity,
} from "./review-data.mjs";

function deny(message) {
  process.stderr.write(`Offline QA gh fixture: ${message}\n`);
  process.exit(2);
}
function inside(root, path) {
  const rel = relative(root, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function authorize() {
  if (process.env.GITEYE_QA_GH_FIXTURE !== "read-only") deny("explicit read-only opt-in is required");
  const requestedRoot = process.env.GITEYE_QA_GH_REPO;
  if (!requestedRoot || !isAbsolute(requestedRoot)) deny("absolute fixture repository root is required");
  const root = realpathSync(requestedRoot);
  const cwd = realpathSync(process.cwd());
  if (!inside(root, cwd)) deny("cwd is outside the isolated fixture repository");
  if (["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"].some((key) => process.env[key])) {
    deny("repository Git environment overrides are not supported");
  }
  // Deliberately excludes worktree .git pointer files and symlinks.
  const gitDir = join(root, ".git");
  if (!lstatSync(gitDir).isDirectory()) deny("standalone fixture .git directory is required");
  const configPath = join(gitDir, "config");
  if (!lstatSync(configPath).isFile()) deny("fixture git config must be a local file");
  const config = readFileSync(configPath, "utf8");
  if (/^\s*\[include(?:if)?\b|\\\r?$/im.test(config)) deny("included or continued git configuration is not supported");
  let inOrigin = false;
  const origins = [];
  let originSections = 0;
  for (const line of config.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || /^[#;]/.test(trimmed)) continue;
    if (trimmed.startsWith("[")) {
      const section = /^\[([a-z][a-z0-9-]*)(?:\s+"([^"\\]*)")?\]$/i.exec(trimmed);
      if (!section) deny("unsupported git config section");
      inOrigin = section[1].toLowerCase() === "remote" && section[2] === "origin";
      if (inOrigin) originSections += 1;
    } else if (inOrigin && /^url\b/i.test(trimmed)) {
      const match = /^url\s*=\s*(\S+)$/i.exec(trimmed);
      if (!match) deny("unsupported origin URL syntax");
      origins.push(match[1]);
    }
  }
  if (originSections !== 1 || origins.length !== 1 || origins[0] !== origin) deny("origin must exactly match the QA GitHub repository");
  // Descendant directories are fine, but nested repos must not inherit access.
  for (let directory = cwd; directory !== root; directory = dirname(directory)) {
    try {
      lstatSync(join(directory, ".git"));
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    deny("nested repositories are not authorized");
  }
  const auth = process.env.GITEYE_QA_GH_AUTH ?? "available";
  if (!["available", "unavailable"].includes(auth)) deny("unknown authentication scenario");
  return auth;
}

function respond(args, value) {
  if (JSON.stringify(process.argv.slice(2)) !== JSON.stringify(args)) return false;
  process.stdout.write(typeof value === "string" ? value : JSON.stringify(value));
  process.stdout.write("\n");
  return true;
}

function main() {
  const auth = authorize();
  const argv = process.argv.slice(2);
  if (JSON.stringify(argv) === JSON.stringify(["auth", "status", "--hostname", "github.com"])) {
    if (auth === "unavailable") {
      process.stderr.write("Offline QA: GitHub CLI is not authenticated.\n");
      process.exitCode = 1;
    } else {
      process.stdout.write("github.com\n  Offline QA account quiet-qa (synthetic; no token)\n");
    }
    return;
  }
  if (auth === "unavailable") deny("provider reads are disabled in the disconnected scenario");
  if (respond(["api", "user"], account)) return;
  if (respond(["api", `repos/${repository}/events?per_page=20`], activity)) return;
  if (respond(["api", `repos/${repository}`, "--hostname", "github.com", "--jq", ".parent.full_name // empty"], "")) return;
  if (respond(["pr", "list", "--repo", repository, "--limit", "20", "--state", "open", "--json", summaryFields], pullRequests.filter((pr) => pr.state === "OPEN"))) return;
  if (respond(["pr", "list", "--repo", repository, "--limit", "30", "--state", "closed", "--json", summaryFields], pullRequests.filter((pr) => pr.state !== "OPEN"))) return;
  if (respond(["pr", "checks", "--repo", repository, "--json", checkFields], overviewChecks)) return;
  // Fixed, explicit branch lookup allowlist: not a general gh API interpreter.
  for (const branch of ["main", "qa/review-base", "qa/review-detail", "qa/create-preview"]) {
    const matches = pullRequests.filter((pr) => pr.state === "OPEN" && pr.headRefName === branch).map(detail);
    if (respond(["api", `repos/${repository}/pulls`, "--hostname", "github.com", "--method", "GET", "--paginate", "--slurp", "-f", "state=open", "-f", "per_page=100", "-f", `head=giteye-qa:${branch}`], [matches])) return;
  }
  for (const pr of pullRequests) {
    const number = String(pr.number);
    const endpoint = `repos/${repository}/pulls/${number}`;
    if (respond(["pr", "view", number, "--repo", repository, "--json", summaryFields], pr)) return;
    const file = patch(pr.number);
    if (respond(["pr", "diff", number, "--repo", repository], file.diff)) return;
    if (respond(["pr", "checks", number, "--repo", repository, "--json", checkFields], readyChecks)) return;
    if (respond(["api", endpoint], detail(pr))) return;
    const { diff, ...restFile } = file;
    if (respond(["api", `${endpoint}/files?per_page=100`], [restFile])) return;
    if (respond(["api", `${endpoint}/comments?per_page=100`], comments(pr.number))) return;
    if (respond(["api", `${endpoint}/reviews`], reviews(pr.number))) return;
    if (respond(["api", "-H", "Accept: application/vnd.github+json", `repos/${repository}/issues/${number}/timeline?per_page=50`], timeline(pr.number))) return;
  }
  deny("unsupported command; all mutations and unexpected arguments are rejected");
}

try {
  main();
} catch {
  // Avoid leaking host filesystem details and never fall through to a real gh.
  deny("fixture isolation could not be validated");
}
