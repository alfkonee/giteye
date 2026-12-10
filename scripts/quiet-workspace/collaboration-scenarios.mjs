import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { account, observableAssertions as qa, pullRequests, repository } from "./review-data.mjs";

const provider = 'section[aria-label="Provider connection"]';
const review = 'section[aria-label="Review Studio"]';
const reviewMain = `${review} > main`;
const reviewList = `${review} [aria-label="Pull requests and changed files"]`;
const sections = `${review} nav[aria-label="Pull request sections"]`;
const complete = `${review} [aria-label="Complete pull request"]`;
const appDialog = '[role="dialog"][aria-labelledby="app-dialog-title"]';
const palette = '[role="dialog"][aria-label="Command palette"]';
const transcript = '[aria-label="Operation transcript"]';
const activity = 'aside[aria-label="Activity"]';
const consolePanel = '[aria-label="Command log console"][data-state="open"]';
const trace = '[aria-label="Application trace"]';
const logFixture = "workspaceBranches";

async function paletteCommand(ctx, label) {
  await ctx.openPalette();
  await ctx.fill({ selector: `${palette} input[role="combobox"]` }, label);
  await ctx.click({ selector: `${palette} [role="option"]`, descendantText: label });
  await ctx.assert({ selector: palette, count: 0 });
}

async function button(ctx, root, text) {
  await ctx.click({ selector: `${root} button:not(:disabled)`, text });
}

async function choose(ctx, label, text) {
  await ctx.click({ selector: `button[role="combobox"][aria-label="${label}"]` });
  await ctx.click({ selector: `[role="listbox"][aria-label="${label}"] [role="option"]`, text });
  await ctx.assert({ selector: `button[role="combobox"][aria-label="${label}"]`, text });
}

async function openReview(ctx, index, tab) {
  await ctx.navigate("Review Studio");
  await ctx.click({ selector: `${reviewList} button[aria-pressed]`, descendantText: qa.pullRequests[index] });
  await ctx.assert({ selector: `${reviewMain} header h2`, text: qa.pullRequests[index] });
  await ctx.click({ selector: `${sections} button`, textIncludes: tab });
  await ctx.assert({ selector: `${sections} button[aria-current="page"]`, textIncludes: tab });
}

async function assertPrompt(ctx, title, detail) {
  await ctx.assert({ selector: `${appDialog} h2`, text: title });
  await ctx.assert({ selector: `${appDialog} header p`, textIncludes: detail });
}

async function cancelPrompt(ctx) {
  await button(ctx, appDialog, "Cancel");
  await ctx.assert({ selector: appDialog, count: 0 });
}

async function runObjectCheck(ctx) {
  await ctx.navigate("Diagnostics & Bisect");
  await ctx.click({ selector: 'button[aria-controls="diagnostics-health"]', text: "Repository health" });
  await button(ctx, "#diagnostics-health", "Run fsck");
  await ctx.assert({ selector: "#diagnostics-health span", text: "exit 0" });
}

export const scenarios = [
  {
    id: "collaboration-connect",
    fixture: "review",
    async run(ctx) {
      await ctx.navigate("Connect Provider");
      await ctx.assert({ selector: `${provider} p`, text: `GitHub collaboration is available for ${repository}.` });
      await ctx.assert({ selector: `${provider} p`, textIncludes: `Connected as ${account.login}. 2 open pull requests, 4 checks` });
      for (const label of ["Open Review Studio", "Open CI Status", "Refresh Capability"]) {
        await ctx.assert({ selector: `${provider} button:not(:disabled)`, text: label });
      }
    },
  },
  {
    id: "collaboration-setup",
    fixture: "clean",
    async run(ctx) {
      await ctx.navigate("Connect Provider");
      await ctx.assert({ selector: `${provider} p`, textIncludes: "No GitHub remote was detected" });
      await ctx.assert({ selector: `${provider} code`, text: "gh auth login" });
      await ctx.assert({ selector: `${provider} button`, text: "Open Review Studio", count: 0 });
      await button(ctx, provider, "Check Again");
      await ctx.assert({ selector: `${provider} p`, text: "Provider collaboration is not active for this repository." });
    },
  },
  {
    id: "ci-status",
    fixture: "review",
    async run(ctx) {
      await ctx.navigate("CI Status");
      const pr = pullRequests[1];
      await ctx.click({ selector: '[aria-label="Pull request selection"] button', textIncludes: pr.title });
      await ctx.assert({ selector: "main p", textIncludes: `Detailed workflow checks for PR #${pr.number}` });
      const rows = 'main article:has(button[aria-label^="Open QA "])';
      const filter = { selector: 'input[aria-label="Filter checks"]' };
      await ctx.assert({ selector: rows, count: 2 });
      await choose(ctx, "Filter checks by result", "Failing");
      await ctx.assert({ selector: "main h3", text: "No checks match the filter" });
      await choose(ctx, "Filter checks by result", "Passing");
      await ctx.fill(filter, "Offline CI");
      await ctx.assert({ selector: rows, count: 2 });
      await ctx.fill(filter, qa.checks[0]);
      await ctx.assert({ selector: rows, count: 1 });
      await ctx.assert({ selector: `main article button[aria-label="Open ${qa.checks[0]}"]:not(:disabled)` });
    },
  },
  {
    id: "review-conversation",
    fixture: "review",
    async run(ctx) {
      await openReview(ctx, 0, "Conversations");
      await ctx.assert({ selector: `${reviewMain} article p`, text: qa.conversation });
      await ctx.assert({ selector: `${reviewMain} article p`, text: qa.inlineComment });
      await ctx.assert({ selector: `${review} [aria-label="Pull request metadata"] [title="Synthetic local fixture"]`, text: "offline-qa" });
      await button(ctx, review, "Request review");
      await assertPrompt(ctx, "Request review", "Enter reviewer usernames or teams, comma-separated.");
      await cancelPrompt(ctx);
      await button(ctx, reviewMain, "Approve");
      await assertPrompt(ctx, "Approve pull request", "Add an optional approval note.");
      await cancelPrompt(ctx);
    },
  },
  {
    id: "review-files",
    fixture: "review",
    async run(ctx) {
      await openReview(ctx, 1, "Files Changed");
      const file = qa.files[1];
      const composer = `${review} section[aria-label="Inline review comment"]`;
      const submit = `${composer} button`;
      await ctx.assert({ selector: `${reviewList} button[aria-pressed="true"]`, descendantText: file });
      await ctx.assert({ selector: `${submit}:disabled`, text: "Submit line comment" });
      await ctx.assert({ selector: `${reviewMain} span`, text: "Unified Diff" });
      const addedLine = { selector: `${reviewMain} .giteye-diff-fallback [role="button"]`, descendantText: "+Review is ready after checks pass." };
      await ctx.assert(addedLine);
      await ctx.click(addedLine);
      await ctx.assert({ selector: `${composer} span.font-mono`, text: `${file}:1 RIGHT` });
      const draft = "Offline draft: this change reads clearly.";
      const input = `${composer} textarea`;
      await ctx.fill({ selector: input }, draft);
      await ctx.waitFor(({ input, draft }) => document.querySelector(input)?.value === draft, { input, draft });
      await ctx.assert({ selector: `${submit}:not(:disabled)`, text: "Submit line comment" });
      await button(ctx, composer, "Clear");
      await ctx.assert({ selector: `${submit}:disabled`, text: "Submit line comment" });
    },
  },
  {
    id: "review-checks",
    fixture: "review",
    async run(ctx) {
      await openReview(ctx, 0, "Checks");
      const expansion = `${reviewMain} button[aria-expanded]`;
      const row = `${reviewMain} button[title="${qa.checks[0]}"]:not(:disabled)`;
      await ctx.assert({ selector: expansion, textIncludes: "2 of 2 passing", attributes: { "aria-expanded": "true" } });
      await ctx.assert({ selector: row, textIncludes: "Offline CI" });
      await ctx.click({ selector: expansion });
      await ctx.assert({ selector: row, count: 0 });
      await ctx.click({ selector: expansion });
      await ctx.assert({ selector: row });
    },
  },
  {
    id: "review-stack",
    fixture: "review",
    async run(ctx) {
      await openReview(ctx, 1, "Stack");
      await ctx.assert({ selector: `${reviewMain} section`, text: "All 2 pull requests are approved, clean, and ready to land in order." });
      await button(ctx, reviewMain, "Land stack");
      await assertPrompt(ctx, "Land pull request stack?", "Merge method: squash Delete branches: no Admin bypass: no");
      const dependencyLines = qa.stackOrder.map((number, index) => {
        const pr = pullRequests.find((pr) => pr.number === number);
        return `${index + 1}. #${pr.number} ${pr.headRefName} → ${pr.baseRefName}`;
      });
      await ctx.waitFor(({ dialog, dependencyLines }) => {
        const copy = document.querySelector(`${dialog} header p`)?.textContent ?? "";
        const first = copy.indexOf(dependencyLines[0]);
        return first >= 0 && copy.indexOf(dependencyLines[1]) > first;
      }, { dialog: appDialog, dependencyLines });
      await cancelPrompt(ctx);
    },
  },
  {
    id: "review-complete",
    fixture: "review",
    async run(ctx) {
      await openReview(ctx, 0, "Conversations");
      for (const [method, description] of [["squash", "Squash commits"], ["merge", "Create merge commit"], ["rebase", "Rebase and merge"]]) {
        await button(ctx, complete, method);
        await ctx.assert({ selector: `${complete} button[aria-pressed="true"]`, text: method });
        await ctx.assert({ selector: `${complete} p`, text: description });
      }
      await ctx.assert({ selector: `${complete} label:has(input:checked)`, text: "Delete head branch after merge" });
      await ctx.click({ selector: `${complete} label`, text: "Bypass required checks/reviews with admin override" });
      await ctx.click({ selector: `${complete} label`, text: "Delete head branch after merge" });
      await ctx.assert({ selector: `${complete} label:has(input:checked)`, text: "Bypass required checks/reviews with admin override" });
      await button(ctx, complete, "Complete PR");
      await assertPrompt(ctx, "Complete pull request?", `Complete PR #${pullRequests[0].number} with Rebase and merge? The head branch will be kept. This will ask GitHub to bypass required checks/reviews with --admin.`);
      await cancelPrompt(ctx);
    },
  },
  {
    id: "create-pull-request",
    fixture: "review",
    async run(ctx) {
      await ctx.navigate("Branches");
      const branch = qa.createPreviewBranch;
      const menu = `[role="menu"][aria-label="Branch actions for ${branch}"]`;
      const dialog = '[role="dialog"][aria-labelledby="create-pr-title"]';
      await ctx.click({ selector: `[aria-label="Local branches"] button[aria-label="Actions for ${branch}"]` });
      await ctx.click({ selector: `${menu} [role="menuitem"]:not(:disabled)`, descendantText: "Create pull request…" });
      await ctx.assert({ selector: `${dialog} header p`, text: branch });
      await ctx.assert({ selector: `${dialog} [role="status"]`, text: "No open pull request found for this branch." });
      await ctx.assert({ selector: `${dialog} footer button:disabled`, text: "Create pull request" });
      const fields = {
        [`${dialog} input[placeholder="Default branch"]`]: "main",
        [`${dialog} input[placeholder="Summarize the change"]`]: "QA: draft local review preview",
        [`${dialog} textarea`]: "Prepared offline; do not submit.",
      };
      for (const [selector, value] of Object.entries(fields)) await ctx.fill({ selector }, value);
      await ctx.waitFor((fields) => Object.entries(fields).every(([selector, value]) => document.querySelector(selector)?.value === value), fields);
      await ctx.click({ selector: `${dialog} input[type="checkbox"]` });
      await ctx.assert({ selector: `${dialog} input[type="checkbox"]:checked` });
      await ctx.assert({ selector: `${dialog} button`, text: "Generate with AI" });
      await ctx.assert({ selector: `${dialog} footer button:not(:disabled)`, text: "Create pull request" });
      await button(ctx, dialog, "Cancel");
      await ctx.assert({ selector: dialog, count: 0 });
    },
  },
  {
    id: "application-activity",
    fixture: "clean",
    async run(ctx) {
      await runObjectCheck(ctx);
      await ctx.click({ selector: 'button[aria-label="Toggle Activity"][aria-expanded="false"]' });
      await ctx.assert({ selector: 'button[aria-label="Toggle Activity"]', attributes: { "aria-expanded": "true" } });
      await ctx.assert({ selector: `${activity} article[data-operation-status="success"]`, textIncludes: "Repository object check complete.", min: 1 });
      await ctx.assert({ selector: `${activity} footer p`, textIncludes: "Recent outcomes across repositories." });
      await ctx.click({ selector: `${activity} button[aria-label="Close activity"]` });
      await ctx.assert({ selector: activity, count: 0 });
    },
  },
  {
    id: "operation-transcript",
    fixture: "clean",
    async run(ctx) {
      await runObjectCheck(ctx);
      await paletteCommand(ctx, "Open Operation Transcript");
      const outcomes = `${transcript} article[data-operation-status="success"]`;
      await ctx.assert({ selector: outcomes, textIncludes: "Repository object check complete.", min: 1 });
      await ctx.assert({ selector: `${outcomes} span`, textIncludes: "duration", min: 1 });
      await ctx.assert({ selector: `${transcript} [aria-label="Command output"]`, count: 0 });
      await ctx.click({ selector: `${transcript} button[aria-label="Close operation transcript"]` });
      await ctx.assert({ selector: transcript, count: 0 });
    },
  },
  {
    id: "command-log",
    fixture: logFixture,
    async run(ctx) {
      await ctx.navigate("Remotes");
      const remote = ".local-git-view article.local-git-card";
      const origin = pathToFileURL(join(dirname(ctx.fixtures[logFixture]), "workspace-branches-origin.git")).href;
      await ctx.assert({ selector: remote, count: 1 });
      await ctx.assert({ selector: `${remote} h2`, text: "origin" });
      // Fail closed if someone points the scenario at any other remote.
      await ctx.assert({ selector: `${remote} dl > div:first-child dd`, text: origin });
      await button(ctx, remote, "Fetch");
      await paletteCommand(ctx, "Toggle Command Log Console");
      await choose(ctx, "Filter command log by repository", "workspace-branches");
      const first = `${consolePanel} [aria-label="Git jobs"] button:first-child`;
      await ctx.assert({ selector: first, descendantText: "Fetch remote updates", attributes: { "data-job-status": "succeeded" } });
      await ctx.click({ selector: first });
      await ctx.assert({ selector: first, attributes: { "aria-pressed": "true" } });
      await ctx.assert({ selector: `${consolePanel} main dl`, textIncludes: "git fetch origin" });
      await ctx.assert({ selector: `${consolePanel} main dl`, textIncludes: "exit 0" });
      await ctx.assert({ selector: `${consolePanel} [aria-label="Command output"]` });
      await choose(ctx, "Filter command log by repository", "All repositories");
      await ctx.click({ selector: `${consolePanel} button[title="Close command log"]` });
      await ctx.assert({ selector: consolePanel, count: 0 });
    },
  },
  {
    id: "application-trace",
    fixture: "clean",
    async run(ctx) {
      const title = (label) => `${trace} button[title="${label} recording"]`;
      const close = `${trace} button[aria-label="Close application trace"]`;
      await ctx.key("`", ["Control"]);
      await ctx.assert({ selector: trace });
      const resume = await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), title("Resume"));
      if (resume) await ctx.click({ selector: title("Resume") });
      try {
        await ctx.assert({ selector: title("Pause") });
        await ctx.click({ selector: close });
        await ctx.navigate("Custom Command");
        await ctx.fill({ selector: 'input[aria-label="Git command arguments"]' }, "log -1 --oneline");
        await button(ctx, ".investigation-command-bar", "Run");
        await ctx.assert({ selector: ".investigation-command-output", textIncludes: "[stdout]", min: 1 });
        await ctx.key("`", ["Control"]);
        await ctx.fill({ selector: `${trace} input[aria-label="Filter application traces"]` }, "run_custom_git_command");
        await ctx.assert({ selector: `${trace} button[data-trace-kind="rust"][aria-pressed="true"]`, textIncludes: "succeeded" });
        await ctx.assert({ selector: `${trace} h3`, text: "run_custom_git_command" });
        await ctx.assert({ selector: `${trace} pre`, textIncludes: '"--oneline"' });
        await ctx.assert({ selector: `${trace} button[aria-label="Tracing level"]` });
      } finally {
        if (resume && await ctx.evaluate((selector) => !document.querySelector(selector), trace)) await ctx.key("`", ["Control"]);
        if (resume) await ctx.click({ selector: title("Pause") });
        if (await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), trace)) await ctx.click({ selector: close });
      }
    },
  },
  {
    id: "keyboard-shortcuts",
    fixture: "clean",
    async run(ctx) {
      await paletteCommand(ctx, "Keyboard shortcuts");
      const dialog = '[role="dialog"][aria-label="Keyboard shortcuts"]';
      const row = `${dialog} [data-shortcut="toggle-command-log"]`;
      const binding = `${row} button`;
      await ctx.assert({ selector: binding, text: "Mod+`" });
      await ctx.click({ selector: binding });
      await ctx.assert({ selector: `${dialog} [role="status"]`, text: "Listening for keys · Escape cancels" });
      await ctx.key("Escape");
      await ctx.assert({ selector: binding, text: "Mod+`", attributes: { "aria-pressed": "false" } });
      await ctx.click({ selector: binding });
      try {
        await ctx.key("k", ["Control"]);
        await ctx.assert({ selector: binding, text: "Mod+K" });
        await ctx.assert({ selector: `${row} [role="status"]`, text: "Shared binding" });
      } finally {
        await button(ctx, dialog, "Reset all");
      }
      await ctx.assert({ selector: binding, text: "Mod+`" });
      await ctx.assert({ selector: `${row} [role="status"]`, count: 0 });
      await ctx.click({ selector: `${dialog} button[aria-label="Close shortcuts"]` });
    },
  },
  {
    id: "learning-command-reference",
    fixture: "clean",
    async run(ctx) {
      await ctx.openPalette();
      const reference = `${palette} details[data-scenario="learning-command-reference"]`;
      await ctx.click({ selector: `${reference} summary`, text: "Command reference" });
      for (const category of ["Repositories", "Views", "Commands"]) {
        await ctx.assert({ selector: `${reference}[open] dt`, text: category });
      }
      await ctx.assert({ selector: `${reference}[open] dd`, text: "Move through available results" });
      await ctx.assert({ selector: `${reference}[open] dd`, text: "Run the selected result" });
      await ctx.assert({ selector: `${reference}[open] p`, textIncludes: "This search runs GitEye actions, not shell commands." });
      const input = `${palette} input[role="combobox"]`;
      await ctx.fill({ selector: input }, "branch");
      await ctx.assert({ selector: `${palette} [role="option"][aria-disabled="false"]`, min: 2 });
      const current = await ctx.evaluate((selector) => document.querySelector(selector)?.getAttribute("aria-activedescendant"), input);
      await ctx.key("ArrowDown");
      await ctx.waitFor(({ input, current }) => {
        const next = document.querySelector(input)?.getAttribute("aria-activedescendant");
        return next && next !== current && document.getElementById(next)?.getAttribute("aria-disabled") === "false";
      }, { input, current });
      await ctx.key("Escape");
      await ctx.assert({ selector: palette, count: 0 });
    },
  },
];
