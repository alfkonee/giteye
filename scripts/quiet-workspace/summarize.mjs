#!/usr/bin/env node
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const atlas = new URL("../../plans/quiet-workspace/atlas/pages.md", import.meta.url);
const modes = ["light-standard", "light-compact", "dark-standard", "dark-compact"];
const statuses = ["failed", "error", "not-run", "passed"];
const usage = "Usage: node scripts/quiet-workspace/summarize.mjs REPORT_DIR [--json]";

// These cases must prove they reached the startup state, not a similar view
// entered from Settings or an already running workspace. Match visible UI.
const startupAssertions = {
  "repository-hub-empty": ['[aria-labelledby="hub-first-repository-title"] h2', "Bring your first repository into focus"],
  "stale-recents": ["#app-dialog-title", "Remove stale recent repositories?"],
  "cli-first-run": ['aside[aria-labelledby="cli-setup-offer-title"] h2', "Use GitEye from your terminal?"],
  "toolchain-onboarding": ['[data-testid="toolchain-onboarding"] p', "No administrator access."],
  "toolchain-detection-error": ['[data-testid="toolchain-detection-error"] h1', "We couldn't check your Git tools"],
  "toolchain-install-progress": ['[data-testid="toolchain-progress"] button:not(:disabled)', "Cancel installation"],
};
const palette = '[role="dialog"][aria-label="Command palette"]';

function profileWait(item) {
  return item?.kind === "wait" && item.condition === "matchesProfile";
}

function hasScreenEvidence({ id, profile, fixture, assertions }) {
  if (!Array.isArray(assertions)) return false;
  const [theme, density] = profile.split("-");
  const marker = assertions.at(-1);
  if (marker?.kind !== "profile" || marker.theme !== theme || marker.density !== density || !profileWait(assertions.at(-2))) return false;

  const startup = startupAssertions[id];
  let start = 0;
  if (startup) {
    if (fixture !== null || !profileWait(assertions[0])) return false;
    start = 1;
  } else if (fixture !== null) {
    // Do not count profile-switch or repository-open assertions made before
    // the runner finished activating this case's fixture.
    if (typeof fixture !== "string") return false;
    const activation = assertions.findIndex((item) => item?.kind === "fixture" && item.name === fixture);
    if (activation < 0) return false;
    start = activation + 1;
  }
  for (let i = start; i < assertions.length - 2; i++) {
    const item = assertions[i];
    const target = item?.target;
    if (item?.kind !== "assert" || typeof target?.selector !== "string" || !target.selector.trim() || target.count === 0) continue;
    if (startup) {
      if (target.selector === startup[0] && (target.text === startup[1] || target.textIncludes === startup[1])) return true;
    } else if (target.selector !== palette || target.attributes?.["aria-modal"] === "true") {
      // The runner always checks the bare palette when navigating. Its presence
      // alone, a wait marker, or merely dismissing it proves no screen content.
      return true;
    }
  }
  return false;
}

function counts(keys) {
  return Object.fromEntries(keys.map((key) => [key, 0]));
}

async function summarize(dir) {
  const pages = await readFile(atlas, "utf8");
  const ids = Array.from(pages.matchAll(/^- \[[^\n]+?\]\(screens\/([a-z0-9][a-z0-9-]*)\.svg\)/gm), ([, id]) => id);
  if (ids.length !== 105 || new Set(ids).size !== ids.length) throw new Error("atlas");
  const rows = new Map(ids.map((id) => [id, modes.map(() => counts(statuses))]));
  const entries = (await readdir(dir, { withFileTypes: true })).filter((file) => file.isFile() && file.name.endsWith(".json"));
  const issues = counts([
    "unreadableReport", "invalidReport", "inconsistentReport", "sessionError", "cleanupError",
    "invalidCase", "outsideAtlasNotPassed", "caseError", "insufficientEvidence",
  ]);
  let outsideAtlas = 0;
  for (const file of entries) {
    let report;
    try { report = JSON.parse(await readFile(join(dir, file.name), "utf8")); }
    catch { issues.unreadableReport++; continue; }
    if (report?.schemaVersion !== 1 || report.offlineAttested !== true || !Array.isArray(report.cases)) {
      issues.invalidReport++;
      continue;
    }
    if (report.sessionError !== null) issues.sessionError++;
    if (report.cleanupError !== null) issues.cleanupError++;
    if (!Number.isSafeInteger(report.expectedCases) || report.expectedCases < 1 || report.cases.length !== report.expectedCases ||
        report.passed !== (report.sessionError === null && report.cleanupError === null && report.cases.every((entry) => entry?.status === "passed"))) {
      issues.inconsistentReport++;
    }
    for (const entry of report.cases) {
      const mode = modes.indexOf(entry?.profile);
      if (mode < 0 || typeof entry?.id !== "string") {
        issues.invalidCase++;
        continue;
      }
      const attempts = rows.get(entry.id)?.[mode];
      let { status } = entry;
      if (!statuses.includes(status)) {
        status = "error";
        issues.invalidCase++;
      } else if (status === "error" || (status === "passed" && entry.error !== null)) {
        status = "error";
        issues.caseError++;
      } else if (attempts && status === "passed" && !hasScreenEvidence(entry)) {
        status = "error";
        issues.insufficientEvidence++;
      }
      if (attempts) attempts[status]++;
      else {
        outsideAtlas++;
        if (status !== "passed") issues.outsideAtlasNotPassed++;
      }
    }
  }

  const caseTotals = counts([...statuses, "missing"]);
  const screenTotals = counts(["passed", "failed", "error", "incomplete", "not-run"]);
  const screens = ids.map((id) => {
    const cells = rows.get(id).map((attempts) => {
      // A supplied failure or incomplete attempt is never erased by another
      // report's success or by file names, order, or timestamps.
      const status = statuses.find((status) => attempts[status] > 0) ?? "missing";
      caseTotals[status]++;
      return status;
    });
    const status = cells.includes("failed") ? "failed" : cells.includes("error") ? "error"
      : cells.every((status) => status === "passed") ? "passed" : cells.includes("passed") ? "incomplete" : "not-run";
    screenTotals[status]++;
    return { id, status, modes: Object.fromEntries(modes.map((mode, i) => [mode, cells[i]])) };
  });
  return {
    complete: screenTotals.passed === ids.length && Object.values(issues).every((count) => count === 0),
    reports: entries.length, outsideAtlas, caseTotals, screenTotals, issues, screens,
  };
}

function printMatrix(summary) {
  const tally = (group) => Object.entries(group).map(([status, count]) => `${count} ${status}`).join(", ");
  const width = Math.max(...summary.screens.map(({ id }) => id.length));
  const columns = ["Screen".padEnd(width), ...modes.map((mode) => mode.padEnd(15)), "Overall"];
  console.log(columns.join("  "));
  for (const screen of summary.screens) {
    console.log([screen.id.padEnd(width), ...modes.map((mode) => screen.modes[mode].padEnd(15)), screen.status].join("  "));
  }
  console.log(`\nModes: ${tally(summary.caseTotals)}`);
  console.log(`Screens: ${tally(summary.screenTotals)}`);
  console.log(`Reports: ${summary.reports}; cases outside atlas: ${summary.outsideAtlas}`);
  const issues = Object.entries(summary.issues).filter(([, count]) => count > 0);
  if (issues.length) console.log(`Evidence issues: ${tally(Object.fromEntries(issues))}`);
  console.log(summary.complete ? "Complete native matrix." : "Native matrix is not fully verified.");
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === "--help") {
  console.log(usage);
} else {
  const [dir, format] = args;
  if (!dir || dir.startsWith("--") || args.length > 2 || (format !== undefined && format !== "--json")) {
    console.error(usage);
    process.exitCode = 2;
  } else {
    try {
      const summary = await summarize(dir);
      if (format === "--json") console.log(JSON.stringify(summary, null, 2));
      else printMatrix(summary);
      if (!summary.complete) process.exitCode = 1;
    } catch (error) {
      console.error(error.message === "atlas" ? "Expected 105 unique IDs in the atlas page index." : "Could not read the atlas index or report directory.");
      process.exitCode = 2;
    }
  }
}
