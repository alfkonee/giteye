// CLI and persistent runner adapter. The SDK session belongs to this adapter alone.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const allowedTools = new Set([
  "ipc_get_backend_state",
  "manage_window",
  "webview_dom_snapshot",
  "webview_execute_js",
  "webview_find_element",
  "webview_interact",
  "webview_keyboard",
  "webview_screenshot",
  "webview_wait_for",
]);
const windowActions = new Set(["list", "info", "resize"]);

function asPort(value) {
  if (typeof value === "string" && !/^\d+$/.test(value)) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

function isLocalAppUrl(value) {
  if (typeof value !== "string") return false;
  const url = new URL(value);
  if (url.protocol === "tauri:") return url.hostname === "localhost";
  return ["http:", "https:"].includes(url.protocol) && ["localhost", "127.0.0.1", "[::1]", "tauri.localhost"].includes(url.hostname);
}

async function readRequest() {
  process.stdin.setEncoding("utf8");
  let text = "";
  for await (const chunk of process.stdin) {
    text += chunk;
    if (text.length > 1024 * 1024) throw new Error("MCP request exceeds 1 MiB.");
  }
  return JSON.parse(text);
}

function validateRequest(tool, args) {
  if (!allowedTools.has(tool)) throw new Error("MCP tool is not allowed by this transport.");
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Expected a JSON arguments object.");
  if (tool === "manage_window" && !windowActions.has(args.action)) {
    throw new Error("Only window list, info, and resize are supported.");
  }
  if (tool === "webview_screenshot" && (args.filePath !== undefined || args.allowScreenCapture)) {
    throw new Error("Screenshots must return inline webview content without an OS capture prompt.");
  }
}

async function loadTools(packagePath) {
  const manifest = JSON.parse(await readFile(resolve(packagePath, "package.json"), "utf8"));
  const entry = manifest.exports?.["."]?.import;
  if (manifest.name !== "@hypothesi/tauri-mcp-server" || typeof entry !== "string" || !entry.startsWith("./")) {
    throw new Error("GITEYE_TAURI_MCP_PACKAGE must point to the installed @hypothesi/tauri-mcp-server package directory.");
  }
  const { TOOLS } = await import(pathToFileURL(resolve(packagePath, entry)).href);
  return new Map(TOOLS.map((tool) => [tool.name, tool]));
}

let tools;
let connected;

async function dispatch(tool, args) {
  validateRequest(tool, args);
  const host = process.env.GITEYE_TAURI_MCP_HOST ?? "localhost";
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error("The Tauri bridge host must be localhost or 127.0.0.1.");
  const requestedId = args.appIdentifier;
  const port = asPort(process.env.GITEYE_TAURI_MCP_PORT ?? requestedId);
  if (!port) throw new Error("Select an explicit local bridge port with GITEYE_TAURI_MCP_PORT or arguments.appIdentifier.");
  const requestedPort = asPort(requestedId);
  if (requestedId !== undefined && (requestedPort !== null ? requestedPort !== port : typeof requestedId !== "string" || !requestedId.trim() || /^\d+$/.test(requestedId))) {
    throw new Error("arguments.appIdentifier must match the selected port or name an exact app bundle ID.");
  }
  const packagePath = process.env.GITEYE_TAURI_MCP_PACKAGE;
  if (!packagePath) throw new Error("Set GITEYE_TAURI_MCP_PACKAGE to the installed Tauri MCP package directory.");
  tools ??= await loadTools(packagePath);
  const session = tools.get("driver_session");
  const target = tools.get(tool);
  if (!session || !target) throw new Error("The installed Tauri MCP package does not expose the requested tool.");

  const appIdentifier = requestedPort !== null || requestedId === undefined ? port : requestedId;
  const executesScenario = tool === "webview_execute_js";
  if (executesScenario && (process.env.GITEYE_TAURI_MCP_ISOLATED !== "1" ||
      typeof appIdentifier !== "string" || typeof args.windowId !== "string" || !args.windowId.trim())) {
    throw new Error("Scenario JavaScript requires an attested isolated app (GITEYE_TAURI_MCP_ISOLATED=1), exact bundle ID, and explicit windowId.");
  }
  const targetedArgs = target.schema.parse({ ...args, appIdentifier });
  if (targetedArgs.appIdentifier !== appIdentifier || (args.windowId !== undefined && targetedArgs.windowId !== args.windowId)) {
    throw new Error("The installed tool cannot preserve the requested app or window target.");
  }

  if (connected) {
    if (connected.host !== host || connected.port !== port || connected.packagePath !== packagePath ||
        (typeof appIdentifier === "string" && connected.identifier !== appIdentifier)) {
      throw new Error("The persistent transport cannot change its app target.");
    }
  } else {
    await session.handler({ action: "start", host, port });
    // The SDK can auto-discover another bridge when its start target fails.
    // Never dispatch a caller tool unless status proves the exact requested endpoint.
    const status = JSON.parse(await session.handler({ action: "status" }));
    if (!status.connected || status.host !== host || status.port !== port ||
        (typeof appIdentifier === "string" && status.identifier !== appIdentifier)) {
      throw new Error(`The SDK did not connect to the selected Tauri app at ${host}:${port}.`);
    }
    connected = { host, port, identifier: status.identifier, cwd: status.cwd, packagePath };
  }
  if (typeof appIdentifier === "string" && tool !== "ipc_get_backend_state") {
    // The SDK reconnects sockets internally. Do not rely on cached session
    // metadata alone if the process behind the selected port has changed.
    const backend = tools.get("ipc_get_backend_state");
    if (!backend) throw new Error("The installed package cannot verify the live app identity.");
    const state = JSON.parse(await backend.handler({ appIdentifier }));
    if (state.app?.identifier !== appIdentifier || (connected.cwd && state.cwd !== connected.cwd)) {
      throw new Error("The app behind the selected Tauri port has changed.");
    }
  }
  if (args.windowId !== undefined && !(tool === "manage_window" && args.action === "list")) {
    const windowsTool = tools.get("manage_window");
    if (!windowsTool) throw new Error("The installed package cannot verify the requested window.");
    const { windows } = JSON.parse(await windowsTool.handler({ action: "list", appIdentifier }));
    const window = windows.find((entry) => entry.label === args.windowId);
    if (!window || (executesScenario && !isLocalAppUrl(window.url))) {
      throw new Error(`The requested ${executesScenario ? "local " : ""}window is not available: ${args.windowId}`);
    }
  }
  const result = await target.handler(targetedArgs);
  if (executesScenario && (typeof result !== "string" || result.startsWith("⚠️ ") ||
      !result.endsWith(`\n\n[Executed in window: ${args.windowId}]`))) {
    throw new Error("The SDK did not confirm execution in the requested scenario window.");
  }
  const content = typeof result === "string" ? [{ type: "text", text: result }] : Array.isArray(result) ? result : [result];
  return { content };
}

async function disconnect() {
  // Close both the active client and its discovery socket in this private SDK instance.
  await tools?.get("driver_session")?.handler({ action: "stop" });
}

function errorText(error) {
  return error instanceof Error ? error.message : String(error);
}

let worker;
let pending;
let stopping;
let closed = false;

function finish(error, result) {
  const current = pending;
  pending = undefined;
  if (!current) return;
  current.signal?.removeEventListener("abort", current.abort);
  if (error) current.reject(error);
  else current.resolve(result);
}

function terminate(error) {
  closed = true;
  if (!stopping && worker) stopping = worker.terminate().then(() => undefined);
  finish(error);
  return stopping;
}

function startWorker() {
  const instance = new Worker(new URL(import.meta.url), { workerData: { quietWorkspaceTransport: true } });
  instance.on("message", ({ result, error }) => finish(error === undefined ? undefined : new Error(error), result));
  instance.once("error", (error) => { closed = true; finish(error); });
  instance.once("exit", (code) => {
    worker = undefined;
    closed = true;
    finish(new Error(`The Tauri transport worker exited (${code}).`));
  });
  return instance;
}

export async function request(tool, args, signal) {
  if (closed) throw new Error("The Tauri transport is closed.");
  if (pending) throw new Error("The Tauri transport accepts only one request at a time.");
  if (signal?.aborted) {
    terminate(signal.reason);
    signal.throwIfAborted();
  }
  validateRequest(tool, args);
  worker ??= startWorker();
  return new Promise((resolve, reject) => {
    // The SDK has no AbortSignal and can retry commands internally. Killing this
    // private worker prevents retries or later sends after the caller times out.
    const abort = () => terminate(signal.reason ?? new Error("Tauri request aborted."));
    pending = { resolve, reject, signal, abort };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      worker.postMessage({ tool, args });
    } catch (error) {
      terminate(error);
    }
  });
}

export async function close() {
  await terminate(new Error("The Tauri transport was closed during a request."));
}

if (!isMainThread && workerData?.quietWorkspaceTransport === true) {
  parentPort.on("message", async ({ tool, args }) => {
    try {
      parentPort.postMessage({ result: await dispatch(tool, args) });
    } catch (error) {
      parentPort.postMessage({ error: errorText(error) });
    }
  });
} else if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { tool, arguments: args } = await readRequest();
    let result;
    try {
      result = await dispatch(tool, args);
    } finally {
      await disconnect();
    }
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.exitCode = 1;
    process.stdout.write(`${JSON.stringify({ isError: true, content: [{ type: "text", text: errorText(error) }] })}\n`);
  }
}
