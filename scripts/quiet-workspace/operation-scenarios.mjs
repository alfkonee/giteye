const resolver = '[data-surface="conflict-resolver"]';
const resolverTrigger = 'button[title="Conflict resolver and in-progress operation"]';
const region = '[data-surface="conflict-regions"] [data-conflict-region="1"]';
const status = `${resolver} [data-state="resolution-status"]`;
const footer = `${resolver} footer[aria-label="Save resolution and continue operation"]`;
const ai = '[data-surface="conflict-ai-review"]';
const plan = '[data-surface="rebase-plan"]';
const aiPreview = '[data-surface="ai-context-preview"]';
const aiContextFile = `${aiPreview} details[data-ai-context-path="conflict.txt"]`;
const dialog = '[role="dialog"][aria-labelledby="app-dialog-title"]';
const menu = '[data-testid="commit-actions-menu"]';
const strategy = '[role="combobox"][aria-label="Strategy option"]';
const recovery = '[data-testid="interrupted-job-recovery"]';
const commandLog = '[data-scenario="command-log"][data-state="open"]';

async function choose(ctx, scope, text) {
  await ctx.click({ selector: `${scope} button:not(:disabled)`, text });
}

async function contains(ctx, selector, textIncludes) {
  await ctx.assert({ selector, textIncludes });
}

async function closeResolver(ctx) {
  await choose(ctx, resolver, "Dismiss resolver; preserve drafts");
  await ctx.assert({ selector: resolver, count: 0 });
}

async function openResolver(ctx) {
  await ctx.waitFor(({ resolver, trigger }) => Boolean(document.querySelector(`${resolver}, ${trigger}`)), {
    resolver,
    trigger: resolverTrigger,
  });
  if (!(await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), resolver))) {
    await ctx.click({ selector: resolverTrigger });
  }
  await ctx.assert({ selector: resolver });
}

async function selectConflict(ctx, path) {
  const row = `${resolver} [data-conflict-path=${JSON.stringify(path)}]`;
  await ctx.click({ selector: row });
  await ctx.assert({ selector: row, attributes: { "aria-current": "true" } });
  await ctx.assert({ selector: `${resolver} main h3`, text: path });
}

async function commitMenu(ctx, subject) {
  const row = `[role="row"][aria-label$=${JSON.stringify(`: ${subject}`)}]`;
  await ctx.click({ selector: `${row} [data-testid="commit-actions-trigger"]` });
  await contains(ctx, menu, subject);
}

async function menuItem(ctx, label) {
  await ctx.click({ selector: `${menu} [role="menuitem"]:not(:disabled)`, descendantText: label });
}

async function expectDialog(ctx, title, ...details) {
  await ctx.assert({ selector: `${dialog} h2`, text: title });
  for (const detail of details) {
    await ctx.assert({ selector: `${dialog} #app-dialog-message, ${dialog} pre`, textIncludes: detail, min: 1 });
  }
}

async function cancel(ctx) {
  await choose(ctx, dialog, "Cancel");
  await ctx.assert({ selector: dialog, count: 0 });
}

async function customGit(ctx, command) {
  await ctx.navigate("Custom Command");
  await ctx.fill({ selector: '#repository-git-command' }, command);
  await choose(ctx, ".investigation-command-bar", "Run");
  const result = ".investigation-command-history article:first-of-type";
  await contains(ctx, result, command);
  await contains(ctx, result, "Success");
}

async function prepareConflictContext(ctx) {
  await choose(ctx, ai, "Preview selected file");
  await ctx.waitFor(function conflictContextReady({ ai, detail }) {
    if (document.querySelector(`${detail} summary`)) return true;
    const trigger = [...document.querySelectorAll(`${ai} button`)].find((button) => button.textContent.trim() === "Preview selected file");
    if (trigger?.disabled) return false;
    const errors = Array.from(document.querySelectorAll(`${ai} [role="alert"]`), (node) => node.textContent.trim());
    if (errors.length) throw new Error(`Conflict AI context unavailable: ${errors.join(" / ")}`);
    return false;
  }, { ai, detail: aiContextFile });
  await ctx.assert({ selector: `${aiPreview} details[data-ai-context-path]`, count: 1 });
}

async function openJobLog(ctx, title, line) {
  await choose(ctx, recovery, "Inspect job & logs");
  await ctx.assert({ selector: `${commandLog} [data-job-status="interrupted"][aria-pressed="true"]`, textIncludes: title });
  await contains(ctx, `${commandLog} [aria-label="Command output"] li`, line);
  await ctx.click({ selector: `${commandLog} button[title="Close command log"]` });
  await ctx.assert({ selector: commandLog, count: 0 });
}


export const scenarios = [
  {
    id: "conflict-text",
    fixture: "conflict",
    async run(ctx) {
      await openResolver(ctx);
      await selectConflict(ctx, "conflict.txt");
      await contains(ctx, `${resolver} main pre`, "main change");
      await contains(ctx, `${resolver} main pre`, "feature change");
      await choose(ctx, resolver, "Show base");
      await ctx.assert({ selector: `${resolver} main pre`, text: "base" });
      await ctx.assert({ selector: `${region} button[aria-pressed="true"][aria-label="Go to conflict 1"]` });
      await choose(ctx, region, "Current then incoming");
      await ctx.assert({ selector: `${resolver} [data-conflict-region]`, count: 0 });
      await contains(ctx, `${resolver} main .cm-content`, "main change");
      await contains(ctx, `${resolver} main .cm-content`, "feature change");
      await ctx.assert({ selector: status, text: "Unsaved draft · not written" });
      await ctx.assert({ selector: `${footer} button:not(:disabled)`, text: "Mark resolved" });
      await choose(ctx, resolver, "Revert to worktree");
      await ctx.assert({ selector: region });
      await closeResolver(ctx);
    },
  },
  {
    id: "conflict-ai-context",
    fixture: "conflict",
    async run(ctx) {
      await openResolver(ctx);
      try {
        await selectConflict(ctx, "conflict.txt");
        await prepareConflictContext(ctx);
        await ctx.click({ selector: `${aiContextFile} summary` });
        await ctx.waitFor(function displayedContext(detail) {
          const summary = document.querySelector(`${detail} summary`)?.textContent?.trim();
          const raw = document.querySelector(`${detail}[open] pre`)?.textContent;
          if (!summary || !/^conflict\.txt · \S+ \/ \S+/.test(summary) || !raw) return false;
          const preview = JSON.parse(raw);
          return preview.filePath === "conflict.txt" && preview.current.content.includes("main change") &&
            preview.incoming.content.includes("feature change") && preview.regions.length > 0 &&
            preview.history.length > 0 && preview.history.every((source) => source.maxCommits === 3 && source.maxBytes > 0) &&
            summary.includes("TRUNCATED") === preview.truncated;
        }, aiContextFile);
        await ctx.assert({ selector: `${aiPreview} button:not(:disabled)`, text: "Send reviewed context" });
        await choose(ctx, ai, "Cancel queue");
        await ctx.assert({ selector: aiPreview, count: 0 });
      } finally {
        await closeResolver(ctx);
      }
    },
  },
  {
    id: "conflict-ai-proposal",
    fixture: "conflict",
    async run(ctx) {
      await openResolver(ctx);
      const readCalls = () => ctx.evaluate((path) => {
        const fixture = window.__GITEYE_OFFLINE_PROPOSAL__;
        if (fixture?.repoPath !== path) throw new Error("Refusing provider request: dedicated offline proposal profile is absent");
        return fixture.calls();
      }, ctx.fixtures.conflict);
      try {
        await selectConflict(ctx, "conflict.txt");
        await prepareConflictContext(ctx);
        const before = await readCalls();
        await choose(ctx, aiPreview, "Send reviewed context");
        const proposal = '[data-surface="ai-proposal"]';
        await contains(ctx, proposal, "Retain both edits");
        await contains(ctx, proposal, "Keep the target change first in the single conflicted region");
        await contains(ctx, proposal, "Verify the intended line order before staging");
        await contains(ctx, proposal, "quiet-workspace-offline / qa-proposal · editor draft only");
        await choose(ctx, proposal, "Accept into editor only");
        if (await readCalls() !== before + 1) throw new Error("Expected exactly one offline proposal");
        await ctx.assert({ selector: proposal, count: 0 });
        await ctx.assert({ selector: status, text: "Unsaved draft · not written" });
        await ctx.assert({ selector: region, count: 0 });
        await ctx.waitFor((root) => {
          const lines = [...document.querySelectorAll(`${root} main .cm-content .cm-line`)].map((line) => line.textContent.trim());
          return lines[0] === "main change" && lines[1] === "feature change";
        }, resolver);
        await choose(ctx, resolver, "Revert to worktree");
        await ctx.assert({ selector: region });
      } finally {
        await closeResolver(ctx);
      }
    },
  },
  {
    id: "conflict-submodule",
    fixture: "gitlink",
    async run(ctx) {
      await openResolver(ctx);
      await selectConflict(ctx, "libs/child");
      const pointers = '[data-surface="submodule-resolution"]';
      await contains(ctx, `${pointers} p`, "Relationship:");
      await contains(ctx, `${pointers} p`, "Child worktree has uncommitted changes");
      await ctx.waitFor((selector) => {
        const root = document.querySelector(selector);
        if (!root) return false;
        const ids = Array.from(root.querySelectorAll("section pre"), (element) => element.textContent.trim());
        const head = root.querySelector("p code")?.textContent?.trim();
        return new Set(ids).size === 3 && ids.every((id) => /^[a-f0-9]{40}$/.test(id)) && ids.includes(head);
      }, pointers);
      await choose(ctx, pointers, "Use submodule HEAD");
      await contains(ctx, `${pointers} p[aria-live]`, "Draft choice: Child HEAD");
      await contains(ctx, `${pointers} p[aria-live]`, "Nested files are never changed");
      await ctx.assert({ selector: `${footer} button:disabled`, text: "Save Draft" });
      await ctx.assert({ selector: `${footer} button:not(:disabled)`, text: "Mark resolved" });
      await closeResolver(ctx);
    },
  },
  {
    id: "conflict-nontext",
    fixture: "merge",
    async run(ctx) {
      await openResolver(ctx);
      await selectConflict(ctx, "binary.bin");
      await contains(ctx, '[data-surface="nontext-resolution"]', "binary content cannot be edited safely as text");
      const whole = '[aria-label="Whole-file draft choices"]';
      for (const text of ["Use current file", "Use incoming file", "Keep worktree result", "Delete result"]) {
        await ctx.assert({ selector: `${whole} button:not(:disabled)`, text });
      }
      await ctx.assert({ selector: `${ai} button:disabled`, text: "Preview selected file" });
      await selectConflict(ctx, "delete.txt");
      await ctx.assert({ selector: `${whole} button:not(:disabled)`, text: "Use incoming file" });
      await ctx.assert({ selector: `${ai} button:disabled`, text: "Preview selected file" });
      await choose(ctx, whole, "Use current deletion");
      await contains(ctx, '[data-surface="deletion-draft"]', "The worktree is unchanged until Save Draft or Mark resolved");
      await choose(ctx, whole, "Revert to worktree");
      await closeResolver(ctx);
    },
  },
  {
    id: "conflict-external-change",
    fixture: "squash",
    async run(ctx) {
      await openResolver(ctx);
      await selectConflict(ctx, "conflict.txt");
      await choose(ctx, region, "Current then incoming");
      await ctx.assert({ selector: status, text: "Unsaved draft · not written" });
      await closeResolver(ctx);
      const reconcile = '[data-surface="external-reconciliation"]';
      try {
        // The Git command surface changes only the fixture's worktree, not the unmerged index.
        await customGit(ctx, "checkout --theirs -- conflict.txt");
        await ctx.navigate("History");
        await openResolver(ctx);
        await selectConflict(ctx, "conflict.txt");
        await contains(ctx, reconcile, "Both versions are preserved");
        await ctx.assert({ selector: `${footer} button:disabled`, text: "Save Draft" });
        await ctx.assert({ selector: `${footer} button:disabled`, text: "Mark resolved" });
        await choose(ctx, reconcile, "Compare external vs draft");
        const diff = '[data-surface="resolution-diff"]';
        await ctx.assert({ selector: `${diff} h4`, text: "External version → retained draft" });
        await ctx.waitFor(function externalPatchShowsBothVersions(selector) {
          const host = document.querySelector(selector);
          const patch = host?.querySelector("diffs-container")?.shadowRoot;
          const added = [...(patch?.querySelectorAll('[data-line][data-line-type="change-addition"]') ?? [])];
          const context = [...(patch?.querySelectorAll('[data-line][data-line-type="context"]') ?? [])];
          if (added.some((row) => row.textContent.includes("current change")) &&
            context.some((row) => row.textContent.includes("incoming change"))) return true;
          const fallback = host?.querySelector(".giteye-diff-fallback");
          return Boolean(fallback?.textContent.includes("+current change") && fallback.textContent.includes(" incoming change"));
        }, diff);
        await ctx.waitFor(function draftStillContainsBothSides(selector) {
          const lines = [...document.querySelectorAll(`${selector} main .cm-content .cm-line`)].map((line) => line.textContent.trim());
          return lines[0] === "current change" && lines[1] === "incoming change";
        }, resolver);
        await choose(ctx, reconcile, "Keep draft / allow overwrite");
        await expectDialog(ctx, "Keep draft for deliberate overwrite?", "Nothing is overwritten until");
        await choose(ctx, dialog, "Continue");
        await ctx.assert({ selector: reconcile, count: 0 });
        await ctx.assert({ selector: status, text: "Unsaved draft · not written" });
        await choose(ctx, resolver, "Revert to worktree");
        await ctx.assert({ selector: status, text: "Worktree version · not resolved" });
      } finally {
        if (await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), resolver)) {
          await closeResolver(ctx);
        }
        await customGit(ctx, "checkout --conflict=merge -- conflict.txt");
        await ctx.navigate("History");
        await openResolver(ctx);
        await selectConflict(ctx, "conflict.txt");
        await ctx.assert({ selector: region });
        await closeResolver(ctx);
      }
    },
  },
  {
    id: "advanced-merge",
    fixture: "worktree",
    async run(ctx) {
      await ctx.navigate("History");
      await ctx.click({ selector: 'button[title="Merge and rebase controls"]' });
      const merge = '[data-testid="integrate-panel"] [aria-label="Merge options"]';
      await ctx.fill({ selector: '#integrate-merge-source' }, "feature/worktree");
      const noFf = `${merge} div > label:first-child input[type="checkbox"]`;
      await ctx.click({ selector: `${noFf}:not(:disabled)` });
      await ctx.assert({ selector: `${noFf}:checked` });
      await ctx.assert({ selector: `${merge} input[type="checkbox"]:disabled` });
      await ctx.click({ selector: strategy });
      await ctx.click({ selector: '[role="listbox"][aria-label="Strategy option"] [role="option"]', text: "Prefer theirs (-X theirs)" });
      await ctx.assert({ selector: '[aria-label="Recorded resolutions"] button[aria-label="Reuse recorded conflict resolutions"][aria-pressed]:not(:disabled)' });
      await choose(ctx, merge, "Review merge");
      await expectDialog(ctx, "Merge branch?", 'Merge "feature/worktree" into "main" using --no-ff -X theirs', "working tree must be clean");
      await cancel(ctx);
      await ctx.click({ selector: 'button[title="Close panel"]' });
    },
  },
  {
    id: "advanced-rebase",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("History");
      await ctx.click({ selector: 'button[title="Merge and rebase controls"]' });
      const rebase = '[data-testid="integrate-panel"] [aria-label="Rebase options"]';
      await ctx.fill({ selector: '[data-testid="integrate-rebase-branch"]' }, "main");
      await ctx.fill({ selector: '[data-testid="integrate-rebase-upstream"]' }, "origin/main");
      await ctx.fill({ selector: '#integrate-rebase-onto' }, "feature/side-lane");
      await ctx.assert({ selector: `${rebase} input[type="checkbox"]:checked` });
      await choose(ctx, rebase, "Preview rebase");
      await expectDialog(ctx, "Rebase branch?", "Rebase main onto --onto feature/side-lane origin/main?", "Commits to replay (2):", "Local-only work 1", "Local-only work 2", "ORIG_HEAD/reflog");
      await cancel(ctx);
      await ctx.click({ selector: 'button[title="Close panel"]' });
    },
  },
  {
    id: "interactive-rebase-plan",
    fixture: "interactiveRebaseRemainingTodo",
    async run(ctx) {
      await openResolver(ctx);
      await ctx.click({ selector: `${plan} summary` });
      await ctx.assert({ selector: `${plan}[open] [data-rebase-row="1"][data-rebase-completed="true"]` });
      await ctx.assert({ selector: `${plan} [data-rebase-row="1"] button:disabled`, count: 2 });
      await contains(ctx, `${plan} [data-rebase-row="2"][data-rebase-completed="false"]`, "Review rebase step 2");
      await contains(ctx, `${plan} [data-rebase-row="4"]`, "fixup! Review rebase step 2");
      await choose(ctx, plan, "Autosquash");
      await ctx.assert({ selector: `${plan} [data-rebase-row="3"] [role="combobox"][aria-label="Action for fixup! Review rebase step 2"]`, text: "fixup" });
      await ctx.click({ selector: `${plan} button[aria-label="Move Review rebase step 3 up"]:not(:disabled)` });
      await contains(ctx, `${plan} [data-rebase-row="3"]`, "Review rebase step 3");
      await ctx.click({ selector: `${plan} button[aria-label="Move Review rebase step 3 up"]:not(:disabled)` });
      await contains(ctx, `${plan} [data-rebase-row="2"]`, "Review rebase step 3");
      await contains(ctx, `${plan} summary`, "unsaved draft");
      await choose(ctx, plan, "Apply plan");
      await expectDialog(ctx, "Apply rebase plan?", "Review rebase step 2", "Review rebase step 3", "→ 1. pick");
      await cancel(ctx);
      await choose(ctx, plan, "Revert draft");
      await contains(ctx, `${plan} [data-rebase-row="2"]`, "Review rebase step 2");
      await ctx.assert({ selector: `${plan} button:disabled`, text: "Apply plan" });
      await choose(ctx, plan, "Add exec");
      await expectDialog(ctx, "Add exec step", "when you Continue");
      await ctx.assert({ selector: `${dialog} button:disabled`, text: "Add to draft" });
      await ctx.fill({ selector: `${dialog} input` }, "git --version");
      await choose(ctx, dialog, "Add to draft");
      await contains(ctx, `${plan} [data-rebase-row="5"]`, "git --version");
      await choose(ctx, plan, "Add break");
      await contains(ctx, `${plan} [data-rebase-row="6"]`, "break");
      const execRow = `${plan} [data-rebase-row="5"]`;
      await ctx.click({ selector: `${execRow} button[aria-label="Edit exec step 5"]` });
      await expectDialog(ctx, "Edit exec step", "when you Continue");
      await ctx.waitFor((selector) => document.querySelector(selector)?.value === "git --version", `${dialog} input`);
      await ctx.fill({ selector: `${dialog} input` }, "git status --short");
      await cancel(ctx);
      await contains(ctx, execRow, "git --version");
      await ctx.click({ selector: `${execRow} button[aria-label="Edit exec step 5"]` });
      await ctx.fill({ selector: `${dialog} input` }, "   ");
      await ctx.assert({ selector: `${dialog} button:disabled`, text: "Update draft" });
      await ctx.fill({ selector: `${dialog} input` }, "printf 'a  b # literal'   ");
      await choose(ctx, dialog, "Update draft");
      await contains(ctx, execRow, "printf 'a  b # literal'");
      await contains(ctx, `${plan} [data-rebase-row="6"]`, "break");
      // A completed row precedes the draft, so displayed and draft indexes differ.
      await ctx.click({ selector: `${execRow} button[aria-label="Remove exec step 5"]` });
      await contains(ctx, `${plan} [data-rebase-row="5"]`, "break");
      await ctx.assert({ selector: `${plan} [data-rebase-row="6"]`, count: 0 });
      await contains(ctx, `${plan} [data-rebase-row="2"]`, "Review rebase step 2");
      await contains(ctx, `${plan} [data-rebase-row="3"]`, "Review rebase step 3");
      await contains(ctx, `${plan} [data-rebase-row="4"]`, "fixup! Review rebase step 2");
      await choose(ctx, plan, "Add exec");
      await ctx.fill({ selector: `${dialog} input` }, "git --version");
      await choose(ctx, dialog, "Add to draft");
      await ctx.click({ selector: `${plan} [data-rebase-row="5"] button[aria-label="Remove break step 5"]` });
      await contains(ctx, `${plan} [data-rebase-row="5"]`, "git --version");
      await ctx.assert({ selector: `${plan} [data-rebase-row="6"]`, count: 0 });
      await ctx.assert({ selector: `${plan} [data-rebase-row="2"] button[aria-label^="Remove"]`, count: 0 });
      await choose(ctx, plan, "Apply plan");
      await expectDialog(ctx, "Apply rebase plan?", "exec runs commands");
      await cancel(ctx);
      await choose(ctx, plan, "Revert draft");
      await ctx.assert({ selector: `${plan} [data-rebase-row="5"]`, count: 0 });
      await closeResolver(ctx);
    },
  },
  {
    id: "history-operation-entry",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("History");
      await commitMenu(ctx, "Local-only work 2");
      for (const text of ["Cherry-pick", "Revert", "Reset current branch: soft", "Reset current branch: mixed", "Reset current branch: hard", "Amend HEAD"]) {
        await ctx.assert({ selector: `${menu} [role="menuitem"]:not(:disabled)`, descendantText: text });
      }
      await ctx.evaluate((selector) => {
        document.querySelector(selector)?.parentElement?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      }, menu);
      await ctx.assert({ selector: menu, count: 0 });
      await commitMenu(ctx, "Upstream-only work 3");
      for (const text of ["Merge origin/main into main", "Rebase main onto origin/main", "Go to main tip", "Go to origin/main tip", "Go to merge base"]) {
        await ctx.assert({ selector: `${menu} [role="menuitem"]:not(:disabled)`, descendantText: text });
      }
      await menuItem(ctx, "Advanced merge & rebase with origin/main");
      await contains(ctx, '[data-testid="integrate-panel"]', "Prefilled from origin/main");
      await ctx.click({ selector: 'button[title="Close panel"]' });
    },
  },
  {
    id: "reset-preview",
    fixture: "dirty",
    async run(ctx) {
      await ctx.navigate("History");
      const modes = {
        soft: "Moves HEAD only. Index and working tree contents stay as-is.",
        mixed: "Moves HEAD and resets the index. Working tree file contents stay as-is.",
        hard: "HARD RESET WILL DISCARD tracked working tree and index changes",
      };
      for (const [mode, effect] of Object.entries(modes)) {
        await commitMenu(ctx, "Initial commit");
        await menuItem(ctx, `Reset current branch: ${mode}`);
        try {
          await expectDialog(ctx, `Reset --${mode}?`, effect, "Target:", "Initial commit", "Files changed by the reset target (1)", "D src.js", "reflog/ORIG_HEAD");
        } finally {
          await cancel(ctx);
        }
      }
    },
  },
  {
    id: "recovery-center",
    fixture: "reflogDangling",
    async run(ctx) {
      await ctx.openPalette();
      const palette = '[role="dialog"][aria-label="Command palette"]';
      await ctx.fill({ selector: `${palette} [role="combobox"]` }, "Recovery center");
      await ctx.click({ selector: `${palette} [role="option"]`, descendantText: "Recovery center" });
      const center = '[data-testid="recovery-center"]';
      try {
        const reflog = `${center} [data-recovery-selector="HEAD@{1}"]`;
        await contains(ctx, reflog, "Recoverable reflog-only work");
        await ctx.assert({ selector: `${reflog} button:not(:disabled)`, text: "Checkout" });
        await choose(ctx, reflog, "Checkout");
        try {
          await expectDialog(ctx, "Check out recorded commit?", "HEAD@{1}", "may detach HEAD", "working tree must be clean");
        } finally {
          await cancel(ctx);
        }
        const lostHash = await ctx.waitFor(function danglingCandidate(selector) {
          const row = [...document.querySelectorAll(`${selector} [data-recovery-hash]`)]
            .find((item) => item.querySelector("p")?.textContent.trim() === "Dangling QA recovery candidate");
          return row?.getAttribute("data-recovery-hash") ?? false;
        }, center);
        const lost = `${center} [data-recovery-hash="${lostHash}"]`;
        await choose(ctx, lost, "Create branch");
        try {
          await expectDialog(ctx, "Create recovery branch?", lostHash, "Your current branch and working tree will not change.");
        } finally {
          await cancel(ctx);
        }
      } finally {
        await ctx.click({ selector: `${center} button[aria-label="Close recovery center"]` });
      }
    },
  },
  {
    id: "commit-apply-reverse",
    fixture: "worktree",
    async run(ctx) {
      await ctx.navigate("History");
      await commitMenu(ctx, "Add feature base");
      await menuItem(ctx, "Cherry-pick");
      await expectDialog(ctx, "Cherry-pick commit?", "applies the commit as a new commit", "must be clean", "abort the partial cherry-pick");
      await cancel(ctx);
      await commitMenu(ctx, "Add feature base");
      await menuItem(ctx, "Revert");
      await expectDialog(ctx, "Revert commit?", "creates a new commit that reverses that commit", "does not rewrite existing history", "must be clean", "abort the partial revert");
      await cancel(ctx);
    },
  },
  {
    id: "amend-head-preview",
    fixture: "stagedUnstaged",
    async run(ctx) {
      await ctx.navigate("History");
      await commitMenu(ctx, "Add same-file fixture");
      await menuItem(ctx, "Amend HEAD");
      await expectDialog(ctx, "Amend HEAD", "Enter the new amended commit message");
      await ctx.waitFor((selector) => document.querySelector(`${selector} input`)?.value === "Add same-file fixture", dialog);
      await ctx.fill({ selector: `${dialog} input` }, "Refine same-file fixture message");
      await choose(ctx, dialog, "Continue");
      await expectDialog(ctx, "Amend HEAD?", "rewrites the current branch tip", "Amended message: Refine same-file fixture message", "Staged files included (1)", "same-file.txt");
      await cancel(ctx);
    },
  },
  {
    id: "operation-continue",
    fixture: "resolvedMergeReady",
    async run(ctx) {
      await openResolver(ctx);
      await contains(ctx, `${resolver} main`, "No unresolved files. Review the result and continue when ready.");
      await ctx.assert({ selector: `${footer} button:not(:disabled)`, text: "Continue merge" });
      await choose(ctx, footer, "Abort…");
      await expectDialog(ctx, "Abort operation?", "restores its pre-operation state", "discards resolved edits");
      await cancel(ctx);
      await closeResolver(ctx);
      await ctx.navigate("Changes");
      const staged = '.giteye-working-files:has(button[aria-label$=" Staged"])';
      const unstaged = '.giteye-working-files:has(button[aria-label$=" Unstaged"])';
      for (const side of [staged, unstaged]) {
        const expand = `${side} button[aria-label^="Expand "]`;
        if (await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), expand)) {
          await ctx.click({ selector: expand });
        }
      }
      await ctx.assert({ selector: `${staged} .giteye-file-row[role="button"]`, descendantText: "fixture.txt" });
      await ctx.assert({ selector: `${unstaged} .giteye-file-row[role="button"]`, descendantText: "fixture.txt", count: 0 });
      await ctx.activateFixture("interactiveRebaseRemainingTodo");
      await openResolver(ctx);
      await ctx.assert({ selector: `${footer} button:not(:disabled)`, text: "Continue rebase" });
      await choose(ctx, footer, "Skip commit…");
      await expectDialog(ctx, "Skip commit?", "Its changes will not be applied", "ORIG_HEAD/reflog");
      await cancel(ctx);
      await closeResolver(ctx);
    },
  },
  {
    id: "interrupted-operation",
    fixture: "clean",
    async run(ctx) {
      await contains(ctx, recovery, "QA interrupted fetch");
      await contains(ctx, recovery, "No resumable Git operation is currently present");
      for (const text of ["Continue", "Abort operation"]) {
        await ctx.assert({ selector: `${recovery} button:disabled`, text });
      }
      await openJobLog(ctx, "QA interrupted fetch", "QA captured before restart");
    },
  },
  {
    id: "interrupted-operation-recovery",
    fixture: "resolvedMergeReady",
    async run(ctx) {
      await openResolver(ctx);
      await closeResolver(ctx);
      await contains(ctx, recovery, "QA interrupted merge");
      await contains(ctx, recovery, "Git reports a merge in progress");
      await openJobLog(ctx, "QA interrupted merge", "QA merge paused before recording a commit");
      await ctx.assert({ selector: `${recovery} button:not(:disabled)`, text: "Continue" });
      await choose(ctx, recovery, "Abort operation");
      await contains(ctx, `${recovery} [role="status"]`, "Git will undo the in-progress operation");
      await ctx.assert({ selector: `${recovery} button:not(:disabled)`, text: "Confirm abort" });
      await choose(ctx, recovery, "Keep operation");
      await ctx.assert({ selector: `${recovery} button`, text: "Confirm abort", count: 0 });
      await ctx.assert({ selector: `${recovery} button:not(:disabled)`, text: "Dismiss after inspection" });
    },
  },
];
