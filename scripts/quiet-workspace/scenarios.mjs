// Add-on modules export the same `scenarios` array. Browser callbacks passed to
// evaluate/waitFor must be self-contained: only their JSON argument crosses IPC.
const palette = '[role="dialog"][aria-label="Command palette"]';
const results = `${palette} [role="listbox"]`;
const fixture = "divergedTracking";

async function branches(ctx, mode) {
  await ctx.navigate("Branches");
  await ctx.assert({ selector: ".branch-browser h2", textIncludes: "Branches" });
  await ctx.click({ selector: `[aria-label="Branch layout"] button[aria-label="${mode === "grid" ? "Grid" : "List"} view"]` });
  await ctx.assert({ selector: `[aria-label="Branch layout"] button[aria-label="${mode === "grid" ? "Grid" : "List"} view"]`, attributes: { "aria-pressed": "true" } });
  const local = `[aria-label="Local branches"] .branch-refs-${mode}`;
  const remote = `[aria-label="Remote branches"] .branch-refs-${mode}`;
  const current = `${local} .branch-ref[aria-label="main, current branch"]`;
  await ctx.assert({ selector: local });
  await ctx.assert({ selector: `${local} .branch-ref[aria-label$=", current branch"]` });
  await ctx.assert({ selector: `${current} .branch-ref-upstream`, text: "Tracks origin/main" });
  await ctx.assert({ selector: `${remote} .branch-ref[aria-label="origin/main"]` });

  if (mode === "list") {
    const columns = ["Branch", "Latest commit", "Upstream", "Ahead / behind", "Actions"];
    for (const group of [local, remote]) {
      const headers = `${group} .branch-ref-list-header > [role="columnheader"]`;
      await ctx.assert({ selector: headers, count: columns.length });
      for (const [index, text] of columns.entries()) {
        await ctx.assert({ selector: `${headers}:nth-child(${index + 1})`, text });
      }
    }
    const counts = `${current} .branch-ref-list-divergence .branch-ref-divergence > span`;
    await ctx.assert({ selector: counts, count: 2 });
    await ctx.assert({ selector: counts, text: "2 ahead" });
    await ctx.assert({ selector: counts, text: "3 behind" });
  }
}

export const scenarios = [
  {
    id: "history",
    fixture,
    async run(ctx) {
      await ctx.navigate("History");
      const header = '[data-scenario="history"] > .giteye-panel-header';
      await ctx.assert({ selector: `${header} button[title="Scroll the graph to the origin/main tip commit"]`, text: "Upstream tip" });
      await ctx.assert({ selector: `${header} button[title="Scroll the graph to the divergence point (merge base)"]`, text: "Merge base" });
      const head = '[role="row"][aria-label$=": Local-only work 2"]';
      await ctx.click({ selector: head });
      await ctx.assert({ selector: head, attributes: { "aria-selected": "true" } });
      await ctx.assert({ selector: "h2", text: "History" });
    },
  },
  {
    id: "changes",
    fixture,
    async run(ctx) {
      await ctx.navigate("Changes");
      await ctx.assert({ selector: "h2", text: "Changes" });
      for (const section of ["Unstaged", "Staged"]) {
        const expand = `button[aria-label="Expand ${section}"]`;
        if (await ctx.evaluate((selector) => !!document.querySelector(selector), expand)) await ctx.click({ selector: expand });
        await ctx.click({ selector: `.giteye-working-files:has(button[aria-label="Collapse ${section}"]) [role="tab"]`, text: "List" });
      }
      for (const side of ["unstaged", "staged"]) {
        const path = `[role="button"][aria-label="history.txt, ${side}"]`;
        await ctx.click({ selector: path });
        await ctx.assert({ selector: path, attributes: { "aria-pressed": "true" } });
        await ctx.assert({ selector: `.giteye-chip[data-tone="${side === "staged" ? "accent" : "warning"}"]`, text: side });
      }
    },
  },
  { id: "branches", fixture, run: (ctx) => branches(ctx, "list") },
  { id: "branches-grid", fixture, run: (ctx) => branches(ctx, "grid") },
  {
    id: "repository-hub",
    fixture,
    async run(ctx) {
      await ctx.navigate("Repo Hub");
      await ctx.assert({ selector: "h1", text: "Your repositories" });
      const search = 'input[aria-label="Search repositories by name or path"]';
      await ctx.assert({ selector: "main button", text: "Open folder" });
      await ctx.assert({ selector: "main button", text: "New repo" });
      await ctx.assert({ selector: "main button", text: "Clone" });
      await ctx.assert({ selector: "main h2", textIncludes: "Favorites" });
      await ctx.assert({ selector: "main h2", textIncludes: "Recently opened" });
      await ctx.fill({ selector: search }, ctx.fixtures[fixture]);
      await ctx.assert({ selector: "main .giteye-hub-row button[title]", descendantText: ctx.fixtures[fixture], attributes: { title: ctx.fixtures[fixture] } });
      await ctx.fill({ selector: search }, "");
    },
  },
  {
    id: "command-palette",
    fixture,
    async run(ctx) {
      await ctx.openPalette();
      await ctx.assert({ selector: palette, attributes: { "aria-modal": "true" } });
      await ctx.assert({ selector: `${palette} [role="combobox"]`, attributes: { "aria-expanded": "true", "aria-controls": "command-palette-results" } });
      await ctx.assert({ selector: `${results} [role="option"]`, textIncludes: `Active · Open session · ${ctx.fixtures[fixture]}` });
      await ctx.assert({ selector: `${results} [role="option"]`, descendantText: "Open Repo Hub" });
      await ctx.key("Escape");
      await ctx.assert({ selector: palette, count: 0 });
    },
  },
  {
    id: "command-palette-search",
    fixture,
    async run(ctx) {
      await ctx.openPalette();
      await ctx.fill({ selector: `${palette} [role="combobox"]` }, "push current branch");
      const push = `${results} [role="option"]`;
      await ctx.assert({ selector: push, descendantText: "Push Current Branch", textIncludes: "creating upstream if needed", attributes: { "aria-disabled": "false" } });
      await ctx.assert({ selector: push, descendantText: "Open Branches", count: 0 });
      // Verify the preview description without executing a push.
      await ctx.key("Escape");
      await ctx.assert({ selector: palette, count: 0 });
    },
  },
];
