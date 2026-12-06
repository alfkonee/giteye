const history = '[data-scenario="history"]';
const graphRow = (subject) => `${history} [role="row"][aria-label$=": ${subject}"]`;
const fileList = (side) => `.giteye-working-files:has(button[aria-label$=" ${side}"])`;
const fileRow = (path, side) => `.giteye-file-row[aria-label="${path}, ${side}"]`;
const localBranch = (ref) => `[aria-label="Local branches"] article[aria-label="${ref}"]`;
const branchMenu = (ref) => `[role="menu"][aria-label="Branch actions for ${ref}"]`;
const dialog = (id) => `[role="dialog"][aria-labelledby="${id}-title"]`;
const prompt = dialog("app-dialog");
const promptMessage = `${prompt} #app-dialog-message`;
const inspector = ".giteye-commit-inspector";
const comparison = ".giteye-compare-inspector";

const button = (ctx, scope, text) => ctx.click({ selector: `${scope} button`, text });
const checkButton = (ctx, scope, text) => ctx.assert({ selector: `${scope} button:not(:disabled)`, text });
const cancel = (ctx, selector) => button(ctx, selector, "Cancel");

async function assertReadOnlyPatch(ctx, scope) {
  for (const text of ["Patch hunks", "Stage", "Unstage", "Discard"]) {
    await ctx.assert({ selector: `${scope} button`, text, count: 0 });
  }
}

async function contextMenu(ctx, selector) {
  await ctx.assert({ selector });
  // The ref is already rendered. Don't scroll before dispatching: ref menus
  // dismiss on scroll, and an isolated WebKit window may not deliver frames.
  await ctx.evaluate((target) => {
    const element = document.querySelector(target);
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent("contextmenu", {
      bubbles: true, cancelable: true, button: 2, clientX: rect.left + 4, clientY: rect.top + 4,
    }));
  }, selector);
}

async function dismissNarrowInspector(ctx, label) {
  const scope = `section[aria-label="${label}"]`;
  if (await ctx.evaluate((selector) => Boolean(document.querySelector(selector)), scope)) {
    await button(ctx, scope, label === "History detail" ? "Back to History" : "Back to files");
  }
}

async function useList(ctx, side) {
  await ctx.click({ selector: `${fileList(side)} [role="tab"]`, text: "List" });
}

async function openBranchMenu(ctx, ref) {
  await ctx.click({ selector: `${localBranch(ref)} button[aria-label="Actions for ${ref}"]` });
}

async function acceptPushDestination(ctx, target) {
  await ctx.assert({ selector: `${prompt} h2`, text: "Choose push remote" });
  await ctx.waitFor((selector) => document.querySelector(selector)?.value === "origin", `${prompt} input`);
  await button(ctx, prompt, "Continue");
  await ctx.assert({ selector: `${prompt} h2`, text: "Choose remote branch" });
  await ctx.waitFor(({ selector, value }) => document.querySelector(selector)?.value === value, {
    selector: `${prompt} input`, value: target,
  });
  await button(ctx, prompt, "Continue");
}

async function changeDiffMode(ctx, desired) {
  await ctx.navigate("Settings");
  await ctx.click({ selector: '#settings-tab-appearance[role="tab"]' });
  const cards = '[data-settings-section="appearance"] [aria-label="Default diff mode"] button';
  const selected = `${cards}[aria-pressed="true"]`;
  await ctx.assert({ selector: selected });
  const prior = await ctx.evaluate((selector) => document.querySelector(selector).textContent.trim(), selected);
  if (prior !== desired) await ctx.click({ selector: cards, text: desired });
  await ctx.assert({ selector: selected, text: desired });
  return prior;
}

export const scenarios = [
  {
    id: "commit-detail",
    fixture: "dirty",
    async run(ctx) {
      await ctx.navigate("History");
      await dismissNarrowInspector(ctx, "History detail");
      const selected = graphRow("Add source file");
      const root = graphRow("Initial commit");
      await ctx.assert({ selector: `${root} [data-testid="commit-actions-trigger"]` });
      const parent = await ctx.evaluate((selector) => document.querySelector(selector).dataset.commitHash, `${root} [data-testid="commit-actions-trigger"]`);
      await ctx.click({ selector: selected });
      await ctx.assert({ selector: `${inspector} h3`, text: "Add source file" });
      await ctx.assert({ selector: `${inspector} header code[title="${parent}"]`, text: parent.slice(0, 8) });
      await ctx.click({ selector: `${inspector} [role="tab"]`, text: "List" });
      await ctx.click({ selector: `${inspector} button[title="Open diff for src.js"]` });
      await ctx.assert({ selector: `${inspector} header p[title="src.js"]`, text: "src.js" });
      await ctx.assert({ selector: `${inspector} .giteye-diff-fallback`, textIncludes: "export const value = 1;" });
      await ctx.waitFor((selector) => !document.querySelector(selector)?.textContent.includes("export const value = 2;"), `${inspector} .giteye-diff-fallback`);
      await assertReadOnlyPatch(ctx, inspector);
      await button(ctx, inspector, "Back to files");
      await dismissNarrowInspector(ctx, "History detail");
    },
  },
  {
    id: "ref-history",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("History");
      await dismissNarrowInspector(ctx, "History detail");
      await contextMenu(ctx, `${graphRow("Side lane 2")} [title^="Branch: feature/side-lane"]`);
      await ctx.click({ selector: '[role="menu"][aria-label="Branch feature/side-lane actions"] [role="menuitem"]', text: "View feature/side-lane history…" });
      const ref = dialog("ref-history");
      const rows = `${ref} [role="table"][aria-label="History of feature/side-lane"] [role="row"][data-commit-hash]`;
      await ctx.assert({ selector: rows, textIncludes: "Side lane 2" });
      await ctx.assert({ selector: rows, textIncludes: "Shared history 110" });
      await ctx.waitFor((selector) => {
        const rows = [...document.querySelectorAll(selector)];
        return rows.length > 2 && rows.every((row) => !/(Upstream-only|Local-only) work/.test(row.textContent));
      }, rows);
      await ctx.click({ selector: rows, textIncludes: "Side lane 1" });
      await ctx.assert({ selector: ref, count: 0 });
      await ctx.assert({ selector: `${graphRow("Side lane 1")}.giteye-located-row` });
    },
  },
  {
    id: "file-inspect",
    fixture: "dirty",
    async run(ctx) {
      await ctx.navigate("Changes");
      await dismissNarrowInspector(ctx, "File detail");
      await useList(ctx, "Unstaged");
      await ctx.click({ selector: fileRow("src.js", "unstaged") });
      const detail = ':is(#repository-details, section[aria-label="File detail"])';
      await button(ctx, detail, "blame");
      const blame = '[data-scenario="file-blame"] tr[data-line-number="1"]';
      await ctx.assert({ selector: `${blame} td:last-child code`, text: "export const value = 2;" });
      await ctx.assert({ selector: `${blame} td:nth-child(2)`, text: "Not Committed Yet" });
      await button(ctx, detail, "history");
      await ctx.assert({ selector: '[data-scenario="file-history"] article[data-commit-hash] h3', text: "Add source file" });
      await ctx.assert({ selector: '[data-scenario="file-history"] article[data-commit-hash]', textIncludes: "GitEye QA", count: 1 });
      await ctx.assert({ selector: '[data-scenario="file-blame"]', count: 0 });
      await dismissNarrowInspector(ctx, "File detail");
    },
  },
  {
    id: "ignore-path",
    fixture: "dirty",
    async run(ctx) {
      await ctx.navigate("Changes");
      await dismissNarrowInspector(ctx, "File detail");
      await useList(ctx, "Unstaged");
      await contextMenu(ctx, fileRow("src.js", "unstaged"));
      await ctx.click({ selector: '[role="menu"][aria-label="File actions for src.js"] [role="menuitem"]', text: "Ignore file in .gitignore…" });
      const ignore = dialog("ignore-path");
      await ctx.assert({ selector: `${ignore} #ignore-path-title ~ code`, text: "src.js" });
      await ctx.assert({ selector: `${ignore} p`, textIncludes: "Rules alone only ignore untracked paths" });
      await ctx.fill({ selector: `${ignore} [aria-label="Custom ignore pattern"]` }, "*.generated.js");
      await checkButton(ctx, ignore, "Add ignore rule");
      await ctx.click({ selector: `${ignore} label`, descendantText: "Also stop tracking selected files" });
      await ctx.assert({ selector: `${ignore} input[name="ignore-pattern"]`, count: 1 });
      await ctx.assert({ selector: `${ignore} p`, textIncludes: "keeps their local contents" });
      await checkButton(ctx, ignore, "Ignore and stop tracking");
      await ctx.click({ selector: `${ignore} label`, descendantText: ".git/info/exclude" });
      await ctx.assert({ selector: `${ignore} code`, text: "git update-index --no-skip-worktree -- 'src.js'" });
      await checkButton(ctx, ignore, "Ignore and hide tracked edits");
      await cancel(ctx, ignore);
      await ctx.assert({ selector: ignore, count: 0 });
      await ctx.assert({ selector: fileRow("src.js", "unstaged") });
    },
  },
  {
    id: "remote-actions",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("History");
      for (const [effect, title] of [
        ["fetch", "Fetch remote-tracking refs without changing the working tree"],
        ["integrate", "Pull upstream changes into the current branch; conflicts may need resolution"],
        ["publish", "Push local commits to the shared remote"],
      ]) {
        await ctx.assert({ selector: `button[data-effect="${effect}"][aria-label="${title}"]:not(:disabled)` });
      }
      await ctx.click({ selector: 'button[aria-label="More push options"]:not(:disabled)' });
      const menu = '.giteye-toolbar-actions [role="menu"]';
      await ctx.assert({ selector: `${menu} [role="menuitem"]`, textIncludes: "Fast-forward the remote branch" });
      await ctx.assert({ selector: `${menu} [role="menuitem"]`, textIncludes: "Overwrite origin/main — refuses if it moved since your last fetch" });
      await ctx.click({ selector: `${menu} [role="menuitem"]`, descendantText: "Force push (with lease)" });
      await acceptPushDestination(ctx, "main");
      await ctx.assert({ selector: `${prompt} h2`, text: "Force-with-lease push?" });
      await ctx.assert({ selector: `${prompt} header [data-tone="danger"]` });
      await ctx.assert({ selector: promptMessage, textIncludes: 'Push "main" to origin/main?' });
      await ctx.assert({ selector: promptMessage, textIncludes: "This can rewrite the remote branch if your lease is current" });
      await ctx.assert({ selector: promptMessage, textIncludes: "Git dry-run preview" });
      await cancel(ctx, prompt);
      await ctx.assert({ selector: prompt, count: 0 });
    },
  },
  {
    id: "list-columns",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("Changes");
      await dismissNarrowInspector(ctx, "File detail");
      await useList(ctx, "Staged");
      await useList(ctx, "Unstaged");
      await ctx.click({ selector: `${fileList("Staged")} [data-scenario-trigger="list-columns"]` });
      const menu = '[data-scenario="list-columns"]';
      const toggles = ["oldPath", "partial"].map((id) => `${menu} [role="menuitemcheckbox"][data-column-id="${id}"]`);
      const changed = [];
      try {
        await ctx.assert({ selector: `${menu} p`, text: "Status, path and actions stay visible." });
        for (const toggle of toggles) {
          await ctx.assert({ selector: toggle });
          if (await ctx.evaluate((selector) => document.querySelector(selector).getAttribute("aria-checked") === "false", toggle)) {
            await ctx.click({ selector: toggle });
            changed.push(toggle);
          }
          await ctx.assert({ selector: toggle, attributes: { "aria-checked": "true" } });
        }
        await ctx.assert({ selector: `${fileRow("renamed-local.txt", "staged")} [title="local.txt"]`, text: "local.txt" });
        const badge = '[title="This file has both staged and unstaged changes"]';
        await ctx.assert({ selector: `${fileRow("history.txt", "staged")} ${badge}`, text: "also unstaged" });
        await ctx.assert({ selector: `${fileRow("history.txt", "unstaged")} ${badge}`, text: "also staged" });
      } finally {
        for (const toggle of changed) await ctx.click({ selector: toggle });
        await ctx.key("Escape");
      }
      await ctx.assert({ selector: menu, count: 0 });
    },
  },
  {
    id: "compare-range",
    fixture: "diverged",
    async run(ctx) {
      const previousMode = await changeDiffMode(ctx, "Split");
      try {
        // Settings is global, even when the preferred mode was already active.
        await ctx.activateFixture("diverged");
        await ctx.navigate("History");
        await dismissNarrowInspector(ctx, "History detail");
        const commitTrigger = '[data-testid="commit-actions-trigger"][data-commit-hash]';
        const commits = ["Local-only work 1", "Local-only work 2"].map((subject) =>
          `${graphRow(subject)} ${commitTrigger}`);
        for (const selector of commits) await ctx.assert({ selector });
        const hashes = await ctx.evaluate((selectors) => selectors.map((selector) =>
          document.querySelector(selector).dataset.commitHash), commits);
        const rows = hashes.map((hash) =>
          `${history} [role="row"]:has(${commitTrigger}[data-commit-hash="${hash}"])`);
        await ctx.click({ selector: rows[0] });
        await ctx.assert({ selector: `${inspector} h3`, text: "Local-only work 1" });
        await dismissNarrowInspector(ctx, "History detail");
        await ctx.assert({ selector: rows[1] });
        await ctx.evaluate((selector) => {
          document.querySelector(selector).dispatchEvent(new MouseEvent("click", {
            bubbles: true, cancelable: true, shiftKey: true,
          }));
        }, rows[1]);
        await ctx.assert({ selector: `${comparison} dl > div:nth-child(1) dd`, attributes: { title: hashes[0] } });
        await ctx.assert({ selector: `${comparison} dl > div:nth-child(2) dd`, attributes: { title: hashes[1] } });
        await ctx.click({ selector: `${comparison} [aria-label="Changed comparison files"] [role="button"]`, text: "local.txt" });
        await ctx.waitFor((selector) => {
          const root = document.querySelector(selector)?.shadowRoot;
          const diff = root?.querySelector('[data-diff-type="split"]');
          return diff?.querySelector('[data-deletions]')?.textContent.includes("Local-only work 1") &&
            diff?.querySelector('[data-additions]')?.textContent.includes("Local-only work 2");
        }, `${comparison} diffs-container`);
        await assertReadOnlyPatch(ctx, comparison);
        await button(ctx, comparison, "Target commit");
        await dismissNarrowInspector(ctx, "History detail");
      } finally {
        if (previousMode !== "Split") {
          await changeDiffMode(ctx, previousMode);
          await ctx.activateFixture("diverged");
          await ctx.navigate("History");
        }
      }
    },
  },
  {
    id: "focus-ancestry",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("History");
      await dismissNarrowInspector(ctx, "History detail");
      const focused = graphRow("Side lane 2");
      const shared = graphRow("Shared history 110");
      const outside = graphRow("Upstream-only work 3");
      const ref = `${focused} [title="Tag: side-milestone"]`;
      await ctx.assert({ selector: ref });
      await ctx.assert({ selector: shared });
      await ctx.assert({ selector: outside });
      const geometry = (selectors) => selectors.map((selector) => {
        const row = document.querySelector(selector);
        return row ? [row.parentElement.style.transform, row.style.gridTemplateColumns, row.querySelector("svg")?.getAttribute("viewBox")] : null;
      });
      const rows = [focused, shared, outside];
      const before = await ctx.evaluate(geometry, rows);
      await contextMenu(ctx, ref);
      await ctx.click({ selector: '[role="menu"][aria-label="Tag side-milestone actions"] [role="menuitem"]', text: "Show only side-milestone's history" });
      await ctx.assert({ selector: 'button[aria-label="Clear ancestry focus on side-milestone"]' });
      await ctx.assert({ selector: `${outside}.giteye-unfocused-row` });
      await ctx.assert({ selector: `${focused}:not(.giteye-unfocused-row)` });
      await ctx.assert({ selector: `${shared}:not(.giteye-unfocused-row)` });
      const after = await ctx.evaluate(geometry, rows);
      if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error("Ancestry focus changed graph geometry");
      await ctx.click({ selector: 'button[aria-label="Clear ancestry focus on side-milestone"]' });
      await ctx.assert({ selector: `${outside}:not(.giteye-unfocused-row)` });

      await ctx.activateFixture("tagsStashes");
      await ctx.navigate("History");
      await dismissNarrowInspector(ctx, "History detail");
      const stash = `${history} [role="row"][aria-label*="Stash from a deleted branch"]`;
      const release = graphRow("History reachable only through a tag");
      await ctx.assert({ selector: `${stash} svg path[stroke-dasharray="3 2"]`, min: 1 });
      await contextMenu(ctx, `${release} [title="Tag: tag-only-release"]`);
      await ctx.click({ selector: '[role="menu"][aria-label="Tag tag-only-release actions"] [role="menuitem"]', text: "Show only tag-only-release's history" });
      await ctx.assert({ selector: `${stash}.giteye-unfocused-row` });
      await ctx.assert({ selector: `${release}:not(.giteye-unfocused-row)` });
      await ctx.click({ selector: 'button[aria-label="Clear ancestry focus on tag-only-release"]' });
      await ctx.assert({ selector: `${stash}:not(.giteye-unfocused-row)` });
    },
  },
  {
    id: "branch-switch",
    fixture: "diverged",
    async run(ctx) {
      await ctx.navigate("Branches");
      await ctx.click({ selector: `${localBranch("feature/side-lane")} button[aria-label="Double-click to switch branch"]` });
      const sw = dialog("branch-switch");
      await ctx.assert({ selector: `${sw} code`, text: "feature/side-lane" });
      await ctx.assert({ selector: `${sw} p`, textIncludes: "This repository has uncommitted changes" });
      await checkButton(ctx, sw, "Move changes and switch");
      await checkButton(ctx, sw, "Stash and switch");
      await ctx.click({ selector: `${sw} button[data-open-branch-discard]`, text: "Discard changes…" });
      const discard = `${sw} [role="group"][aria-labelledby="branch-discard-title"]`;
      await ctx.assert({ selector: `${discard} #branch-discard-description`, textIncludes: "Ignored files are preserved; nested repositories and submodule work are never silently deleted." });
      await checkButton(ctx, discard, "Discard changes and switch");
      await ctx.click({ selector: `${discard} button[data-keep-branch-changes]`, text: "Keep changes" });
      await ctx.assert({ selector: discard, count: 0 });
      await checkButton(ctx, sw, "Move changes and switch");
      await cancel(ctx, sw);
      await ctx.assert({ selector: sw, count: 0 });
      await ctx.assert({ selector: '[aria-label="Local branches"] article[aria-label="main, current branch"]' });
    },
  },
  {
    id: "branch-prune",
    fixture: "workspaceBranches",
    async run(ctx) {
      await ctx.navigate("Branches");
      await ctx.click({ selector: '.branch-browser button[title="Preview and prune stale remote-tracking branches"]' });
      const prune = dialog("branch-prune");
      await ctx.assert({ selector: `${prune} [aria-label="Remote"]`, textIncludes: "origin" });
      await ctx.click({ selector: `${prune} button:not(:disabled)`, text: "Preview prune" });
      await ctx.assert({ selector: `${prune} pre`, textIncludes: "[would prune] origin/feature/stale" });
      await checkButton(ctx, prune, "Prune");
      await button(ctx, prune, "Scan");
      const stale = `${prune} li label`;
      await ctx.assert({ selector: stale, descendantText: "feature/stale", textIncludes: "merged" });
      await ctx.click({ selector: stale, descendantText: "feature/stale" });
      await ctx.waitFor((selector) => [...document.querySelectorAll(selector)].some((row) =>
        row.textContent.includes("feature/stale") && !row.querySelector('input[type="checkbox"]').checked), stale);
      await cancel(ctx, prune);
      await ctx.assert({ selector: prune, count: 0 });
      await ctx.assert({ selector: localBranch("feature/stale") });
    },
  },
  {
    id: "branch-push",
    fixture: "workspaceBranches",
    async run(ctx) {
      await ctx.navigate("Branches");
      const branch = "feature/published";
      await openBranchMenu(ctx, branch);
      const menu = branchMenu(branch);
      await ctx.assert({ selector: `${menu} [role="menuitem"]`, descendantText: "Force-with-lease push…", textIncludes: "confirms before rewrite" });
      await ctx.click({ selector: `${menu} [role="menuitem"]`, descendantText: "Push branch…" });
      await acceptPushDestination(ctx, branch);
      await ctx.assert({ selector: `${prompt} h2`, text: "Set tracking upstream?" });
      await ctx.assert({ selector: promptMessage, textIncludes: 'Set "feature/published" to track origin/feature/published after push?' });
      await button(ctx, prompt, "Continue");
      await ctx.assert({ selector: `${prompt} h2`, text: "Push branch?" });
      await ctx.assert({ selector: promptMessage, textIncludes: 'Push "feature/published" to origin/feature/published?' });
      await ctx.assert({ selector: promptMessage, textIncludes: "refs/heads/feature/published:refs/heads/feature/published" });
      await cancel(ctx, prompt);
      await ctx.assert({ selector: prompt, count: 0 });
    },
  },
  {
    id: "branch-create",
    fixture: "workspaceBranches",
    async run(ctx) {
      await ctx.navigate("Branches");
      const branch = "feature/published";
      await openBranchMenu(ctx, branch);
      await ctx.click({ selector: `${branchMenu(branch)} [role="menuitem"]`, descendantText: "New branch from here" });
      await ctx.assert({ selector: `${prompt} h2`, text: "New branch name" });
      await ctx.assert({ selector: promptMessage, text: "Create a new branch from feature/published." });
      await ctx.fill({ selector: `${prompt} input` }, "qa/branch-from-published");
      await ctx.waitFor((selector) => document.querySelector(selector)?.value === "qa/branch-from-published", `${prompt} input`);
      await checkButton(ctx, prompt, "Continue");
      await cancel(ctx, prompt);
      await ctx.assert({ selector: prompt, count: 0 });
      await ctx.assert({ selector: localBranch("qa/branch-from-published"), count: 0 });
    },
  },
  {
    id: "branch-delete",
    fixture: "workspaceBranches",
    async run(ctx) {
      await ctx.navigate("Branches");
      const name = "feature/published";
      await ctx.click({ selector: `${localBranch(name)} button[aria-label="Delete local branch ${name}"]` });
      const remove = dialog("branch-delete");
      await ctx.assert({ selector: `${remove} header p`, text: name });
      await ctx.assert({ selector: `${remove} label:has(input:not(:disabled))`, textIncludes: `origin/${name}` });
      await checkButton(ctx, remove, "Delete local");
      await ctx.click({ selector: `${remove} label`, descendantText: "Also delete tracking remote branch" });
      await checkButton(ctx, remove, "Delete local + remote");
      await ctx.click({ selector: `${remove} label`, descendantText: "Force delete (not fully merged)" });
      await ctx.assert({ selector: `${remove} p`, textIncludes: "recovery from another reflog is not guaranteed" });
      await button(ctx, remove, "Force delete both");
      await ctx.assert({ selector: `${prompt} h2`, text: "Delete local and remote branches?" });
      await ctx.assert({ selector: promptMessage, text: `Delete local branch “${name}” and its tracked remote branch “origin/${name}”?` });
      await ctx.assert({ selector: `${prompt} pre`, textIncludes: "Remote dry-run:" });
      await ctx.assert({ selector: `${prompt} pre`, textIncludes: `refs/heads/${name} [deleted]` });
      await checkButton(ctx, prompt, "Delete both branches");
      await cancel(ctx, prompt);
      await ctx.assert({ selector: prompt, count: 0 });
      await cancel(ctx, remove);
      await ctx.assert({ selector: remove, count: 0 });
      await ctx.assert({ selector: localBranch(name) });
      await ctx.assert({ selector: `[aria-label="Remote branches"] article[aria-label="origin/${name}"]` });
    },
  },
];
