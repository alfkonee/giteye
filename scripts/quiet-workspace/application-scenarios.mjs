const hub = ".giteye-repository-hub";
const firstRepo = '[aria-labelledby="hub-first-repository-title"]';
const appDialog = '[role="dialog"][aria-labelledby="app-dialog-title"]';
const panel = "#settings-panel";
const pathInput = "#hub-repository-path";
const modelInput = '[role="combobox"][aria-label="Default AI model"]';
const catalog = '[role="listbox"][aria-label="Default AI model catalog"]';
const bundle = '[aria-labelledby="diagnostic-bundle-title"]';
const tracePanel = '[aria-label="Application trace"]';

function appButton(ctx, text) {
  return ctx.click({ selector: `${appDialog} button`, text });
}

async function cancelDialog(ctx, text = "Cancel") {
  if (await ctx.evaluate((selector) => !!document.querySelector(selector), appDialog)) {
    await appButton(ctx, text);
    await ctx.assert({ selector: appDialog, count: 0 });
  }
}

async function showPathPanel(ctx) {
  if (!await ctx.evaluate((selector) => !!document.querySelector(selector), pathInput)) {
    await ctx.click({ selector: `${hub} button[aria-controls="hub-open-repository"]` });
  }
}

async function openPath(ctx, path) {
  await showPathPanel(ctx);
  await ctx.fill({ selector: pathInput }, path);
  await ctx.click({ selector: "#hub-open-repository button", text: "Open" });
  await ctx.assert({ selector: `[aria-label="Open repositories"] button[aria-current="page"][title*=${JSON.stringify(` · ${path} · `)}]` });
  await ctx.assert({ selector: '[aria-label="Repository navigation"]' });
}

function hubRow(path) {
  return `${hub} .giteye-hub-row:has(> button[title=${JSON.stringify(path)}])`;
}

async function settings(ctx, tab) {
  await ctx.navigate("Settings");
  const tabSelector = `#settings-tab-${tab}`;
  await ctx.click({ selector: tabSelector });
  await ctx.assert({ selector: tabSelector, attributes: { "aria-selected": "true" } });
  await ctx.assert({ selector: `${panel}[data-settings-section="${tab}"]` });
}

async function scopedSettings(ctx, tab) {
  await ctx.activateFixture("clean");
  await settings(ctx, tab);
  await ctx.assert({ selector: '[data-testid="settings-repository-scope"]', textIncludes: ctx.fixtures.clean });
}

function preconfigured(id, prerequisite, run) {
  // Startup states cannot be manufactured by navigating an already-open repository.
  return { id, fixture: null, profileSetup: "preconfigured", prerequisite, run };
}

export const scenarios = [
  {
    id: "repository-hub-list",
    fixture: "worktree",
    async run(ctx) {
      const worktree = `${ctx.fixtures.worktree}-feature`;
      await ctx.navigate("Repo Hub");
      await openPath(ctx, worktree);
      await ctx.activateFixture("submodule");
      const submodule = `${ctx.fixtures.submodule}/libs/child`;
      await ctx.navigate("Repo Hub");
      await openPath(ctx, submodule);
      await ctx.navigate("Repo Hub");
      await ctx.click({ selector: `${hub} button[aria-label="List view"]` });
      await ctx.assert({ selector: `${hub} button[aria-label="List view"]`, attributes: { "aria-pressed": "true" } });
      const search = { selector: `${hub} input[aria-label="Search repositories by name or path"]` };
      try {
        await ctx.fill(search, worktree);
        const worktreeRow = hubRow(worktree);
        await ctx.assert({ selector: `${worktreeRow} .giteye-hub-relationship`, text: "Worktree · worktree-repo" });
        const worktreeFavorite = `${worktreeRow} button[aria-label="Remove worktree-repo-feature from favorites"]`;
        const alreadyFavorite = await ctx.evaluate((selector) => !!document.querySelector(selector), worktreeFavorite);
        if (!alreadyFavorite) await ctx.click({ selector: `${worktreeRow} button[aria-label="Add worktree-repo-feature to favorites"]` });
        try {
          await ctx.assert({ selector: `${worktreeRow}:has(button[aria-label="Remove worktree-repo-feature from favorites"]) .giteye-hub-relationship`, text: "Worktree · worktree-repo" });
        } finally {
          if (!alreadyFavorite) {
            await ctx.click({ selector: worktreeFavorite });
            await ctx.assert({ selector: worktreeFavorite, count: 0 });
          }
        }
        await ctx.fill(search, submodule);
        const submoduleRow = hubRow(submodule);
        await ctx.assert({ selector: `${submoduleRow} .giteye-hub-relationship`, text: "Submodule · submodule-parent" });
        await ctx.click({ selector: `${submoduleRow} button[aria-label="More actions for child"]` });
        const menu = '[role="menu"][aria-label="Actions for child"]';
        await ctx.assert({ selector: `${menu} [role="menuitem"]`, text: "Open repository" });
        await ctx.assert({ selector: `${menu} [role="menuitem"]`, text: "Copy Path" });
      } finally {
        if (await ctx.evaluate(() => !!document.querySelector('[role="menu"][aria-label="Actions for child"]'))) await ctx.key("Escape");
        await ctx.fill(search, "");
      }
    },
  },
  preconfigured("repository-hub-empty", "Isolated hub with no recent or favorite repositories and no active workspace.", async (ctx) => {
    await ctx.assert({ selector: `${firstRepo} h2`, text: "Bring your first repository into focus" });
    for (const text of ["Open folder", "New repository", "Clone remote"]) {
      await ctx.assert({ selector: `${firstRepo} button:not(:disabled)`, text });
    }
    await ctx.assert({ selector: `${hub} .giteye-stat-card, ${hub} [aria-label="Repository layout"]`, count: 0 });
    await ctx.assert({ selector: "footer.giteye-statusbar > span > span.truncate", text: "No repository open" });
  }),
  {
    id: "open-repository",
    fixture: "clean",
    async run(ctx) {
      await ctx.navigate("Repo Hub");
      await showPathPanel(ctx);
      await ctx.assert({ selector: `${hub} button[aria-controls="hub-open-repository"]`, attributes: { "aria-expanded": "true" } });
      await ctx.assert({ selector: 'label[for="hub-repository-path"]', text: "Repository path" });
      await ctx.assert({ selector: '#hub-open-repository button[aria-label="Browse for repository folder"]' });
      await ctx.fill({ selector: pathInput }, "");
      await ctx.assert({ selector: "#hub-open-repository button:disabled", text: "Open" });
      await openPath(ctx, ctx.fixtures.clean);
    },
  },
  {
    id: "create-repository",
    fixture: "default",
    async run(ctx) {
      await ctx.navigate("Repo Hub");
      await ctx.click({ selector: `${hub} button`, text: "New repo" });
      try {
        await ctx.assert({ selector: "#app-dialog-title", text: "New repository" });
        await ctx.assert({ selector: `${appDialog} header p`, text: "Choose a folder to initialize with Git." });
        await ctx.assert({ selector: `${appDialog} pre`, text: "Existing files stay in place; Git creates a .git directory in the chosen folder." });
        await ctx.assert({ selector: `${appDialog} button:not(:disabled)`, text: "Choose folder" });
      } finally {
        // Scope is the webview preflight. Do not invoke the OS folder picker or initialize anything.
        await cancelDialog(ctx);
      }
    },
  },
  {
    id: "clone-repository",
    fixture: "default",
    async run(ctx) {
      const url = "https://example.invalid/atlas/sample.git";
      await ctx.navigate("Repo Hub");
      await ctx.click({ selector: `${hub} button`, text: "Clone" });
      try {
        await ctx.assert({ selector: "#app-dialog-title", text: "Clone repository · 1 of 2" });
        await ctx.assert({ selector: `${appDialog} pre`, text: "SSH uses your local key and agent. HTTPS uses your configured Git credentials." });
        await ctx.assert({ selector: `${appDialog} button:disabled`, text: "Choose destination" });
        await ctx.fill({ selector: `${appDialog} input` }, url);
        await appButton(ctx, "Choose destination");
        await ctx.assert({ selector: "#app-dialog-title", text: "Clone repository · 2 of 2" });
        await ctx.assert({ selector: `${appDialog} pre`, text: `Remote: ${url}` });
        await ctx.assert({ selector: `${appDialog} label`, text: "Destination path" });
        await ctx.assert({ selector: `${appDialog} button:disabled`, text: "Clone" });
        await ctx.fill({ selector: `${appDialog} input` }, `${ctx.fixtures.default}-atlas-clone`);
        await ctx.assert({ selector: `${appDialog} button:not(:disabled)`, text: "Clone" });
      } finally {
        await cancelDialog(ctx);
      }
    },
  },
  preconfigured("stale-recents", "At least one saved recent points to a missing disposable repository folder.", async (ctx) => {
    await ctx.assert({ selector: "#app-dialog-title", text: "Remove stale recent repositories?" });
    try {
      await ctx.assert({ selector: `${appDialog} header p`, textIncludes: "at their saved paths:" });
      await ctx.waitFor((selector) => /•\s+[^:\n]+:\s+\S/.test(document.querySelector(selector)?.textContent ?? ""), `${appDialog} header p`);
      await ctx.assert({ selector: `${appDialog} pre`, text: "Only saved Recents entries will be removed. No files or repository history will be deleted." });
      await ctx.assert({ selector: `${appDialog} button:not(:disabled)`, text: "Remove entries" });
    } finally {
      await cancelDialog(ctx, "Keep entries");
    }
  }),
  preconfigured("toolchain-onboarding", "Genuine first-run tool detection reports Git missing (LFS alone must not block on this screen).", async (ctx) => {
    const setup = '[data-testid="toolchain-onboarding"]';
    await ctx.assert({ selector: setup, attributes: { "aria-busy": "false" } });
    await ctx.assert({ selector: `${setup} p`, textIncludes: "No administrator access." });
    await ctx.assert({ selector: '[data-testid="toolchain-git"] header', textIncludes: "Required for repository operations" });
    await ctx.assert({ selector: '[data-testid="toolchain-git"] button:not(:disabled)', text: "Choose portable Git" });
    await ctx.assert({ selector: '[data-testid="toolchain-lfs"] header', textIncludes: "Optional large-file support" });
    await ctx.assert({ selector: '[data-testid="toolchain-lfs"] button:disabled', text: "Install and enable LFS" });
  }),
  preconfigured("cli-first-run", "Isolated profile before the terminal-launcher preference is recorded, with no launcher installed.", async (ctx) => {
    const offer = 'aside[aria-labelledby="cli-setup-offer-title"]';
    await ctx.assert({ selector: `${offer} h2`, text: "Use GitEye from your terminal?" });
    await ctx.assert({ selector: `${offer} code`, text: "$ giteye ." });
    await ctx.assert({ selector: `${offer} p`, text: "Optional user-directory launcher. PATH and shell profiles are never changed automatically." });
    await ctx.assert({ selector: `${offer} section span`, text: "Not installed" });
    await ctx.assert({ selector: `${offer} button:not(:disabled)`, text: "Install CLI" });
    await ctx.assert({ selector: `${offer} button:not(:disabled)`, text: "Not now" });
    await ctx.assert({ selector: `${offer}[aria-modal="true"], ${offer}[role="dialog"]`, count: 0 });
    await ctx.assert({ selector: `${hub} button:not(:disabled)`, text: "New repo" });
  }),
  {
    id: "settings-general",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "general");
      const backgroundSwitch = `${panel} [role="switch"]`;
      await ctx.assert({ selector: backgroundSwitch, text: "Load pull requests in the background" });
      const checked = await ctx.evaluate((selector) => document.querySelector(selector).getAttribute("aria-checked"), backgroundSwitch);
      try {
        await ctx.click({ selector: backgroundSwitch });
        await ctx.assert({ selector: backgroundSwitch, attributes: { "aria-checked": checked === "true" ? "false" : "true" } });
        await ctx.assert({ selector: `${panel} [aria-label="Command-line launcher"] code`, text: "$ giteye ." });
        await ctx.assert({ selector: `${panel} button`, text: "Choose editor" });
        await ctx.assert({ selector: `${panel} p`, textIncludes: "This device-only preference is not exported." });
      } finally {
        if (await ctx.evaluate(({ selector, checked }) => document.querySelector(selector)?.getAttribute("aria-checked") !== checked, { selector: backgroundSwitch, checked })) {
          await ctx.click({ selector: backgroundSwitch });
        }
      }
    },
  },
  {
    id: "settings-identity-backup",
    fixture: "clean",
    async run(ctx) {
      await scopedSettings(ctx, "general");
      const identity = '[data-testid="identity-settings"]';
      await ctx.assert({ selector: `${identity} h3`, text: "Identity · clean-repo" });
      for (const [text, value] of [["Local user.name", "GitEye QA"], ["Local user.email", "qa@giteye.local"]]) {
        await ctx.assert({ selector: `${identity} label:has(input) > span`, text });
        await ctx.waitFor(({ selector, text, value }) => Array.from(document.querySelectorAll(`${selector} label`))
          .some((label) => label.querySelector("span")?.textContent.trim() === text && label.querySelector("input")?.value === value),
        { selector: identity, text, value });
      }
      await ctx.assert({ selector: `${identity} div:has(> span + span)`, text: "Effective author: GitEye QA · qa@giteye.local" });
      await ctx.assert({ selector: `${identity} button:not(:disabled)`, text: "Save local identity" });
      const backup = '[data-testid="settings-backup"]';
      await ctx.assert({ selector: `${backup} p`, textIncludes: "API keys, SSH private keys, and credential secrets are never exported." });
      for (const text of ["Export Settings", "Import Settings"]) await ctx.assert({ selector: `${backup} button:not(:disabled)`, text });
    },
  },
  {
    id: "settings-appearance",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "appearance");
      const theme = `${panel} [aria-label="Theme"]`;
      const diffMode = `${panel} [aria-label="Default diff mode"]`;
      for (const text of ["Light", "Dark", "System"]) {
        await ctx.assert({ selector: `${theme} button:has(span[aria-hidden="true"])`, text });
      }
      for (const text of ["Unified", "Split"]) {
        await ctx.assert({ selector: `${diffMode} button:has(span[aria-hidden="true"])`, text });
      }
      await ctx.assert({ selector: `${theme} button[aria-pressed="true"]`, count: 1 });
      await ctx.assert({ selector: `${diffMode} button[aria-pressed="true"]`, count: 1 });
      await ctx.assert({ selector: '[data-testid="settings"] button', text: "Save preferences" });
    },
  },
  {
    id: "settings-toolchain",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "toolchain");
      await ctx.assert({ selector: '[data-testid="toolchain-settings"]', attributes: { "aria-busy": "false" } });
      const git = '[data-testid="toolchain-git"]';
      await ctx.assert({ selector: `${git} header`, textIncludes: "Ready" });
      await ctx.assert({ selector: `${git} header p[title^="git version "]` });
      // The executable path and reset action are only shown for an explicitly selected binary.
      await ctx.assert({ selector: `${git} button`, text: "Use system Git", count: 0 });
      await ctx.assert({ selector: `${git} button`, text: "Choose portable Git" });
      await ctx.assert({ selector: `${git} input`, attributes: { placeholder: "Latest available" } });
      await ctx.assert({ selector: '[data-testid="toolchain-lfs"] h2', text: "Git LFS" });
      await ctx.assert({ selector: `${panel} button:not(:disabled)`, text: "Check again" });
    },
  },
  {
    id: "settings-ai-provider",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "ai");
      const provider = '[data-testid="default-ai-settings"]';
      await ctx.assert({ selector: `${provider} [role="combobox"][aria-label="Default AI provider"]`, text: "OpenAI" });
      await ctx.assert({ selector: `${provider} ${modelInput}:not(:disabled)` });
      await ctx.assert({ selector: `${provider} input[type="password"][placeholder="Paste provider API key"]` });
      await ctx.assert({ selector: `${provider} span`, text: "Active: OpenAI · gpt-4o-mini" });
      await ctx.assert({ selector: `${provider} .giteye-chip`, text: "No key configured" });
      await ctx.assert({ selector: `${provider} button:disabled`, text: "Clear stored key" });
      const prompt = '[data-testid="commit-prompt-settings"] label:has(textarea)';
      await ctx.assert({ selector: `${prompt} > span`, text: "Commit message" });
      await ctx.waitFor((selector) => !!document.querySelector(selector)?.value.trim(), `${prompt} > textarea:enabled`);
    },
  },
  {
    id: "settings-ai-model-picker",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "ai");
      await ctx.assert({ selector: `${modelInput}:not(:disabled)` });
      await ctx.assert({ selector: 'button[aria-label="Refresh default ai model catalog"]:not(:disabled)' });
      await ctx.click({ selector: modelInput });
      const input = { selector: modelInput };
      try {
        await ctx.assert({ selector: modelInput, attributes: { "aria-expanded": "true" } });
        await ctx.fill(input, "gpt-4o-mini");
        await ctx.assert({ selector: `${catalog} [role="option"]`, descendantText: "gpt-4o-mini" });
        const custom = "qa/atlas-exact-model";
        await ctx.fill(input, custom);
        await ctx.assert({ selector: `${catalog} > div`, text: "No matching models" });
        await ctx.assert({ selector: `${catalog} [role="option"]`, count: 1 });
        await ctx.click({ selector: `${catalog} [role="option"]`, text: `Use custom model ID: ${custom}` });
        await ctx.assert({ selector: modelInput, attributes: { "aria-expanded": "false" } });
        await ctx.waitFor(({ selector, custom }) => document.querySelector(selector)?.value === custom, { selector: modelInput, custom });
        await ctx.assert({ selector: '[data-testid="default-ai-settings"] span', text: "Active: OpenAI · gpt-4o-mini" });
      } finally {
        if (await ctx.evaluate((selector) => document.querySelector(selector)?.getAttribute("aria-expanded") === "true", modelInput)) await ctx.key("Escape");
      }
    },
  },
  {
    id: "settings-merge-ai",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "ai");
      const merge = '[data-testid="merge-ai-settings"]';
      const inherited = `${merge} label:first-of-type input[name="merge-ai-configuration"]`;
      const dedicated = `${merge} label:has(input[name="merge-ai-configuration"]):last-child input`;
      const mergeModel = '[role="combobox"][aria-label="Merge AI model"]';
      await ctx.assert({ selector: `${merge} label:has(input[type="radio"]:checked)`, text: "Use default AI configuration" });
      await ctx.assert({ selector: `${merge} p`, textIncludes: "Future default changes apply automatically." });
      try {
        await ctx.click({ selector: `${dedicated}:enabled` });
        await ctx.assert({ selector: `${merge} label:has(input[type="radio"]:checked)`, text: "Use a dedicated model" });
        await ctx.assert({ selector: mergeModel });
        const prompt = `${merge} label:has(textarea)`;
        await ctx.assert({ selector: `${prompt} > span`, text: "Merge resolution prompt" });
        await ctx.waitFor((selector) => !!document.querySelector(selector)?.value.trim(), `${prompt} > textarea:enabled`);
        await ctx.assert({ selector: `${merge} p`, textIncludes: "Missing credentials or provider errors never switch to another provider." });
        await ctx.assert({ selector: `${merge} button`, text: "Restore merge prompt" });
      } finally {
        if (await ctx.evaluate((selector) => !!document.querySelector(selector), mergeModel)) await ctx.click({ selector: inherited });
      }
    },
  },
  {
    id: "settings-ssh",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "security");
      await ctx.assert({ selector: `${panel} input[placeholder="id_giteye"]` });
      await ctx.assert({ selector: `${panel} input[placeholder="name@example.com"]` });
      await ctx.assert({ selector: `${panel} button`, text: "Generate" });
      await ctx.assert({ selector: `${panel} p`, text: "Private keys stay on this device. Only public key content can be copied." });
      // An empty isolated .ssh directory is valid; never generate or load a key for this case.
      await ctx.waitFor((selector) => {
        const root = document.querySelector(selector);
        return Array.from(root.querySelectorAll("p")).some((p) => p.textContent === "No public SSH keys found.")
          || !!root.querySelector('textarea[aria-label$=" public key"]');
      }, panel);
    },
  },
  {
    id: "settings-credentials",
    fixture: "clean",
    async run(ctx) {
      await scopedSettings(ctx, "security");
      const helper = `${panel} label:has(input)`;
      await ctx.assert({ selector: `${helper} > span`, text: "Local credential.helper" });
      await ctx.assert({ selector: `${panel} button:not(:disabled)`, text: "Save helper" });
      const assertHelperSources = () => ctx.waitFor((selector) => Array.from(document.querySelectorAll(`${selector} div`))
        .some((row) => {
          const fields = Array.from(row.childNodes).filter((node) => node.textContent.trim());
          return fields.length === 5
            && fields[0].nodeType === Node.TEXT_NODE && fields[0].textContent.trim() === "Effective helper:"
            && fields[1].nodeName === "SPAN" && fields[1].textContent.trim() === "unset"
            && fields[3].nodeType === Node.TEXT_NODE && fields[3].textContent.trim() === "Global:"
            && fields[4].nodeName === "SPAN" && fields[4].textContent.trim() === "unset";
        }), panel);
      await assertHelperSources();
      await ctx.waitFor((selector) => Array.from(document.querySelectorAll(selector))
        .some((label) => label.querySelector("span")?.textContent.trim() === "Local credential.helper" && label.querySelector("input")?.value === ""), helper);
      await ctx.click({ selector: `${panel} button`, text: "cache --timeout=3600" });
      await ctx.waitFor((selector) => Array.from(document.querySelectorAll(selector))
        .some((label) => label.querySelector("span")?.textContent.trim() === "Local credential.helper" && label.querySelector("input")?.value === "cache --timeout=3600"), helper);
      await assertHelperSources();
      await ctx.assert({ selector: `${panel} button[title="Attempt a silent remote authentication check"]`, text: "Test Auth" });
      await ctx.assert({ selector: `${panel} button[title="Clear cached credentials for the origin remote host"]`, text: "Clear Cache" });
      await ctx.assert({ selector: `${panel} p`, textIncludes: "GitEye does not display or store credential secrets." });
    },
  },
  {
    id: "settings-about",
    fixture: "default",
    async run(ctx) {
      await settings(ctx, "about");
      const about = '[aria-labelledby="about-giteye-title"]';
      await ctx.assert({ selector: `${about} button:not(:disabled)`, text: "Copy app details" });
      await ctx.waitFor((selector) => {
        const fields = new Map(Array.from(document.querySelectorAll(`${selector} dt`), (term) => [term.textContent, term.nextElementSibling?.textContent]));
        return /^\d+\.\d+\.\d+/.test(fields.get("Version") ?? "")
          && /^\d+\.\d+\.\d+/.test(fields.get("Tauri runtime") ?? "")
          && ["Stable", "Pre-release"].includes(fields.get("Release channel"));
      }, about);
      const project = "https://github.com/alfkonee/giteye";
      for (const [text, href] of [["Source code", project], ["Release notes", `${project}/releases`], ["Report an issue", `${project}/issues/new/choose`]]) {
        await ctx.assert({ selector: `${about} a`, text, attributes: { href } });
      }
      await ctx.assert({ selector: `${about} p`, textIncludes: "Repository paths, account details, and credentials are not included." });
    },
  },
  {
    id: "diagnostic-bundle-preview",
    fixture: "default",
    async run(ctx) {
      const modifier = await ctx.evaluate(() => /Mac/.test(navigator.platform) ? "Meta" : "Control");
      const toggleTrace = () => ctx.key("`", [modifier]);
      await toggleTrace();
      await ctx.assert({ selector: tracePanel });
      const wasPaused = await ctx.evaluate((selector) => !!document.querySelector(`${selector} button[title="Resume recording"]`), tracePanel);
      try {
        if (wasPaused) await ctx.click({ selector: `${tracePanel} button[title="Resume recording"]` });
        await ctx.key("Escape");
        await ctx.assert({ selector: tracePanel, count: 0 });
        await settings(ctx, "toolchain");
        await ctx.click({ selector: `${panel} button:not(:disabled)`, text: "Check again" });
        await ctx.assert({ selector: `${panel} button:not(:disabled)`, text: "Check again" });
        await ctx.click({ selector: "#settings-tab-about" });
        await ctx.click({ selector: `${bundle} button`, text: "Create diagnostic bundle" });
        await ctx.assert({ selector: `${bundle} p`, textIncludes: "Snapshot frozen until refreshed." });
        await ctx.click({ selector: `${bundle} summary`, text: "Details deliberately omitted" });
        await ctx.assert({ selector: `${bundle} details[open] li`, text: "Repository and file paths, URLs, titles, diffs, prompts, and context" });
        const preview = `${bundle} textarea[data-testid="diagnostic-preview"][readonly]`;
        await ctx.assert({ selector: preview });
        const pickTrace = `${bundle} fieldset:first-child label:first-child input[type="checkbox"]`;
        await ctx.waitFor((selector) => {
          const json = JSON.parse(document.querySelector(selector)?.value ?? "null");
          return !!json && Number.isFinite(json.capturedAt) && json.traces.length === 0 && json.jobs.length === 0;
        }, preview);
        const baseline = await ctx.evaluate((selector) => document.querySelector(selector).value, preview);
        await ctx.click({ selector: pickTrace });
        await ctx.waitFor(({ preview, pickTrace, baseline, repoPath }) => {
          const { traces: baselineTraces, ...baselineMetadata } = JSON.parse(baseline);
          const value = document.querySelector(preview)?.value;
          if (!value || value.includes(repoPath)) return false;
          const { traces, ...metadata } = JSON.parse(value);
          const choice = document.querySelector(pickTrace)?.closest("label")?.textContent.trim().split(" · ")[0];
          return traces.length === 1 && traces[0].id === choice && /^trace-\d+$/.test(choice)
            && Object.keys(traces[0]).sort().join(",") === "category,durationMs,finishedAt,id,startedAt,status"
            && baselineTraces.length === 0 && JSON.stringify(metadata) === JSON.stringify(baselineMetadata);
        }, { preview, pickTrace, baseline, repoPath: ctx.fixtures.default });
        await ctx.click({ selector: pickTrace });
        await ctx.waitFor(({ preview, baseline }) => document.querySelector(preview)?.value === baseline, { preview, baseline });
        await ctx.assert({ selector: `${bundle} button`, text: "Save previewed JSON" });
      } finally {
        if (await ctx.evaluate((selector) => !!document.querySelector(`${selector} textarea[readonly]`), bundle)) {
          await ctx.click({ selector: `${bundle} button`, text: "Cancel" });
        }
        if (wasPaused) {
          if (!await ctx.evaluate((selector) => !!document.querySelector(selector), tracePanel)) await toggleTrace();
          await ctx.click({ selector: `${tracePanel} button[title="Pause recording"]` });
        }
        if (await ctx.evaluate((selector) => !!document.querySelector(selector), tracePanel)) await ctx.key("Escape");
      }
    },
  },
  {
    id: "learning-first-repository",
    fixture: "default",
    async run(ctx) {
      await ctx.navigate("Repo Hub");
      const guidance = `${hub} details.giteye-hub-guidance`;
      const summary = { selector: `${guidance} summary`, text: "First repository? Choose how to begin" };
      const wasOpen = await ctx.evaluate((selector) => document.querySelector(selector)?.open, guidance);
      if (!wasOpen) await ctx.click(summary);
      try {
        await ctx.assert({ selector: `${guidance}[open]` });
        for (const [title, description] of [
          ["Open folder", "Use an existing local Git repository, linked worktree, or submodule. Opening does not clone or initialize it."],
          ["New repo", "Initialize Git in a folder you choose. Existing files stay in place."],
          ["Clone", "Download a remote repository into an empty or new local destination using your existing Git credentials."],
        ]) {
          await ctx.assert({ selector: `${guidance} dl > div`, descendantText: title, textIncludes: description });
        }
      } finally {
        if (!wasOpen) await ctx.click(summary);
      }
    },
  },
  preconfigured("toolchain-detection-error", "A native Git toolchain detection request failed during isolated app startup.", async (ctx) => {
    const error = '[data-testid="toolchain-detection-error"]';
    await ctx.assert({ selector: `${error} h1`, text: "We couldn't check your Git tools" });
    await ctx.waitFor((selector) => !!document.querySelector(selector)?.textContent.trim(), `${error} [role="alert"]`);
    await ctx.assert({ selector: `${error} button:not(:disabled)`, text: "Retry detection" });
    await ctx.assert({ selector: hub, count: 0 });
  }),
  preconfigured("toolchain-install-progress", "A genuine Git or Git LFS installation is already pending in the isolated app; this case never starts or cancels installation.", async (ctx) => {
    const setup = '[data-testid="toolchain-onboarding"], [data-testid="toolchain-settings"]';
    const progress = '[data-testid="toolchain-progress"]';
    await ctx.assert({ selector: setup, attributes: { "aria-busy": "true" } });
    await ctx.waitFor((selector) => /^Installing Git(?: LFS)? in your user profile\./.test(document.querySelector(selector)?.textContent.trim() ?? ""), `${progress} [role="status"]`);
    await ctx.assert({ selector: `${progress} button:not(:disabled)`, text: "Cancel installation" });
    await ctx.assert({ selector: '[data-testid="toolchain-git"] button:disabled', text: "Choose portable Git" });
    await ctx.assert({ selector: '[data-testid="toolchain-lfs"] button:disabled' });
  }),
];
