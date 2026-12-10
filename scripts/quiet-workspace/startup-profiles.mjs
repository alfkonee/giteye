// Linux dev-only startup fixtures. No application sources or installed tools are
// modified. Use a unique Tauri identifier and an externally offline sandbox.
// For each startup case and profile, seed a new root. Give viteEnv to the
// dedicated Vite server and nativeEnv only to the absolute debug binary;
// point the application's unique bundle at the dedicated Vite URL and enable
// withGlobalTauri for the test bridge. Select the same case and profile in
// verify-quiet-workspace.mjs using this file as the sole application add-on.
import { mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { scenarios as applicationScenarios } from "./application-scenarios.mjs";

const profiles = new Set(["light-standard", "light-compact", "dark-standard", "dark-compact"]);
const startupCases = new Set([
  "repository-hub-empty", "stale-recents", "cli-first-run", "toolchain-onboarding",
  "toolchain-detection-error", "toolchain-install-progress",
]);
const noGitCases = new Set(["toolchain-onboarding", "toolchain-detection-error", "toolchain-install-progress"]);
const fixtureManifest = "quiet-workspace-startup.json";
const setup = '[data-testid="toolchain-onboarding"]';
const progress = '[data-testid="toolchain-progress"]';
const detectionError = '[data-testid="toolchain-detection-error"]';
const qaSlot = "__GITEYE_QUIET_WORKSPACE_STARTUP_QA__";
const detectionLabel = "QA-only IPC fault: tool detection rejected before reaching native code.";
const cancellationLabel = "QA-only IPC pending operation cancelled; no native installation ran.";

function validate({ scenario, profile, identifier }) {
  if (!startupCases.has(scenario) || !profiles.has(profile) || !/^dev\.giteye\.qa[.-][a-zA-Z0-9.-]+$/.test(identifier ?? "")) {
    throw new Error("Expected a startup case, a light/dark-standard/compact profile, and a disposable dev.giteye.qa.* bundle ID.");
  }
}

export async function seedStartupProfile(parent, scenario, profile, identifier) {
  validate({ scenario, profile, identifier });
  if (process.platform !== "linux") throw new Error("Startup seed paths are Linux-specific.");
  // The caller chooses scratch parent, but the seeder never writes to an
  // existing session's HOME or app data, even when called twice.
  const root = await mkdtemp(join(await realpath(parent), "giteye-startup-"));
  const home = join(root, "home");
  const data = join(root, "data");
  const config = join(root, "config");
  const cache = join(root, "cache");
  const state = join(root, "state");
  const emptyPath = join(root, "empty-path");
  const appData = join(data, identifier);
  await Promise.all([home, appData, config, cache, state, emptyPath].map((path) => mkdir(path, { recursive: true, mode: 0o700 })));
  const [theme, density] = profile.split("-");
  const manifest = { scenario, profile, identifier };
  const recentPath = join(root, "missing-qa-repository");
  const recent = { path: recentPath, name: basename(recentPath), lastOpenedAt: "2024-01-01T00:00:00Z" };
  const globalGitConfig = join(config, "gitconfig");
  await Promise.all([
    writeFile(join(root, fixtureManifest), JSON.stringify(manifest), { flag: "wx", mode: 0o600 }),
    writeFile(join(appData, "app_settings.json"), JSON.stringify({ theme, cliSetupPrompted: scenario !== "cli-first-run" })),
    writeFile(join(appData, "recent_repositories.json"), JSON.stringify(scenario === "stale-recents" ? [recent] : [])),
    writeFile(join(appData, "favorite_repositories.json"), "[]"),
    // A case with available Git should reach the hub. If Git LFS is absent,
    // the disposable webview preference below defers optional LFS instead.
    writeFile(globalGitConfig, ""),
  ]);
  return {
    ...manifest, root, appData, density,
    viteEnv: { GITEYE_QA_STARTUP_ROOT: root },
    nativeEnv: {
      HOME: home, XDG_DATA_HOME: data, XDG_CONFIG_HOME: config, XDG_CACHE_HOME: cache, XDG_STATE_HOME: state,
      GIT_CONFIG_GLOBAL: globalGitConfig, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_COUNT: "0", GIT_CONFIG_PARAMETERS: "",
      // Apply this PATH only to the absolute native binary, not Vite or the runner.
      ...(noGitCases.has(scenario) ? { PATH: emptyPath } : {}),
    },
  };
}

// This function is serialized only into the isolated Vite test webview. Tauri's
// installed IPC globals are immutable; inject at the app's single call site
// to native invoke instead. Never patch browser globals used by other transport.
function qaIpcBoundary({ scenario, slot, detection, cancellation }) {
  let failDetection = true;
  let pending = null;
  const stats = { detectionFaults: 0, installRequests: 0, cancelRequests: 0 };
  const rejectPending = () => {
    if (!pending) return;
    const { reject, timer } = pending;
    pending = null;
    clearTimeout(timer);
    reject(new Error(cancellation));
  };
  const controls = Object.freeze({
    scenario,
    status: () => ({ ...stats, pending: Boolean(pending) }),
    releaseDetection: () => { failDetection = false; },
    finishCancellation: () => {
      if (stats.cancelRequests !== 1 || !pending) throw new Error("QA cancellation must be requested through the rendered control first.");
      rejectPending();
    },
    reset: () => { failDetection = false; rejectPending(); },
  });
  Object.defineProperty(window, slot, { value: controls, configurable: true });
  return (nativeInvoke, command, args) => {
    if (command === "get_toolchain_status" && scenario === "toolchain-detection-error" && failDetection) {
      stats.detectionFaults++;
      return Promise.reject(new Error(detection));
    }
    // Never forward installer commands, even during cleanup or if a scenario fails.
    if (command === "install_git_toolchain" || command === "install_and_enable_lfs") {
      if (scenario !== "toolchain-install-progress" || command !== "install_git_toolchain" || pending || stats.installRequests) {
        return Promise.reject(new Error("QA startup protection: native tool installation is disabled."));
      }
      stats.installRequests++;
      return new Promise((_, reject) => {
        pending = { reject, timer: setTimeout(rejectPending, 60_000) };
      });
    }
    if (command === "cancel_toolchain_install") {
      if (!pending) return Promise.reject(new Error("QA startup protection: no injected installation is pending."));
      stats.cancelRequests++;
      return Promise.resolve();
    }
    if (command === "install_cli_launcher" || command === "uninstall_cli_launcher") {
      return Promise.reject(new Error("QA startup protection: native launcher changes are disabled."));
    }
    return nativeInvoke(command, args);
  };
}

// Vite entry: bunx vite --config scripts/quiet-workspace/startup-profiles.mjs
//   --host 127.0.0.1 --port PORT --strictPort
// Start the test app against that dedicated server (never a shared dev port).
export default async function startupViteConfig(env) {
  if (env.command !== "serve" || !process.env.GITEYE_QA_STARTUP_ROOT) throw new Error("QA startup config requires a disposable startup fixture and dev serve mode.");
  const root = await realpath(process.env.GITEYE_QA_STARTUP_ROOT);
  if (!basename(root).startsWith("giteye-startup-")) throw new Error("Refusing a non-fixture startup directory.");
  const manifest = JSON.parse(await readFile(join(root, fixtureManifest), "utf8"));
  validate(manifest);
  const { loadConfigFromFile, mergeConfig } = await import("vite");
  const rootUrl = new URL("../../", import.meta.url);
  const base = await loadConfigFromFile(env, fileURLToPath(new URL("vite.config.ts", rootUrl)));
  if (!base) throw new Error("Unable to load the normal GitEye Vite development config.");
  const main = fileURLToPath(new URL("src/main.tsx", rootUrl));
  const invokeTrace = fileURLToPath(new URL("src/lib/invoke-trace.ts", rootUrl));
  const density = manifest.profile.endsWith("-compact");
  const lfsPreference = noGitCases.has(manifest.scenario)
    ? 'localStorage.removeItem("giteye:lfs-onboarding-dismissed");'
    : 'localStorage.setItem("giteye:lfs-onboarding-dismissed", "true");';
  return mergeConfig(base.config, {
    // Each server gets a fresh optimizer cache, even on a reused fixture root.
    cacheDir: await mkdtemp(join(root, "vite-cache-")),
    server: { host: "127.0.0.1", strictPort: true },
    plugins: [{
      name: "giteye-isolated-startup-fixture",
      enforce: "pre",
      transform(source, id) {
        const path = id.split("?", 1)[0];
        if (path === main) {
          const render = "ReactDOM.createRoot(";
          if (!source.includes(render)) throw new Error("GitEye startup fixture could not locate the real app entry.");
          return `import { toggleCompactDensity as qaToggleDensity } from "./lib/density";
${source.replace(render, () => `
if ((document.documentElement.dataset.density === "compact") !== ${density}) qaToggleDensity();
${lfsPreference}
${render}`)}`;
        }
        if (path === invokeTrace) {
          const imported = 'import { invoke, type InvokeArgs } from "@tauri-apps/api/core";';
          const call = "invoke<T>(command, args)";
          if (!source.includes(imported) || source.split(call).length !== 3) {
            throw new Error("GitEye QA startup IPC guard must be adapted to the new native invoke call site before use.");
          }
          const parameters = JSON.stringify({ scenario: manifest.scenario, slot: qaSlot, detection: detectionLabel, cancellation: cancellationLabel });
          return source.replace(imported, () => `import { invoke as nativeInvoke, type InvokeArgs } from "@tauri-apps/api/core";
const qaInvoke = (${qaIpcBoundary.toString()})(${parameters});
const invoke: typeof nativeInvoke = ((command: string, args?: InvokeArgs) => qaInvoke(nativeInvoke, command, args)) as typeof nativeInvoke;`);
        }
      },
    }],
  });
}

async function control(ctx, scenario, action = "status") {
  return ctx.evaluate(({ slot, scenario, action }) => {
    const controls = window[slot];
    if (controls?.scenario !== scenario || typeof controls[action] !== "function") {
      throw new Error("Expected the expressly preloaded QA startup fixture; no installer control was used.");
    }
    return controls[action]();
  }, { slot: qaSlot, scenario, action });
}

async function runStartup(ctx, scenario) {
  await control(ctx, scenario.id);
  const appearance = await ctx.evaluate(async () => {
    const saved = await window.__TAURI__.core.invoke("get_app_settings");
    return { theme: saved.theme, cliSetupPrompted: saved.cliSetupPrompted };
  });
  if (appearance.theme !== ctx.profile.split("-")[0] || appearance.cliSetupPrompted !== (scenario.id !== "cli-first-run")) {
    throw new Error("Native startup settings do not match this isolated case/profile.");
  }
}

export const scenarios = applicationScenarios.map((scenario) => {
  if (!startupCases.has(scenario.id)) return scenario;
  const { id } = scenario;
  return {
    ...scenario,
    async run(ctx) {
      await runStartup(ctx, scenario);
      if (id === "toolchain-detection-error") {
        try {
          await scenario.run(ctx);
          await ctx.assert({ selector: `${detectionError} [role="alert"]`, textIncludes: detectionLabel });
          if ((await control(ctx, id)).detectionFaults < 1) throw new Error("QA IPC detection fault was not observed.");
        } finally {
          await control(ctx, id, "releaseDetection");
          if (await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), detectionError)) {
            await ctx.click({ selector: `${detectionError} button:not(:disabled)`, text: "Retry detection" });
            await ctx.assert({ selector: detectionError, count: 0 });
            // Retry must have reached the native detector in this no-Git fixture.
            await ctx.assert({ selector: '[data-testid="toolchain-git"] header', textIncludes: "Required for repository operations" });
          }
        }
        return;
      }
      if (id === "toolchain-install-progress") {
        try {
          await ctx.assert({ selector: `${setup} [data-testid="toolchain-git"] header`, textIncludes: "Required for repository operations" });
          await ctx.click({ selector: `${setup} [data-testid="toolchain-git"] button:not(:disabled)`, text: "Install Git" });
          await scenario.run(ctx);
          if ((await control(ctx, id)).installRequests !== 1) throw new Error("QA IPC pending operation was not observed.");
          await ctx.click({ selector: `${progress} button:not(:disabled)`, text: "Cancel installation" });
          await ctx.assert({ selector: `${progress} [role="status"]`, textIncludes: "Cancellation requested" });
          await control(ctx, id, "finishCancellation");
          await ctx.assert({ selector: progress, count: 0 });
          await ctx.assert({ selector: '[data-testid="toolchain-result"]', textIncludes: cancellationLabel });
          await ctx.assert({ selector: setup, attributes: { "aria-busy": "false" } });
        } finally {
          await control(ctx, id, "reset");
        }
        return;
      }
      await scenario.run(ctx);
      if (id === "cli-first-run") {
        const offer = 'aside[aria-labelledby="cli-setup-offer-title"]';
        await ctx.click({ selector: `${offer} button:not(:disabled)`, text: "Not now" });
        await ctx.assert({ selector: offer, count: 0 });
        await ctx.waitFor(async () => (
          await window.__TAURI__.core.invoke("get_app_settings")
        ).cliSetupPrompted === true);
      }
    },
  };
});

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, parent, scenario, profile, identifier, ...rest] = process.argv.slice(2);
  if (command !== "seed" || !parent || rest.length) {
    throw new Error("Usage: node scripts/quiet-workspace/startup-profiles.mjs seed EXISTING_SCRATCH_PARENT CASE PROFILE dev.giteye.qa.ID");
  }
  console.log(JSON.stringify(await seedStartupProfile(parent, scenario, profile, identifier), null, 2));
}
