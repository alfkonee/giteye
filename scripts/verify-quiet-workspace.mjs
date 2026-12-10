#!/usr/bin/env node
// The explicit MCP adapter module owns one isolated loopback connection.
import { lstat, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { scenarios as initialScenarios } from "./quiet-workspace/scenarios.mjs";

const HELP = `Usage: bun scripts/verify-quiet-workspace.mjs [options]
  --transport-module PATH   Required adapter ESM; see protocol below
  --app-identifier ID       Required isolated Tauri bundle ID (never a default)
  --port PORT               Required loopback MCP bridge port
  --fixture-root PATH       Isolated, already seeded root (required with fixtures)
  --fixture NAME=PATH       Repeatable; initial scenarios use divergedTracking
  --scenario ID[,ID]        Repeatable; defaults to all registered scenarios
  --profile MODE[,MODE]     light-standard, light-compact, dark-standard,
                            dark-compact; defaults to all four
  --module PATH             Repeatable trusted add-on ESM exporting scenarios
  --timeout MS              Per condition/close deadline (default 10000, max 60000)
  --case-timeout MS         Per-case deadline (default 120000, max 600000)
  --report PATH             Also write the final JSON report to this path
  --isolated-session        Acknowledge a disposable app identity/data directory
  --offline                 Acknowledge app + adapter launched without external
                            network access (e.g. an OS sandbox with loopback)
  --list                    Print registered IDs without connecting
  --help                    Show this contract

Launch the real Tauri app separately, against the Vite dev server, with
withGlobalTauri enabled. Run against a stable source tree (no live edits).
The runner never builds, seeds, starts the app, installs packages, or contacts providers.
Use a disposable app configuration/data directory and an offline environment;
--offline is an operator attestation, NOT a network sandbox implementation.

Adapter exports request(tool, args, signal) -> native MCP result
{\"content\":[...],\"isError\"?:true}, and close() -> Promise<void>.
Example tool: webview_execute_js
Args: {appIdentifier:"dev.giteye.qa",windowId:"main",script:"...",timeout:7000}.
Keyboard requests use webview_keyboard with
{appIdentifier,windowId,action:\"press\",key,modifiers}. The runner sets
GITEYE_TAURI_MCP_HOST=127.0.0.1, GITEYE_TAURI_MCP_PORT=--port, and
GITEYE_TAURI_MCP_ISOLATED=1 after attestation. The adapter must check the exact
bundle ID before dispatch, honor cancellation, and close only its connection.

Add-on API: export scenarios=[{id,fixture:"name",async run(ctx){...}}].
Normal profile setup saves the requested theme to the disposable app settings.
Use fixture:null to skip repository activation; profileSetup:"preconfigured"
skips profile setup and overlay cleanup but still asserts actual theme and
density. Use these for individually launched startup-gated states. Dismiss
any scenario dialogs after checking them; no generic confirmation or restore is performed.
ctx: click(target), fill(target,text), assert(target), key(key,modifiers=[]),
evaluate(fn,arg), waitFor(fn,arg), navigate(label), openPalette(),
activateFixture(name="default"), profile, fixtures (frozen name/path map).
Targets: {selector,text?,textIncludes?,descendantText?,attributes?,count?,min?}.
Selectors default to exactly ONE visible match; ambiguity fails immediately.
count/min explicitly permit multi-element assertions, never ambiguous actions.
text is normalized exact element text; descendantText is exact text on a child.
Browser functions are serialized with toString and one JSON arg: NO closures,
imports, Node globals, or ctx inside callbacks. waitFor retries confirmed falsy
results; it passes true as the second argument on the final attempt so the
callback can report a specific mismatch. Exceptions and transport errors are
never retried. No production test hook or mock view is installed.
`;
const ALL_PROFILES = ["light-standard", "light-compact", "dark-standard", "dark-compact"];
const TOOLS = {
  js: "webview_execute_js",
  keyboard: "webview_keyboard",
};
const BROWSER_RESULT = "GITEYE_QUIET_WORKSPACE_RESULT:";
const BROWSER_CALL_TIMEOUT = 7000;
// Allow time for SDK identity/window checks outside the browser execution.
const TRANSPORT_CALL_TIMEOUT = 10000;

function parseArgs(argv) {
  const options = { modules: [], scenarios: [], profiles: [], fixtures: {}, timeout: 10000, caseTimeout: 120000 };
  const valueFlags = new Set(["transport-module", "app-identifier", "port", "fixture-root", "fixture", "scenario", "profile", "module", "timeout", "case-timeout", "report"]);
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (["--help", "--list", "--offline", "--isolated-session"].includes(flag)) {
      options[flag.slice(2)] = true;
      continue;
    }
    if (!flag.startsWith("--") || !valueFlags.has(flag.slice(2))) throw new Error(`Unknown option: ${flag}`);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${flag}`);
    if (flag === "--module") options.modules.push(value);
    else if (flag === "--scenario") options.scenarios.push(...value.split(","));
    else if (flag === "--profile") options.profiles.push(...value.split(","));
    else if (flag === "--fixture") {
      const split = value.indexOf("=");
      const name = value.slice(0, split);
      if (split < 1 || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) || Object.hasOwn(options.fixtures, name)) throw new Error(`Invalid or duplicate fixture: ${value}`);
      Object.defineProperty(options.fixtures, name, { value: value.slice(split + 1), enumerable: true });
    } else options[flag.slice(2)] = value;
  }
  options.timeout = Number(options.timeout);
  options.caseTimeout = Number(options["case-timeout"] ?? options.caseTimeout);
  if (!Number.isInteger(options.timeout) || options.timeout < 100 || options.timeout > 60000) throw new Error("--timeout must be 100..60000 ms");
  if (!Number.isInteger(options.caseTimeout) || options.caseTimeout < options.timeout || options.caseTimeout > 600000) throw new Error("--case-timeout must be >= timeout and <= 600000 ms");
  return options;
}

function requestTransport(adapter, onFailure) {
  let pending = false;
  let failure;
  return async (tool, args, signal, readResult, describeFailure) => {
    signal.throwIfAborted();
    if (failure) throw failure;
    if (pending) throw new Error("MCP requests must be awaited serially");
    pending = true;
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(TRANSPORT_CALL_TIMEOUT)]);
    let abort;
    try {
      const deadline = new Promise((_, reject) => {
        abort = () => reject(requestSignal.reason);
        requestSignal.addEventListener("abort", abort, { once: true });
      });
      requestSignal.throwIfAborted();
      const result = await Promise.race([deadline, adapter.request(tool, args, requestSignal)]);
      if (!Array.isArray(result?.content)) throw new Error("Expected native MCP result with content array");
      if (result.isError) throw new Error(result.content.filter((item) => item.type === "text").map((item) => item.text).join("\n") || "MCP tool failed");
      return readResult ? readResult(result) : result;
    } catch (error) {
      const cause = error instanceof Error ? error : new Error(String(error));
      failure = describeFailure ? describeFailure(cause) : cause;
      onFailure(failure);
      throw failure;
    } finally {
      requestSignal.removeEventListener("abort", abort);
      pending = false;
    }
  };
}

// This function is serialized into the REAL app. Keep it closure-free.
function domOperation({ operation, target, value }, lastAttempt) {
  const normalize = (text) => (text ?? "").replace(/\s+/g, " ").trim();
  const visible = (el) => {
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0;
  };
  const matches = [...document.querySelectorAll(target.selector)].filter((el) => visible(el)
    && (target.text === undefined || normalize(el.textContent) === normalize(target.text))
    && (target.textIncludes === undefined || normalize(el.textContent).includes(normalize(target.textIncludes)))
    && (target.descendantText === undefined || [...el.querySelectorAll("*")].some((child) => normalize(child.textContent) === normalize(target.descendantText))));
  const explicitCount = target.count !== undefined || target.min !== undefined;
  const mismatch = (reason) => {
    if (lastAttempt) throw new Error(`${operation}: ${reason}; ${matches.length} visible match(es) for ${JSON.stringify(target)}`);
    return false;
  };
  if ((operation !== "assert" || !explicitCount) && matches.length > 1) {
    throw new Error(`${operation}: expected a unique target; ${matches.length} visible matches for ${JSON.stringify(target)}`);
  }
  if (operation === "assert") {
    if (target.count !== undefined && matches.length !== target.count) return mismatch(`expected exactly ${target.count}`);
    if (target.min !== undefined && matches.length < target.min) return mismatch(`expected at least ${target.min}`);
    if (!explicitCount && matches.length !== 1) return mismatch("expected a unique target");
    return matches.every((el) => Object.entries(target.attributes ?? {}).every(([name, expected]) => el.getAttribute(name) === expected)) || mismatch("matching element has unexpected attributes");
  }
  if (matches.length === 0) return mismatch("expected a unique action target");
  const el = matches[0];
  if (el.disabled || el.getAttribute("aria-disabled") === "true") return mismatch("unique action target is disabled");
  if (operation === "click") el.click();
  else if (operation === "fill") {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) throw new Error("fill requires an input/textarea");
    el.focus();
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  } else throw new Error(`Unknown DOM operation: ${operation}`);
  return true;
}

// Resolve the exact import specifiers Vite sent to the app, including its
// version/HMR query strings. Importing a guessed /src URL can evaluate a second
// Zustand store. Fetch only the running app's own transformed module edges.
async function resolveSetupModules() {
  const entry = [...document.querySelectorAll('script[type="module"][src]')]
    .find((script) => new URL(script.src).pathname.endsWith("/src/main.tsx"));
  if (!entry) throw new Error("Workspace setup requires GitEye running from Vite");
  const importsOf = async (url) => {
    if (url.origin !== location.origin || !["http:", "https:"].includes(url.protocol)) {
      throw new Error(`Expected a same-origin Vite module: ${url.href}`);
    }
    const response = await fetch(url, { redirect: "error" });
    if (!response.ok) throw new Error(`Cannot read Vite module ${url.pathname}: HTTP ${response.status}`);
    return [...(await response.text()).matchAll(/\b(?:from|import)\s*["']([^"'\n]+)["']/g)]
      .map((match) => new URL(match[1], url))
      .filter((dependency) => dependency.origin === location.origin);
  };
  const dependency = (imports, path) => {
    const urls = [...new Set(imports.filter((url) => path.test(url.pathname)).map((url) => url.href))];
    if (urls.length !== 1) throw new Error(`Expected one running Vite import for ${path}, found ${urls.length}`);
    return new URL(urls[0]);
  };
  const app = await importsOf(dependency(await importsOf(new URL(entry.src)), /\/app\/App\.tsx$/));
  const providers = await importsOf(dependency(app, /\/app\/providers\.tsx$/));
  const settings = await importsOf(dependency(providers, /\/lib\/app-settings-sync\.tsx$/));
  const palette = await importsOf(dependency(providers, /\/CommandPalette\.tsx$/));
  return {
    store: dependency(app, /\/stores\/app-store\.ts$/).href,
    density: dependency(app, /\/lib\/density\.ts$/).href,
    settingsApi: dependency(settings, /\/lib\/tauri-api\.ts$/).href,
    views: dependency(palette, /\/lib\/view-registry\.tsx$/).href,
    git: dependency(providers, /\/lib\/git-data\.ts$/).href,
    reactQuery: dependency(providers, /\/(?:@tanstack_react-query\.js|@tanstack\/react-query\/build\/[^/]+\/index\.js)$/).href,
  };
}

async function workspaceSetup({ modules, action, value, overlays }) {
  const { useAppStore } = await import(modules.store);
  const state = useAppStore.getState();
  if (action !== "settings-ready" && action !== "activation-status") {
    const blocking = [...document.querySelectorAll(overlays)].find((el) =>
      el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible");
    if (blocking) throw new Error(`Cannot ${action} through an open overlay: ${blocking.getAttribute("aria-label") ?? blocking.getAttribute("role") ?? blocking.tagName}`);
  }
  if (action === "profile") {
    const { theme, density } = value;
    // setTheme updates the store immediately, but AppSettingsSync saves later.
    // Persist first so a preference reload cannot restore the previous theme.
    const { gitApi } = await import(modules.settingsApi);
    const persisted = await gitApi.getAppSettings();
    if (persisted.theme !== theme) await gitApi.saveAppSettings({ ...persisted, theme });
    if (useAppStore.getState().theme !== theme) state.setTheme(theme);
    if (document.documentElement.dataset.density !== density) {
      const { toggleCompactDensity } = await import(modules.density);
      toggleCompactDensity();
    }
    return;
  }
  if (action === "navigate") {
    if (value === "Repo Hub" || value === "Settings") {
      state.setGlobalView(value === "Repo Hub" ? "repo-hub" : "settings");
      return;
    }
    const { viewDefinitions } = await import(modules.views);
    const view = viewDefinitions.find((definition) => definition.label === value);
    if (!view) throw new Error(`Unknown workspace view: ${value}`);
    if (!state.activeRepoPath || state.route.area !== "repository") {
      throw new Error(`Cannot open ${value} without an active repository`);
    }
    state.setActiveView(view.id);
    return;
  }
  if (action !== "settings-ready" && action !== "activate" && action !== "activation-status") {
    throw new Error(`Unknown setup action: ${action}`);
  }

  // Providers creates the QueryClient inside React, not as a module singleton.
  // Read the mounted provider's client so the normal open mutation primes the
  // real snapshot cache and refreshes the Hub's existing repository queries.
  const { QueryClientProvider } = await import(modules.reactQuery);
  const chrome = document.querySelector("#root header.giteye-window-chrome");
  const fiberKey = chrome && Object.keys(chrome).find((key) => key.startsWith("__reactFiber$"));
  let provider = fiberKey && chrome[fiberKey];
  while (provider && provider.type !== QueryClientProvider) provider = provider.return;
  const client = provider?.memoizedProps.client;
  if (!client) throw new Error("Cannot locate the mounted GitEye QueryClientProvider");
  if (action === "settings-ready") {
    // A rejected read leaves the app on its defaults, per AppSettingsSync.
    const settings = client.getQueryState(["app-settings"]);
    return settings?.status === "error" || (settings?.status === "success" && settings.data.theme === state.theme);
  }

  const cache = client.getMutationCache();
  const mutationKey = ["quiet-workspace", "fixture-open"];
  const fixtureOpen = { mutationKey, exact: true };
  if (action === "activation-status") {
    const mutation = cache.find({ ...fixtureOpen, predicate: (entry) => entry.mutationId === value.id });
    if (!mutation || mutation.state.variables !== value.path) {
      return { error: "The original fixture-open mutation is no longer tracked" };
    }
    const { status, error } = mutation.state;
    if (status === "error") return { error: error?.message ?? String(error) };
    return status === "success" ? { done: true } : false;
  }

  const pending = cache.find({ ...fixtureOpen, status: "pending" });
  if (pending) {
    if (pending.state.variables !== value) throw new Error(`Cannot activate ${value} while opening ${pending.state.variables}`);
    return { id: pending.mutationId, path: value };
  }

  const { gitKeys, gitMutations } = await import(modules.git);
  if (state.route.area === "repository" && state.activeRepoPath === value &&
    client.getQueryData(gitKeys.repositorySnapshot(value))?.repositoryInfo.path === value) return;
  const open = gitMutations.openRepository(client, (path) => {
    if (path !== value) throw new Error(`Fixture is not the opened repository root: ${value} -> ${path}`);
    state.setActiveRepoPath(path);
  });
  const mutation = cache.build(client, { ...open, mutationKey });
  // Keep the native roundtrip out of the MCP request. React Query records the
  // rejection after running the real error callbacks; activation-status reads it.
  void mutation.execute(value).catch(() => {});
  return { id: mutation.mutationId, path: value };
}

const modalSelector = '[role="dialog"][aria-modal="true"], [role="alertdialog"], dialog[open]';
const transientPanelSelector = '[aria-label="Command log console"][aria-hidden="false"], [aria-label="Application trace"], [aria-label="Operation transcript"], aside[aria-label="Activity"]';
const overlaySelector = `${modalSelector}, [role="menu"], ${transientPanelSelector}`;

function renderedRoute(label) {
  const visible = (el) => el?.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  if (label === "Repo Hub") {
    const heading = document.querySelector("main .giteye-repository-hub h1");
    return visible(heading) && heading.textContent.trim() === "Your repositories";
  }
  if (label === "Settings") return visible(document.querySelector('main [data-testid="settings"]'));
  // The active view's status-bar label is rendered even when the responsive
  // layout hides it or the corresponding sidebar group is collapsed.
  return visible(document.querySelector('[aria-label="Repository navigation"]')) &&
    document.querySelector(".giteye-workspace-paper .giteye-statusbar > span:last-child")?.textContent.trim() === label;
}

function workspaceReady() {
  return [...document.querySelectorAll('[aria-label="Global navigation"], [aria-label="Repository navigation"]')]
    .some((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible");
}

function context(options, transport, fixtures, profile, evidence, signal, runtime) {
  const callBrowser = async (fn, arg, wait) => {
    signal.throwIfAborted();
    if (typeof fn !== "function") throw new Error("Expected a self-contained browser function");
    const deadline = performance.now() + options.timeout;
    const source = fn.toString();
    const argument = JSON.stringify(arg);
    const describe = `${fn.name || "anonymous"}: ${argument}`;
    let last = false;
    while (true) {
      const script = `(async()=>{const wrap=(payload)=>${JSON.stringify(BROWSER_RESULT)}+JSON.stringify(payload);try {
        const fn = (${source});
        const value = await fn(${argument}, ${last});
        return wrap({ok:true,value:${wait ? "value || false" : "value ?? null"}});
      } catch(error) { return wrap({ok:false,error:String(error),stack:error?.stack}); }})()`;
      const result = await transport(TOOLS.js, {
        script, timeout: BROWSER_CALL_TIMEOUT, appIdentifier: options["app-identifier"], windowId: "main",
      }, signal, readBrowserResult, (error) =>
        new Error(`${error.message} (${describe}; last=${last})\n${source}`, { cause: error }));
      if (!result.ok) {
        const message = `${result.error} (${describe})`;
        throw new Error(result.stack ? `${message}\n${result.stack}` : message);
      }
      if (!wait || result.value !== false) return result.value;
      if (last) throw new Error(`Timed out waiting for browser condition (${describe})${fn.name ? "" : `\n${source}`}`);
      // Only a confirmed miss can be polled again. A pending probe always
      // gets the full transport allowance, including the final diagnostic.
      const remaining = deadline - performance.now();
      if (remaining > 0) await delay(Math.min(50, Math.ceil(remaining)), undefined, { signal });
      last = performance.now() >= deadline;
    }
  };
  const evaluate = (fn, arg = null) => callBrowser(fn, arg, false);
  const waitFor = async (fn, arg = null) => {
    const result = await callBrowser(fn, arg, true);
    evidence.push({ kind: "wait", condition: fn.name || "anonymous" });
    return result;
  };
  const assert = async (target) => {
    await callBrowser(domOperation, { operation: "assert", target }, true);
    evidence.push({ kind: "assert", target });
  };
  const click = async (target) => {
    await callBrowser(domOperation, { operation: "click", target }, true);
  };
  const fill = async (target, text) => {
    await callBrowser(domOperation, { operation: "fill", target, value: text }, true);
  };
  const key = async (key, modifiers = []) => {
    await transport(TOOLS.keyboard, { action: "press", key, modifiers, appIdentifier: options["app-identifier"], windowId: "main" }, signal);
  };
  const dialog = '[role="dialog"][aria-label="Command palette"]';
  const openPalette = async () => {
    const alreadyOpen = await evaluate((selector) => !!document.querySelector(selector), dialog);
    if (!alreadyOpen) await click({ selector: 'button[aria-label="Search commands"]' });
    await assert({ selector: dialog });
  };
  const setup = async (action, value = null, wait = false) => {
    runtime.modules ??= await evaluate(resolveSetupModules);
    return (wait ? waitFor : evaluate)(workspaceSetup, { modules: runtime.modules, action, value, overlays: overlaySelector });
  };
  const navigate = async (label) => {
    await setup("navigate", label);
    await waitFor(renderedRoute, label);
  };
  const finishFixtureOpen = async () => {
    const activation = runtime.pendingFixture;
    if (!activation) return;
    const result = await setup("activation-status", activation, true);
    runtime.pendingFixture = null;
    if (Object.hasOwn(result, "error")) throw new Error(`Could not open fixture ${activation.path}: ${result.error}`);
  };
  const activateFixture = async (name = "default") => {
    if (!Object.hasOwn(fixtures, name)) throw new Error(`Missing fixture: ${name}`);
    const path = fixtures[name];
    const git = await lstat(resolve(path, ".git"));
    if (!git.isDirectory() && !git.isFile()) throw new Error(`Fixture must be a Git worktree root: ${path}`);
    await finishFixtureOpen();
    runtime.pendingFixture = await setup("activate", path);
    await finishFixtureOpen();
    await waitFor(activeFixture, path);
    evidence.push({ kind: "fixture", name, path: fixtures[name] });
    return fixtures[name];
  };
  return { ctx: { evaluate, waitFor, assert, click, fill, key, openPalette, navigate, activateFixture, profile, fixtures }, setup, finishFixtureOpen };
}

function activeFixture(path) {
  const visible = (el) => el?.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  if (!visible(document.querySelector('[aria-label="Repository navigation"]')) ||
      !visible(document.querySelector('.giteye-workspace-paper .giteye-statusbar span[data-tone="success"], .giteye-workspace-paper .giteye-statusbar span[data-tone="warning"]'))) return false;
  const dock = document.querySelector('[aria-label="Open repositories"] button[aria-current="page"]');
  const workspace = document.querySelector('[aria-label="Active workspace"]');
  if (visible(dock) && dock.title?.includes(` · ${path} · `)) return true;
  return visible(workspace) && [workspace.title, workspace.textContent?.trim()].some((label) => label === path || label?.endsWith(` · ${path}`));
}

function readBrowserResult(reply) {
  const payloads = reply.content.filter((item) => item.type === "text").flatMap((item) => findBrowserPayloads(item.text, BROWSER_RESULT));
  if (payloads.length !== 1) throw new Error(`Expected one actual browser result, got ${payloads.length}`);
  const result = payloads[0];
  if (!(result?.ok === true && Object.hasOwn(result, "value")) &&
      !(result?.ok === false && typeof result.error === "string")) {
    throw new Error("Invalid browser result envelope");
  }
  return result;
}

function findBrowserPayloads(value, marker) {
  if (Array.isArray(value)) return value.flatMap((item) => findBrowserPayloads(item, marker));
  if (value && typeof value === "object") return Object.values(value).flatMap((item) => findBrowserPayloads(item, marker));
  if (typeof value !== "string") return [];
  const text = value.replace(/\n\n\[Executed in window: main\]\s*$/, "").trim();
  if (text.startsWith(marker)) return [JSON.parse(text.slice(marker.length))];
  if (text.startsWith("{") || text.startsWith("[") || text.startsWith('"')) {
    let decoded;
    try { decoded = JSON.parse(text); }
    catch { return []; }
    return findBrowserPayloads(decoded, marker);
  }
  return [];
}

async function assertProfile(ctx) {
  const [theme, density] = ctx.profile.split("-");
  await ctx.waitFor(matchesProfile, { theme, density });
}

function matchesProfile({ theme, density }) {
  return document.documentElement.dataset.theme === theme && document.documentElement.dataset.density === density;
}

async function applyProfile(ctx, setup) {
  const [theme, density] = ctx.profile.split("-");
  await setup("profile", { theme, density });
  await assertProfile(ctx);
}

async function dismissPreviousCase(ctx) {
  // Never confirm an operation or accept a default. Some dialogs have no
  // cancel button but handle a real Escape; leave unknown dialogs alone if
  // neither cancellation route works.
  const remaining = ({ attemptDismiss, modals, panels }) => {
    const visible = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
    const dialogs = [...document.querySelectorAll(modals)].filter(visible);
    const menus = [...document.querySelectorAll('[role="menu"]')].filter(visible);
    const transient = [...document.querySelectorAll(panels)].filter(visible);
    const surface = dialogs.length === 1 && !menus.length ? dialogs[0] :
      !dialogs.length && !menus.length ? transient[0] : undefined;
    if (attemptDismiss && surface) {
      const safeLabels = ["Keep entries", "Cancel", "Keep editing", "Go back", "Close", "Close dialog",
        "Close recovery center", "Dismiss resolver; preserve drafts", "Close command log", "Close application trace",
        "Close operation transcript", "Close activity"];
      const buttons = [...surface.querySelectorAll("button:not(:disabled):not([aria-disabled=true])")].filter(visible);
      for (const label of safeLabels) {
        const matches = buttons.filter((button) =>
          (button.getAttribute("aria-label") || button.getAttribute("title") || button.textContent.trim()) === label);
        if (matches.length === 1) {
          matches[0].click();
          return "dismissed";
        }
      }
    }
    return dialogs.length || menus.length || transient.length ? "escape" : "clear";
  };
  const surfaces = { modals: modalSelector, panels: transientPanelSelector };
  for (let layer = 0; layer < 6; layer++) {
    const outcome = await ctx.evaluate(remaining, { ...surfaces, attemptDismiss: true });
    if (outcome === "clear") return;
    if (outcome === "escape") await ctx.key("Escape");
  }
  if (await ctx.evaluate(remaining, surfaces) !== "clear") throw new Error("Workspace has an overlay that could not be dismissed safely");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { console.log(HELP); return; }
  const registered = [...initialScenarios];
  for (const modulePath of options.modules) {
    const extra = await import(pathToFileURL(resolve(modulePath)).href);
    if (!Array.isArray(extra.scenarios)) throw new Error(`Module must export scenarios array: ${modulePath}`);
    registered.push(...extra.scenarios);
  }
  const byId = new Map();
  for (const scenario of registered) {
    if (!scenario || typeof scenario.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(scenario.id) || typeof scenario.run !== "function" || !(typeof scenario.fixture === "string" || scenario.fixture === null) || !(scenario.profileSetup === undefined || scenario.profileSetup === "preconfigured")) {
      throw new Error("Invalid scenario: requires id, fixture (name or null), run(ctx), and optional profileSetup:'preconfigured'");
    }
    if (byId.has(scenario.id)) throw new Error(`Duplicate scenario ID: ${scenario.id}`);
    byId.set(scenario.id, scenario);
  }
  const ids = options.scenarios.length ? options.scenarios : [...byId.keys()];
  const profiles = options.profiles.length ? options.profiles : ALL_PROFILES;
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error("Scenario selection must be nonempty and unique");
  for (const id of ids) if (!byId.has(id)) throw new Error(`Unknown scenario ID: ${id}`);
  if (new Set(profiles).size !== profiles.length) throw new Error("Duplicate profiles");
  for (const profile of profiles) if (!ALL_PROFILES.includes(profile)) throw new Error(`Unknown profile: ${profile}`);
  if (options.list) { console.log(JSON.stringify(ids, null, 2)); return; }
  if (!options["isolated-session"] || !options.offline) throw new Error("Require --isolated-session and --offline; never target the user's app/data or a network-enabled process");
  if (!/^[a-zA-Z][a-zA-Z0-9-]*(?:\.[a-zA-Z0-9-]+)+$/.test(options["app-identifier"] ?? "") || options["app-identifier"] === "com.giteye.app") throw new Error("Require an isolated --app-identifier bundle ID, not the default GitEye app or a port");
  const port = Number(options.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Require explicit --port (1024..65535)");
  if (!options["transport-module"]) throw new Error("Require explicit --transport-module");
  const hasFixtures = Object.keys(options.fixtures).length > 0;
  if ((options["fixture-root"] || hasFixtures) && !isAbsolute(options["fixture-root"] ?? "")) throw new Error("Require absolute --fixture-root with --fixture");
  const root = options["fixture-root"] ? await realpath(options["fixture-root"]) : null;
  const fixtures = {};
  for (const [name, path] of Object.entries(options.fixtures)) {
    if (!isAbsolute(path)) throw new Error(`Fixture ${name} must be absolute`);
    const canonical = await realpath(path);
    const child = relative(root, canonical);
    if (!child || child === ".." || child.startsWith(`..${sep}`) || isAbsolute(child)) throw new Error(`Fixture ${name} must be strictly inside fixture root`);
    Object.defineProperty(fixtures, name, { value: canonical, enumerable: true });
  }
  Object.freeze(fixtures);
  for (const id of ids) {
    const { fixture } = byId.get(id);
    if (fixture !== null && !Object.hasOwn(fixtures, fixture)) throw new Error(`Scenario ${id} requires --fixture ${fixture}=PATH`);
  }
  process.env.GITEYE_TAURI_MCP_HOST = "127.0.0.1";
  process.env.GITEYE_TAURI_MCP_PORT = String(port);
  process.env.GITEYE_TAURI_MCP_ISOLATED = "1";
  const report = { schemaVersion: 1, appIdentifier: options["app-identifier"], port, fixtureRoot: root, offlineAttested: true, startedAt: new Date().toISOString(), cases: [], sessionError: null, cleanupError: null };
  const sessionFailure = (error) => { report.sessionError ??= String(error.stack || error); };
  const adapter = await import(pathToFileURL(resolve(options["transport-module"])).href);
  if (typeof adapter.request !== "function" || typeof adapter.close !== "function") throw new Error("Transport module must export request(tool,args,signal) and close()");
  const transport = requestTransport(adapter, sessionFailure);
  const runtime = {};
  try {
    const { ctx: probe } = context(options, transport, fixtures, profiles[0], [], new AbortController().signal, runtime);
    await probe.waitFor(() => !!window.__TAURI_INTERNALS__ && !!document.querySelector("#root")?.firstElementChild);
  } catch (error) { sessionFailure(error); }
  for (const profile of profiles) for (const id of ids) {
    const scenario = byId.get(id);
    if (report.sessionError) {
      report.cases.push({ id, profile, fixture: scenario.fixture, status: "not-run", durationMs: null, assertions: [], error: "Shared setup or Tauri transport failed; see sessionError" });
      continue;
    }
    const began = Date.now();
    const entry = { id, profile, fixture: scenario.fixture, status: "failed", durationMs: 0, assertions: [], error: null };
    const controller = new AbortController();
    let timer;
    try {
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`Case deadline exceeded (${options.caseTimeout} ms)`);
          controller.abort(error);
          reject(error);
        }, options.caseTimeout);
      });
      const { ctx, setup, finishFixtureOpen } = context(options, transport, fixtures, profile, entry.assertions, controller.signal, runtime);
      await Promise.race([deadline, (async () => {
        // A timed-out case can leave a native open running. Let it finish before
        // changing routes or starting a different fixture in this case.
        await finishFixtureOpen();
        if (scenario.profileSetup === "preconfigured") await assertProfile(ctx);
        else {
          await ctx.waitFor(workspaceReady);
          if (!runtime.settingsReady) {
            await setup("settings-ready", null, true);
            runtime.settingsReady = true;
          }
          await dismissPreviousCase(ctx);
          await applyProfile(ctx, setup);
        }
        if (scenario.fixture !== null) await ctx.activateFixture(scenario.fixture);
        await scenario.run(ctx);
        await assertProfile(ctx);
      })()]);
      const [theme, density] = profile.split("-");
      entry.assertions.push({ kind: "profile", theme, density });
      entry.status = "passed";
    } catch (error) { entry.error = String(error.stack || error); }
    finally { clearTimeout(timer); entry.durationMs = Date.now() - began; }
    report.cases.push(entry);
    console.error(`${entry.status.toUpperCase()} ${id} [${profile}] ${entry.durationMs}ms${entry.error ? `: ${entry.error.split("\n")[0]}` : ""}`);
  }
  let cleanupTimer;
  try {
    const deadline = new Promise((_, reject) => {
      cleanupTimer = setTimeout(() => reject(new Error("Transport close deadline exceeded")), options.timeout);
    });
    await Promise.race([deadline, adapter.close()]);
  } catch (error) { report.cleanupError = String(error.stack || error); }
  finally { clearTimeout(cleanupTimer); }
  report.finishedAt = new Date().toISOString();
  report.expectedCases = ids.length * profiles.length;
  report.passed = !report.sessionError && !report.cleanupError && report.cases.length === report.expectedCases && report.cases.every((entry) => entry.status === "passed");
  const output = JSON.stringify(report, null, 2) + "\n";
  if (options.report) await writeFile(resolve(options.report), output);
  process.stdout.write(output);
  if (!report.passed) process.exitCode = 1;
}

main().catch((error) => { console.error(String(error.stack || error)); process.exitCode = 1; });
