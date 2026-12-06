// Dedicated Vite config for the offline conflict-proposal case. Seed the startup
// root using startup-profiles.mjs (cli-first-run, dev.giteye.qa.atlas), and use its
// nativeEnv for the isolated app. Run Vite and Tauri in the offline QA sandbox.
import { execFileSync } from "node:child_process";
import { lstat, mkdtemp, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfigFromFile, mergeConfig } from "vite";

const identifier = "dev.giteye.qa.atlas";
const project = new URL("../../", import.meta.url);
const loopback = "127.0.0.1";
const manifestName = "quiet-workspace-startup.json";
const proposalSite = `  resolveConflictWithAi: (repoPath: string, request: AiConflictRequest) =>
    invoke<AiConflictProposal>("resolve_conflict_with_ai", {
      repoPath,
      request,
    }),`;

async function checkedScratchDirectory(variable, temp) {
  const path = process.env[variable];
  if (!path || !isAbsolute(path) || (await realpath(path)) !== path || !(await lstat(path)).isDirectory()) {
    throw new Error(`${variable} must be an explicit canonical QA directory.`);
  }
  const child = relative(temp, path);
  if (!child || child === ".." || child.startsWith(`..${sep}`) || isAbsolute(child)) {
    throw new Error(`${variable} must be under the disposable temporary directory.`);
  }
  return path;
}

async function validateConflict(repo) {
  const gitDir = join(repo, ".git");
  const conflict = join(repo, "conflict.txt");
  if (await realpath(gitDir) !== gitDir || !(await lstat(gitDir)).isDirectory()
      || await realpath(conflict) !== conflict || !(await lstat(conflict)).isFile()) {
    throw new Error("Expected a standalone conflict fixture with a regular conflict.txt file.");
  }
  const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  Object.assign(gitEnv, {
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ALLOW_PROTOCOL: "",
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
  });
  for (const [stage, content] of [[1, "base\n"], [2, "main change\n"], [3, "feature change\n"]]) {
    const blob = execFileSync("git", ["--git-dir", gitDir, "--work-tree", repo, "cat-file", "blob", `:${stage}:conflict.txt`], {
      cwd: repo, encoding: "utf8", env: gitEnv, timeout: 2_000, maxBuffer: 1024,
    });
    if (blob !== content) throw new Error(`Unexpected conflict.txt content in index stage ${stage}.`);
  }
}

export default async function proposalViteConfig(env) {
  if (env.command !== "serve" || env.isPreview || process.platform !== "linux") {
    throw new Error("The offline proposal profile is available only for Linux Vite dev serve.");
  }
  const temp = await realpath(tmpdir());
  const startup = await checkedScratchDirectory("GITEYE_QA_STARTUP_ROOT", temp);
  if (!/^giteye-startup-[a-zA-Z0-9]+$/.test(basename(startup))) throw new Error("Expected a seeded giteye-startup directory.");
  const marker = join(startup, manifestName);
  if (await realpath(marker) !== marker || !(await lstat(marker)).isFile()) throw new Error("Expected a regular startup marker.");
  const manifest = JSON.parse(await readFile(marker, "utf8"));
  if (manifest.identifier !== identifier || manifest.scenario !== "cli-first-run"
      || !/^(light|dark)-(standard|compact)$/.test(manifest.profile)) {
    throw new Error(`Expected cli-first-run startup seed for ${identifier} with an explicit QA profile.`);
  }

  const repo = await checkedScratchDirectory("GITEYE_QA_PROPOSAL_REPO", temp);
  const segments = relative(temp, repo).split(sep);
  if (segments.length < 3 || segments.at(-2) !== "repos" || segments.at(-1) !== "conflict-repo") {
    throw new Error("Expected the disposable <scratch>/repos/conflict-repo fixture.");
  }
  await validateConflict(repo);

  const base = await loadConfigFromFile(env, fileURLToPath(new URL("vite.config.ts", project)));
  if (!base) throw new Error("Unable to load the normal GitEye Vite development config.");
  const api = fileURLToPath(new URL("src/lib/tauri-api.ts", project));
  const main = fileURLToPath(new URL("src/main.tsx", project));
  const compact = manifest.profile.endsWith("-compact");

  return mergeConfig(base.config, {
    cacheDir: await mkdtemp(join(startup, "vite-proposal-cache-")),
    server: { host: loopback, strictPort: true, hmr: false, cors: false },
    plugins: [{
      name: "giteye-offline-conflict-proposal",
      apply: "serve",
      enforce: "pre",
      configResolved(config) {
        if (config.server.host !== loopback || !config.server.strictPort || config.server.middlewareMode || config.server.hmr !== false) {
          throw new Error("The offline proposal server requires loopback, strict port, and no HMR or middleware mode.");
        }
      },
      transform(source, id) {
        const path = id.split("?", 1)[0];
        if (path === main) {
          const render = "ReactDOM.createRoot(";
          if (source.split(render).length !== 2) throw new Error("Unable to locate the GitEye render entry for QA appearance.");
          return `import { toggleCompactDensity as qaToggleDensity } from "./lib/density";
${source.replace(render, () => `
if ((document.documentElement.dataset.density === "compact") !== ${compact}) qaToggleDensity();
localStorage.setItem("giteye:lfs-onboarding-dismissed", "true");
${render}`)}`;
        }
        if (path !== api) return;
        if (source.split(proposalSite).length !== 2) throw new Error("The typed conflict proposal call site has changed; refusing to serve it without the QA replacement.");
        return `
const qaProposalRepo = ${JSON.stringify(repo)};
let qaProposalCalls = 0;
Object.defineProperty(window, "__GITEYE_OFFLINE_PROPOSAL__", {
  value: Object.freeze({ repoPath: qaProposalRepo, calls: () => qaProposalCalls }),
});
${source.replace(proposalSite, () => `  resolveConflictWithAi: async (repoPath: string, request: AiConflictRequest): Promise<AiConflictProposal> => {
    if (repoPath !== qaProposalRepo || request.filePath !== "conflict.txt" ||
        ![request.operationId, request.expectedRevision, request.previewRevision].every(
          (value) => typeof value === "string" && value.trim().length > 0,
        )) {
      throw new Error("Unexpected offline QA conflict proposal request; no provider call was made.");
    }
    qaProposalCalls++;
    return {
      resolvedContent: "main change\\nfeature change\\n",
      summary: "Retain both edits",
      rationale: ["Keep the target change first in the single conflicted region"],
      warnings: ["Verify the intended line order before staging"],
      operationId: request.operationId,
      contentRevision: request.expectedRevision,
      provider: "quiet-workspace-offline",
      model: "qa-proposal",
    };
  },`)}`;
      },
    }],
  });
}
