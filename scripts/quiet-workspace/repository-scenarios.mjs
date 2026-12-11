const worktrees = '.topology-worktree-grid.topology-row';
const currentWorktree = `${worktrees}[aria-label*=", current worktree"]`;
const linkedWorktree = `${worktrees}:has(.topology-row-path[title$="/worktree-repo-feature"])`;
const submodule = '.topology-submodule-grid.topology-row:has(.topology-row-title [title="libs/child"])';
const inspector = '.topology-inspector';
const appDialog = '[role="dialog"][aria-labelledby="app-dialog-title"]';
const appMessage = `${appDialog} header p`;
const settingsTabs = '[aria-label="Repository settings"]';
const repoSettings = '[data-testid="repository-settings"]';
const local = '.local-git-view';
const originCard = `${local} article.local-git-card`;
const stashMessage = 'Staged, unstaged, binary, deleted and untracked';
const lfsScope = `${local} .local-git-scope`;

function button(ctx, scope, text) {
  return ctx.click({ selector: `${scope} button:enabled`, text });
}

function input(ctx, scope, placeholder, text) {
  return ctx.fill({ selector: `${scope} input[placeholder=${JSON.stringify(placeholder)}]` }, text);
}

async function review(ctx, title, ...details) {
  await ctx.assert({ selector: `${appDialog} h2`, text: title });
  for (const textIncludes of details) await ctx.assert({ selector: appMessage, textIncludes });
}

async function cancel(ctx, dialog = appDialog) {
  await button(ctx, dialog, 'Cancel');
  await ctx.assert({ selector: dialog, count: 0 });
}

async function selectLinkedWorktree(ctx) {
  await ctx.navigate('Worktrees');
  await ctx.click({ selector: linkedWorktree });
  await ctx.assert({ selector: `${linkedWorktree}[data-selected="true"] .topology-state`, textIncludes: '1 modified · 0 staged' });
  return ctx.evaluate((row) => document.querySelector(`${row} .topology-row-path`).title, linkedWorktree);
}

async function repositoryTab(ctx, text) {
  await ctx.navigate('Repository Settings');
  await ctx.click({ selector: `${settingsTabs} [role="tab"]`, text });
  await ctx.assert({ selector: `${settingsTabs} [role="tab"][aria-selected="true"]`, text });
}

async function lfsTab(ctx, text) {
  await ctx.navigate('Git LFS');
  await button(ctx, '[aria-label="Git LFS sections"]', text);
  await ctx.assert({ selector: '[aria-label="Git LFS sections"] [aria-current="page"]', text });
  await ctx.assert({ selector: `${local} .local-git-stack` });
}

async function selectOption(ctx, scope, option) {
  await ctx.click({ selector: `${scope} [role="combobox"]` });
  await ctx.click({ selector: '[role="listbox"] [role="option"]', text: option });
}

export const scenarios = [
  {
    id: 'worktrees', fixture: 'worktree',
    async run(ctx) {
      await selectLinkedWorktree(ctx);
      await ctx.assert({ selector: `${inspector} .topology-inspector-title`, text: 'worktree-repo-feature' });
      await ctx.assert({ selector: `${linkedWorktree} [title="feature/worktree"]` });
      await ctx.assert({ selector: `${linkedWorktree} button`, text: 'Switch' });
      await input(ctx, '.topology-workspace', 'Filter worktrees', 'feature/worktree');
      await ctx.assert({ selector: worktrees, count: 1 });
      await ctx.assert({ selector: `${linkedWorktree}[data-selected="true"]` });
      await input(ctx, '.topology-workspace', 'Filter worktrees', '');
      await ctx.click({ selector: currentWorktree });
      await ctx.assert({ selector: `${currentWorktree}[data-selected="true"]` });
      await ctx.assert({ selector: `${inspector} button:disabled`, text: 'Remove' });
    },
  },
  {
    id: 'worktree-create', fixture: 'worktree',
    async run(ctx) {
      await ctx.navigate('Worktrees');
      await button(ctx, '.topology-toolbar', 'Create Worktree');
      const form = '[role="dialog"][aria-labelledby="topology-create-title"]';
      await ctx.assert({ selector: `${form} button[type="submit"]:disabled` });
      await ctx.assert({ selector: `${form} input[type="checkbox"]:disabled` });
      await input(ctx, form, '../feature-worktree', '../atlas-uncreated-worktree');
      await input(ctx, form, 'feature/my-work (optional)', 'main');
      await ctx.assert({ selector: `${form} code`, text: 'git worktree add ../atlas-uncreated-worktree main' });
      await input(ctx, form, 'feature/my-work (optional)', 'feature/atlas-uncreated');
      await ctx.click({ selector: `${form} input[type="checkbox"]:enabled` });
      await ctx.assert({ selector: `${form} code`, text: 'git worktree add -b feature/atlas-uncreated ../atlas-uncreated-worktree' });
      await ctx.assert({ selector: `${form} button[type="submit"]:enabled` });
      await button(ctx, form, 'Cancel');
      await ctx.assert({ selector: form, count: 0 });
    },
  },
  {
    id: 'worktree-remove', fixture: 'worktree',
    async run(ctx) {
      const path = await selectLinkedWorktree(ctx);
      await button(ctx, inspector, 'Force remove');
      const form = '[aria-labelledby="topology-remove-title"]';
      await ctx.assert({ selector: `${form} h2`, text: 'Force remove worktree-repo-feature?' });
      await ctx.assert({ selector: `${form} .topology-inspector-path`, text: path });
      await ctx.assert({ selector: `${form} pre`, textIncludes: 'Modified files: 1' });
      await ctx.assert({ selector: `${form} pre`, textIncludes: '--force would discard worktree changes' });
      await ctx.assert({ selector: `${form} pre`, textIncludes: 'Dry run only: no worktree was removed' });
      const submit = `${form} button[type="submit"]`;
      await ctx.assert({ selector: `${submit}:disabled` });
      await ctx.fill({ selector: `${form} input` }, `${path}-not-the-target`);
      await ctx.assert({ selector: `${submit}:disabled` });
      await ctx.fill({ selector: `${form} input` }, path);
      await ctx.assert({ selector: `${submit}:enabled` });
      await cancel(ctx, form);
      await ctx.assert({ selector: `${linkedWorktree} .topology-state`, textIncludes: '1 modified · 0 staged' });
    },
  },
  {
    id: 'worktree-maintenance', fixture: 'worktree',
    async run(ctx) {
      const path = await selectLinkedWorktree(ctx);
      await ctx.assert({ selector: `${inspector} .topology-inspector-path`, text: path });
      const newPath = `${path}-relocated`;
      await ctx.fill({ selector: `${inspector} input[name="destination"]` }, newPath);
      await button(ctx, inspector, 'Review move…');
      await review(ctx, 'Move worktree?', `From: ${path}`, `To: ${newPath}`);
      await cancel(ctx);
      await ctx.assert({ selector: `${inspector} label`, textIncludes: 'Lock reason (optional)' });
      await ctx.fill({ selector: `${inspector} input[name="reason"]` }, 'Keep this checkout for offline review');
      await ctx.assert({ selector: `${inspector} button:enabled`, text: 'Lock worktree' });
      await button(ctx, inspector, 'Preview repair');
      await ctx.assert({ selector: `${inspector} pre`, textIncludes: `Repair preview for ${path}` });
      await ctx.assert({ selector: `${inspector} pre`, textIncludes: 'Git metadata exists: yes' });
      await button(ctx, '.topology-toolbar', 'Preview prune');
      await ctx.assert({ selector: `${inspector} pre`, textIncludes: 'No prunable worktrees found (2 registered)' });
      await button(ctx, '.topology-toolbar', 'Prune stale…');
      await review(ctx, 'Prune stale worktrees?', 'No prunable worktrees found (2 registered)');
      await cancel(ctx);
    },
  },
  {
    id: 'submodules', fixture: 'submodule',
    async run(ctx) {
      await ctx.navigate('Submodules');
      await ctx.click({ selector: submodule });
      await ctx.assert({ selector: `${submodule}[data-selected="true"] .topology-row-path[title$="/submodule-child"]` });
      await ctx.assert({ selector: `${submodule} code[title]`, count: 2 });
      await ctx.waitFor((row) => {
        const refs = Array.from(document.querySelectorAll(`${row} code`), (node) => node.title);
        return refs.length === 2 && /^[a-f0-9]{40}$/.test(refs[0]) && refs[0] === refs[1];
      }, submodule);
      await ctx.assert({ selector: `${inspector} p`, textIncludes: 'Initialized Yes' });
      await ctx.click({ selector: '.topology-list details summary' });
      await ctx.assert({ selector: '.topology-list details[open] summary', textIncludes: 'Recursive foreach status' });
      await ctx.assert({ selector: '.topology-list details[open] [title="libs/child"]' });
      await ctx.assert({ selector: '.topology-list details[open] span', text: '0 modified · 0 staged' });
    },
  },
  {
    id: 'submodule-add', fixture: 'submodule',
    async run(ctx) {
      await ctx.navigate('Submodules');
      const source = `${submodule} .topology-row-path[title]`;
      await ctx.assert({ selector: source });
      const url = await ctx.evaluate((selector) => document.querySelector(selector).title, source);
      await button(ctx, '.topology-toolbar', 'Add Submodule');
      const form = '[role="dialog"][aria-labelledby="topology-add-title"]';
      await ctx.assert({ selector: `${form} button[type="submit"]:disabled` });
      await input(ctx, form, 'https://github.com/org/repo.git', url);
      await ctx.assert({ selector: `${form} button[type="submit"]:disabled` });
      await input(ctx, form, 'libs/ui-kit', 'libs/atlas-child');
      await input(ctx, form, 'main (optional)', 'main');
      await input(ctx, form, 'ui-kit (optional)', 'atlas-child');
      await ctx.assert({ selector: `${form} code`, textIncludes: 'git submodule add --branch main --name atlas-child --' });
      await ctx.assert({ selector: `${form} code`, textIncludes: url });
      await ctx.assert({ selector: `${form} code`, textIncludes: 'libs/atlas-child' });
      await ctx.assert({ selector: `${form} button[type="submit"]:enabled` });
      await button(ctx, form, 'Cancel');
      await ctx.assert({ selector: form, count: 0 });
    },
  },
  {
    id: 'submodule-update', fixture: 'submoduleBump',
    async run(ctx) {
      await ctx.navigate('Submodules');
      await ctx.click({ selector: submodule });
      await ctx.waitFor((row) => {
        const refs = Array.from(document.querySelectorAll(`${row} code`), (node) => node.title);
        return refs.length === 2 && refs.every((ref) => /^[a-f0-9]{40}$/.test(ref)) && refs[0] !== refs[1];
      }, submodule);
      const [pinned, current] = await ctx.evaluate((row) => Array.from(document.querySelectorAll(`${row} code`), (node) => node.title), submodule);
      await button(ctx, inspector, 'Pinned update');
      await review(ctx, 'Update submodule?', 'Update libs/child to the commit recorded in the parent index', `Parent HEAD gitlink: ${pinned}`, `Current checkout: ${current}`, 'No remote branch update');
      await cancel(ctx);
      await button(ctx, inspector, 'Init/update');
      const form = '[aria-labelledby="topology-update-title"]';
      await ctx.assert({ selector: `${form} header p`, text: 'Submodules / libs/child' });
      await ctx.assert({ selector: `${form} h2`, text: 'Choose the update target' });
      await ctx.assert({ selector: `${form} .topology-preview p`, text: `Parent gitlink ${pinned.slice(0, 7)}` });
      await ctx.assert({ selector: `${form} .topology-preview p`, text: `Current checkout ${current.slice(0, 7)}` });
      await ctx.assert({ selector: `${form} button[type="submit"]:enabled`, text: 'Update to pinned commit' });
      await ctx.assert({ selector: `${form} input[type="checkbox"]:checked` });
      await ctx.click({ selector: `${form} input[type="radio"]:not(:checked)` });
      await ctx.assert({ selector: `${form} label:has(input[type="radio"]:checked)`, textIncludes: 'Fetch and update to the configured remote branch tip.' });
      await ctx.assert({ selector: `${form} button[type="submit"]:enabled`, text: 'Update to tracked tip' });
      await ctx.assert({ selector: `${form} .topology-preview p`, textIncludes: 'Use Bump parent after updating to stage the new gitlink.' });
      await cancel(ctx, form);
      await button(ctx, inspector, 'Bump parent');
      await review(ctx, 'Bump submodule pointer?', 'Stage the current commit of libs/child', `Recorded gitlink: ${pinned}`, `Current checkout: ${current}`, 'does not fetch or update the submodule');
      await cancel(ctx);
      await ctx.assert({ selector: `${submodule} code[title=${JSON.stringify(pinned)}]` });
      await ctx.assert({ selector: `${submodule} code[title=${JSON.stringify(current)}]` });
    },
  },
  {
    id: 'repo-settings', fixture: 'clean',
    async run(ctx) {
      await repositoryTab(ctx, 'General');
      await ctx.assert({ selector: `${repoSettings} [title="clean-repo"]`, text: 'clean-repo' });
      await ctx.assert({ selector: `${repoSettings} [title$="/clean-repo"]` });
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'No remotes configured' });
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"] [title="main"]`, text: 'main' });
      const preferences = `${repoSettings} [role="tabpanel"]`;
      await ctx.assert({ selector: `${preferences} label`, textIncludes: 'Does not enforce a merge rule in Git.' });
      const reminder = await ctx.evaluate((panel) => {
        const input = Array.from(document.querySelectorAll(`${panel} input[type="checkbox"]`)).find((field) =>
          document.getElementById(field.getAttribute('aria-labelledby'))?.textContent === 'Linear History Requirement');
        return `input[aria-labelledby=${JSON.stringify(input.getAttribute('aria-labelledby'))}]`;
      }, preferences);
      const checked = await ctx.evaluate((selector) => document.querySelector(selector).checked, reminder);
      await ctx.click({ selector: reminder });
      await ctx.assert({ selector: `${reminder}${checked ? ':not(:checked)' : ':checked'}` });
      await ctx.click({ selector: reminder });
      await ctx.assert({ selector: `${reminder}${checked ? ':checked' : ':not(:checked)'}` });
      await ctx.assert({ selector: `${preferences} label`, textIncludes: 'Does not delete branches automatically.' });
      await button(ctx, repoSettings, 'Remove from GitEye');
      await review(ctx, 'Remove repository from GitEye?', 'clean-repo', 'Files on disk are not deleted.');
      await cancel(ctx);
      await ctx.assert({ selector: `${settingsTabs} [aria-selected="true"]`, text: 'General' });
    },
  },
  {
    id: 'repo-settings-hooks', fixture: 'lfs',
    async run(ctx) {
      await repositoryTab(ctx, 'Git Hooks');
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'GitEye does not edit this repository’s hook scripts.' });
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'Git LFS hooks' });
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'Repository-local LFS filter: Configured' });
      await button(ctx, repoSettings, 'Open Git LFS');
      await ctx.assert({ selector: `${local} .local-git-status [title="Installed"]`, text: 'Installed' });
    },
  },
  {
    id: 'repo-settings-security', fixture: 'clean',
    async run(ctx) {
      await repositoryTab(ctx, 'Security');
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'Repository credential helpers' });
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'None configured' });
      await ctx.assert({ selector: `${repoSettings} [role="tabpanel"]`, textIncludes: 'Global credential helpers and SSH keys' });
      await button(ctx, repoSettings, 'Open Security settings');
      await ctx.assert({ selector: '#settings-panel[data-settings-section="security"]', attributes: { 'aria-labelledby': 'settings-tab-security' } });
      await ctx.assert({ selector: '#settings-panel h3', text: 'SSH Keys' });
      await ctx.assert({ selector: '#settings-panel h3', text: 'Credential Helper' });
    },
  },
  {
    id: 'repo-settings-integrations', fixture: 'clean',
    async run(ctx) {
      await repositoryTab(ctx, 'Integrations');
      const provider = '[aria-label="Provider connection"]';
      await ctx.assert({ selector: `${provider} p`, text: 'Provider collaboration is not active for this repository.' });
      await ctx.assert({ selector: `${provider} p`, textIncludes: 'No GitHub remote was detected for the active repository.' });
      await ctx.assert({ selector: `${provider} code`, text: 'gh auth login' });
      await button(ctx, provider, 'Check Again');
      await ctx.navigate('Connect Provider');
      await ctx.assert({ selector: `${settingsTabs} [role="tab"]`, count: 0 });
      await ctx.assert({ selector: `${provider} p`, text: 'How to connect GitHub' });
    },
  },
  {
    id: 'remotes', fixture: 'tagsStashes',
    async run(ctx) {
      await ctx.navigate('Remotes');
      await ctx.assert({ selector: `${originCard} h2`, text: 'origin' });
      await ctx.assert({ selector: `${originCard} dl dd[title$="/tags-stashes-remote.git"]`, count: 2 });
      await ctx.assert({ selector: `${local} .local-git-create-remotes button:disabled`, text: 'Add remote' });
      const url = await ctx.evaluate((card) => document.querySelector(`${card} dl dd`).title, originCard);
      await input(ctx, local, 'origin', 'atlas-mirror');
      await input(ctx, local, 'SSH or HTTPS URL', url);
      await ctx.assert({ selector: `${local} .local-git-create-remotes button:enabled`, text: 'Add remote' });
      await button(ctx, originCard, 'Edit URLs…');
      await review(ctx, 'Edit remote', 'Fetch URL for origin:');
      await ctx.waitFor(({ selector, url }) => document.querySelector(selector)?.value === url, { selector: `${appDialog} input`, url });
      await button(ctx, appDialog, 'Continue');
      await review(ctx, 'Edit remote', 'Push URL for origin:');
      await cancel(ctx);
      await button(ctx, originCard, 'Push current…');
      await review(ctx, 'Push current branch?', 'Push current branch "main" to origin/main?', 'Preview:');
      await cancel(ctx);
      await button(ctx, originCard, 'Prune…');
      await review(ctx, 'Prune stale branches?', 'Prune stale remote-tracking refs from "origin"?', 'Preview:', 'Recovery:');
      await cancel(ctx);
    },
  },
  {
    id: 'stashes', fixture: 'tagsStashes',
    async run(ctx) {
      await ctx.navigate('Stashes');
      await ctx.assert({ selector: `${local} article h2`, textIncludes: stashMessage });
      await ctx.assert({ selector: `${local} article h2`, textIncludes: 'Stash from a deleted branch' });
      await input(ctx, local, 'Describe the work to save', 'Atlas work in progress');
      const untracked = `${local} .local-git-create-stash input[type="checkbox"]`;
      await ctx.assert({ selector: `${untracked}:checked` });
      await ctx.click({ selector: untracked });
      await ctx.assert({ selector: `${untracked}:not(:checked)` });
      await ctx.click({ selector: untracked });
      await ctx.assert({ selector: `${untracked}:checked` });
      await ctx.assert({ selector: `${local} .local-git-create-stash button:enabled`, text: 'Create stash' });
      const latest = `${local} article:first-child`;
      await ctx.assert({ selector: `${latest} h2`, textIncludes: 'Stash from a deleted branch' });
      await button(ctx, latest, 'Drop…');
      await review(ctx, 'Drop stash?', 'Stash from a deleted branch', 'Recovery may require reflog/manual Git recovery');
      await cancel(ctx);
    },
  },
  {
    id: 'stash-restore', fixture: 'tagsStashes',
    async run(ctx) {
      await ctx.navigate('Stashes');
      await ctx.assert({ selector: `${local} article h2`, textIncludes: stashMessage });
      const card = await ctx.evaluate(({ root, message }) => {
        const cards = Array.from(document.querySelectorAll(`${root} article`));
        return cards.findIndex((node) => node.querySelector('h2').textContent.includes(message)) + 1;
      }, { root: local, message: stashMessage });
      const target = `${local} article:nth-child(${card})`;
      const restore = `${local} dialog[open]`;
      await button(ctx, target, 'Restore…');
      await ctx.assert({ selector: `${restore} h2`, textIncludes: 'Apply or pop stash@{' });
      await ctx.assert({ selector: `${restore} p`, textIncludes: stashMessage });
      await ctx.assert({ selector: `${restore} aside p`, textIncludes: 'Apply restores changes and keeps the stash.' });
      await ctx.assert({ selector: `${restore} aside p`, textIncludes: 'If conflicts occur, resolve them in Workspace' });
      await button(ctx, restore, 'Apply · keep stash');
      await review(ctx, 'Apply stash?', stashMessage, 'Preview:', 'source.txt', 'untracked-');
      await cancel(ctx);
      await button(ctx, target, 'Restore…');
      await button(ctx, restore, 'Pop stash');
      await review(ctx, 'Pop stash?', stashMessage, 'Pop removes the stash entry after a successful application.', 'source.txt');
      await cancel(ctx);
      await button(ctx, target, 'Branch…');
      await review(ctx, 'Create branch from stash', 'Name the branch to create at the original base');
      await ctx.fill({ selector: `${appDialog} input` }, 'atlas-stash-restore');
      await button(ctx, appDialog, 'Continue');
      await review(ctx, 'Restore stash on new branch?', 'atlas-stash-restore', 'only after successful application', 'working tree must be clean');
      await cancel(ctx);
      await ctx.assert({ selector: `${target} h2`, textIncludes: stashMessage });
    },
  },
  {
    id: 'tags', fixture: 'tagsStashes',
    async run(ctx) {
      await ctx.navigate('Tags');
      await ctx.assert({ selector: `${local} .local-git-create-tags button:disabled`, text: 'Create' });
      await input(ctx, local, 'v1.0.0', 'v9.0.0-atlas');
      await input(ctx, local, 'HEAD', 'main');
      await input(ctx, local, 'Leave empty for a lightweight tag', 'Atlas release notes');
      await ctx.assert({ selector: `${local} .local-git-create-tags button:enabled`, text: 'Create' });
      await button(ctx, `${local} tbody`, 'v1.0.0');
      await ctx.assert({ selector: '[aria-label="Selected tag v1.0.0"] .local-git-badge', text: 'Lightweight' });
      await button(ctx, `${local} tbody`, 'v1.0.1');
      const tag = '[aria-label="Selected tag v1.0.1"]';
      await ctx.assert({ selector: `${tag} .local-git-badge`, text: 'Annotated' });
      await ctx.assert({ selector: `${tag} p`, textIncludes: 'Annotated release' });
      await button(ctx, tag, 'Push tag…');
      await review(ctx, 'Choose remote', 'Push "v1.0.1" to remote:');
      await button(ctx, appDialog, 'Continue');
      await review(ctx, 'Push tag?', 'Push tag "v1.0.1" to origin?', 'Preview:');
      await cancel(ctx);
      await button(ctx, tag, 'Delete local…');
      await review(ctx, 'Delete local tag?', 'Delete local tag "v1.0.1"?', 'does not remove the tag from remotes');
      await cancel(ctx);
    },
  },
  {
    id: 'lfs', fixture: 'lfs',
    async run(ctx) {
      await lfsTab(ctx, 'Tracking & locks');
      await ctx.assert({ selector: `${local} .local-git-pattern`, textIncludes: '*.bin' });
      await ctx.assert({ selector: `${local} .local-git-pattern`, textIncludes: '.gitattributes' });
      await ctx.assert({ selector: `${local} .local-git-table tbody td`, text: 'asset.bin' });
      await ctx.waitFor((selector) => /^[a-f0-9]{64}$/.test(document.querySelector(selector)?.title ?? ''), `${local} .local-git-object`);
      await ctx.assert({ selector: `${local} .local-git-status [title="Installed"]`, text: 'Installed' });
      await ctx.assert({ selector: `${local} .local-git-status [title*="lfs-origin.git"]` });
      await input(ctx, local, '*.psd or assets/**', '*.psd');
      await ctx.assert({ selector: `${local} .local-git-panel button:enabled`, text: 'Track' });
      await ctx.assert({ selector: `${local} .local-git-panel h3`, text: 'Remote file locks · origin' });
      await input(ctx, local, 'assets/hero.psd', 'asset.bin');
      await ctx.assert({ selector: `${local} .local-git-panel button:enabled`, text: 'Lock file' });
    },
  },
  {
    id: 'lfs-transfer', fixture: 'lfs',
    async run(ctx) {
      await lfsTab(ctx, 'Transfers');
      const panel = `${local} .local-git-panel`;
      await input(ctx, panel, 'main', 'main');
      await input(ctx, panel, 'All paths', '*.bin');
      await input(ctx, panel, 'None', 'cache/**');
      await ctx.assert({ selector: `${lfsScope} dd`, text: 'main' });
      await button(ctx, panel, 'Preview and start');
      const preview = `${local} aside .local-git-preview`;
      await ctx.assert({ selector: `${local} aside p`, text: 'Objects that would be downloaded into the local LFS cache' });
      await ctx.assert({ selector: preview, textIncludes: 'git lfs fetch --dry-run --include=*.bin --exclude=cache/** origin main' });
      await ctx.assert({ selector: `${local} aside button:enabled`, text: 'Confirm LFS fetch' });
      await button(ctx, `${local} aside`, 'Cancel preview');
      await ctx.assert({ selector: preview, count: 0 });
      await selectOption(ctx, panel, 'Pull');
      await ctx.assert({ selector: `${lfsScope} dd`, text: 'main' });
      await ctx.assert({ selector: `${panel} input[placeholder="main"]`, count: 0 });
      await button(ctx, panel, 'Preview and start');
      await ctx.assert({ selector: `${local} aside p`, text: 'Objects that would be fetched before populating the worktree' });
      await ctx.waitFor(({ selector, line }) => document.querySelector(selector)?.textContent.split('\n')[0] === line, {
        selector: preview, line: 'git lfs fetch --dry-run --include=*.bin --exclude=cache/** origin',
      });
      await ctx.assert({ selector: `${local} aside button:enabled`, text: 'Confirm LFS pull' });
      await button(ctx, `${local} aside`, 'Cancel preview');
      await selectOption(ctx, panel, 'Push');
      await ctx.assert({ selector: `${panel} input[placeholder="All paths"]`, count: 0 });
      await ctx.assert({ selector: `${lfsScope} dd`, text: 'push' });
      await button(ctx, panel, 'Preview and start');
      await ctx.assert({ selector: `${local} aside p`, text: 'Objects that would be uploaded to the LFS remote' });
      await ctx.assert({ selector: preview, textIncludes: 'git lfs push --dry-run origin main' });
      await button(ctx, `${local} aside`, 'Cancel preview');
      await ctx.assert({ selector: preview, count: 0 });
    },
  },
  {
    id: 'lfs-cleanup', fixture: 'lfs',
    async run(ctx) {
      await lfsTab(ctx, 'Integrity & cleanup');
      const panel = `${local} .local-git-panel`;
      await input(ctx, panel, 'HEAD', 'main');
      await button(ctx, panel, 'Preview and run fsck');
      await review(ctx, 'Run LFS integrity repair?', 'git lfs fsck main', 'no dry-run mode for fsck', 'may move corrupt objects');
      await cancel(ctx);
      await ctx.assert({ selector: `${panel} p`, textIncludes: 'Remote verification is enabled.' });
      await ctx.click({ selector: `${panel} label`, text: 'Force prune' });
      await ctx.assert({ selector: `${panel} p`, textIncludes: 'Force prune is enabled.' });
      await button(ctx, panel, 'Preview and prune');
      await review(ctx, 'Prune local LFS objects?', 'Local LFS objects eligible for permanent deletion', 'git lfs prune --verbose --dry-run --verify-remote --force');
      await cancel(ctx);
    },
  },
  {
    id: 'lfs-migration', fixture: 'lfs',
    async run(ctx) {
      await lfsTab(ctx, 'History migration');
      const panel = `${local} .local-git-panel`;
      await ctx.assert({ selector: `${panel} button:disabled`, text: 'Preview history rewrite' });
      await selectOption(ctx, panel, 'Export from LFS');
      await input(ctx, panel, '*.psd', '*.bin');
      await input(ctx, panel, 'None', 'cache/**');
      for (const text of ['main · checked-out branch only', 'export', '*.bin', 'cache/**', 'origin']) {
        await ctx.assert({ selector: `${lfsScope} dd`, text });
      }
      await button(ctx, panel, 'Preview history rewrite');
      await review(ctx, 'Rewrite Git history with LFS migrate export?', 'Read-only history analysis', 'git lfs migrate info --include=*.bin --exclude=cache/** --skip-fetch');
      // Confirm the review, not the irreversible final confirmation.
      await button(ctx, appDialog, 'Continue');
      await review(ctx, 'Rewrite Git history?', 'requires a clean worktree', 'will create a recovery branch before starting');
      await cancel(ctx);
    },
  },
];
