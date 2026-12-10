const toolNav = '[aria-label="Search tools"]';
const archaeology = 'main.investigation-content .investigation-panel';
const results = `${archaeology} .investigation-results[aria-busy="false"]`;
const resultRow = `${results} .investigation-result-row`;
const bisect = '#diagnostics-bisect';
const health = '#diagnostics-health';
const healthToggle = '[aria-label="Diagnostics tools"] button[aria-controls="diagnostics-health"]';
const dialog = '[role="dialog"][aria-labelledby="app-dialog-title"]';
const commandInput = '#repository-git-command';
const commandHistory = '.investigation-command-history';
const commandEntries = `${commandHistory} article`;
const commandStatus = 'status --short --untracked-files=all';

async function searchTool(ctx, name) {
  await ctx.navigate('Search & Archaeology');
  const target = { selector: `${toolNav} button`, descendantText: name };
  await ctx.click(target);
  await ctx.assert({ ...target, attributes: { 'aria-current': 'page' } });
  await ctx.assert({ selector: '.investigation-header .investigation-badge', text: 'Read-only' });
}

async function search(ctx, fields) {
  for (const [placeholder, value] of fields) {
    await ctx.fill({ selector: `${archaeology} input[placeholder="${placeholder}"]` }, value);
  }
  await ctx.click({ selector: `${archaeology} button[type="submit"]`, text: 'Run' });
}

async function choose(ctx, selector, from, to) {
  await ctx.click({ selector, text: from });
  await ctx.click({ selector: '[role="listbox"] [role="option"]', text: to });
  await ctx.assert({ selector, text: to });
}

async function expectRow(ctx, selector, parts) {
  await ctx.waitFor(({ selector, parts }) =>
    [...document.querySelectorAll(selector)].some((row) => {
      const text = row.textContent ?? '';
      return parts.every((part) => text.includes(part));
    }), { selector, parts });
}

async function expectDialog(ctx, title, lines) {
  await ctx.assert({ selector: `${dialog} #app-dialog-title`, text: title });
  for (const textIncludes of lines) await ctx.assert({ selector: `${dialog} header p`, textIncludes });
  await ctx.assert({ selector: `${dialog} footer button:not(:disabled)`, text: 'Continue' });
}

async function cancelDialog(ctx) {
  await ctx.click({ selector: `${dialog} button`, text: 'Cancel' });
  await ctx.assert({ selector: dialog, count: 0 });
}

async function runCommand(ctx, command) {
  await ctx.fill({ selector: commandInput }, command);
  await ctx.click({ selector: '.investigation-command-bar button', text: 'Run' });
}

async function expectCommandFinished(ctx) {
  await ctx.waitFor(function commandInputCleared(selector) {
    const input = document.querySelector(selector);
    return !!input && !input.disabled && input.value === '';
  }, commandInput);
}

function readCommandHistory(selector) {
  return [...document.querySelectorAll(selector)].map((entry) => entry.textContent);
}

async function expectDirtyStatus(ctx, entry) {
  await ctx.assert({ selector: `${entry} span`, text: 'Success' });
  await ctx.assert({ selector: `${entry} span`, text: commandStatus });
  await ctx.waitFor((selector) => {
    const lines = document.querySelector(selector)?.textContent?.split(/\r?\n/) ?? [];
    return ['[stdout]', ' M src.js', 'A  staged.txt', '?? untracked.txt'].every((line) => lines.includes(line));
  }, `${entry} pre`);
}

export const scenarios = [
  {
    id: 'archaeology',
    fixture: 'tagsStashes',
    async run(ctx) {
      await searchTool(ctx, 'Commit search');
      await search(ctx, [['fix parser', 'reachable only through a tag']]);
      await ctx.assert({ selector: `${results} span`, text: '1 bounded result' });
      await expectRow(ctx, resultRow, ['History reachable only through a tag', 'GitEye QA']);
    },
  },
  {
    id: 'archaeology-files',
    fixture: 'diverged',
    async run(ctx) {
      await searchTool(ctx, 'File history');
      await choose(ctx, `${archaeology} [role="combobox"]`, '50', '25');
      await search(ctx, [['src/lib/git-data.ts', 'history.txt']]);
      await ctx.assert({ selector: `${results} span`, text: '25 bounded results' });
      await ctx.assert({ selector: resultRow, count: 25 });
      await expectRow(ctx, `${resultRow}:first-child`, ['Shared history 110', 'M history.txt']);
      await expectRow(ctx, `${resultRow}:last-child`, ['Shared history 86', 'M history.txt']);
    },
  },
  {
    id: 'archaeology-blame',
    fixture: 'dirty',
    async run(ctx) {
      await searchTool(ctx, 'Blame');
      await search(ctx, [['src/app/App.tsx', 'src.js'], ['HEAD', 'main']]);
      await ctx.assert({ selector: `${results} span`, text: '1 bounded result' });
      await expectRow(ctx, resultRow, ['L1 · GitEye QA', 'export const value = 1;']);
    },
  },
  {
    id: 'archaeology-grep',
    fixture: 'dirty',
    async run(ctx) {
      await searchTool(ctx, 'Grep');
      const fields = [['useQuery', 'VALUE = 2'], ['src/', 'src.js']];
      await search(ctx, fields);
      await ctx.assert({ selector: archaeology + ' h3', text: 'No content matches' });
      await ctx.click({ selector: `${archaeology} input[type="checkbox"]:checked` });
      await search(ctx, []);
      await ctx.assert({ selector: `${results} span`, text: '1 bounded result' });
      await expectRow(ctx, resultRow, ['src.js:1', 'export const value = 2;']);
    },
  },
  {
    id: 'archaeology-pickaxe',
    fixture: 'dirty',
    async run(ctx) {
      await searchTool(ctx, 'Pickaxe');
      await search(ctx, [['functionName', 'value = [1-9]']]);
      await ctx.assert({ selector: archaeology + ' h3', text: 'No pickaxe hits' });
      await choose(ctx, `${archaeology} [role="combobox"]`, '-S literal', '-G regex');
      await search(ctx, []);
      await ctx.assert({ selector: `${results} span`, text: '1 bounded result' });
      await expectRow(ctx, resultRow, ['Add source file', 'A src.js']);
    },
  },
  {
    id: 'archaeology-reflog',
    fixture: 'reflogDangling',
    async run(ctx) {
      await searchTool(ctx, 'Reflog');
      await expectRow(ctx, resultRow, ['HEAD@{0}', 'reset: moving to']);
      await expectRow(ctx, resultRow, ['HEAD@{1}', 'Recoverable reflog-only work']);
      await ctx.assert({ selector: `${resultRow} span`, textIncludes: 'Dangling QA recovery candidate', count: 0 });
    },
  },
  {
    id: 'archaeology-lost',
    fixture: 'reflogDangling',
    async run(ctx) {
      await searchTool(ctx, 'Lost commits');
      await expectRow(ctx, resultRow, ['Dangling QA recovery candidate', 'unreachable', 'GitEye QA']);
      await ctx.assert({ selector: `${resultRow} h3`, text: 'QA baseline', count: 0 });
    },
  },
  {
    id: 'diagnostics',
    fixture: 'worktree',
    async run(ctx) {
      await ctx.navigate('Diagnostics & Bisect');
      await ctx.assert({ selector: `${bisect} .investigation-state p`, text: 'No bisect session is active for this repository.' });
      await ctx.assert({ selector: `${bisect} button:disabled`, text: 'Start bisect' });
      await ctx.fill({ selector: `${bisect} textarea[placeholder="v1.2.0, main~20"]` }, 'HEAD~1');
      await ctx.fill({ selector: `${bisect} input[placeholder="src/, tests/"]` }, 'feature.txt');
      await ctx.click({ selector: `${bisect} button:not(:disabled)`, text: 'Start bisect' });
      await expectDialog(ctx, 'Start git bisect?', ['bad revision "HEAD" and 1 good revision', 'Path limit: feature.txt', 'working tree must be clean', 'git bisect reset']);
      await cancelDialog(ctx);
      await ctx.assert({ selector: `${bisect} .investigation-state p`, text: 'No bisect session is active for this repository.' });
    },
  },
  {
    id: 'bisect-active',
    fixture: 'bisectActive',
    async run(ctx) {
      await ctx.navigate('Diagnostics & Bisect');
      await ctx.assert({ selector: `${bisect} .investigation-card-heading span`, text: 'Bisect active' });
      await ctx.assert({ selector: `${bisect} .investigation-state [title*=" · Bisect revision "]` });
      await ctx.assert({ selector: `${bisect} .investigation-state [title="bisect/bad"]` });
      await ctx.assert({ selector: `${bisect} .investigation-state [title^="bisect/good-"]` });
      await ctx.assert({ selector: `${bisect} .investigation-state p`, text: 'Started from main' });
      await ctx.assert({ selector: `${bisect} button:disabled`, text: 'Start bisect' });
      for (const text of ['Good', 'Bad', 'Skip']) await ctx.assert({ selector: `${bisect} button:not(:disabled)`, text });
      await ctx.click({ selector: `${bisect} details:not([open]) summary`, text: 'Bisect log' });
      await ctx.waitFor(function bisectStartRecorded(panel) {
        const log = document.querySelector(`${panel} details[open] pre`)?.textContent;
        const knownGood = document.querySelector(`${panel} [title^="bisect/good-"]`)?.getAttribute('title')?.slice('bisect/good-'.length);
        return !!knownGood && new RegExp(`^git bisect start ['"]?[a-f0-9]{40,64}['"]? ['"]?${knownGood}['"]?$`, 'm').test(log ?? '');
      }, bisect);
      await ctx.click({ selector: `${bisect} button:not(:disabled)`, text: 'Reset bisect' });
      await expectDialog(ctx, 'Reset git bisect?', ['return to the original branch']);
      await cancelDialog(ctx);
      await ctx.assert({ selector: `${bisect} .investigation-card-heading span`, text: 'Bisect active' });
    },
  },
  {
    id: 'repository-health',
    fixture: 'reflogDangling',
    async run(ctx) {
      await ctx.navigate('Diagnostics & Bisect');
      await ctx.click({ selector: healthToggle, text: 'Repository health' });
      await ctx.assert({ selector: healthToggle, attributes: { 'aria-pressed': 'true' } });
      await ctx.assert({ selector: `${health} input[type="checkbox"]:checked`, count: 1 });
      await ctx.click({ selector: `${health} input[type="checkbox"]:not(:checked)` });
      await ctx.click({ selector: `${health} button`, text: 'Run fsck' });
      await ctx.assert({ selector: `${health} .investigation-card-heading p`, text: '1 issue found.' });
      await ctx.assert({ selector: `${health} pre`, text: 'fsck --no-progress --full --strict' });
      await ctx.assert({ selector: `${health} pre`, textIncludes: 'dangling commit' });
      await ctx.click({ selector: `${health} button`, text: 'Verify signature' });
      await ctx.assert({ selector: `${health} pre`, text: 'verify-commit --raw HEAD' });
      await ctx.assert({ selector: `${health} [title="HEAD (commit)"]`, text: 'HEAD (commit)' });
      // An unsigned HEAD yields no signature record; depending on Git, its
      // failed verification may or may not include explicit unsigned stderr.
      await expectRow(ctx, `${health} article`, ['signature result', 'Needs attention']);
      await choose(ctx, '#maintenance-mode', 'git maintenance run', 'git gc');
      await ctx.click({ selector: `${health} button`, text: 'Run selected maintenance' });
      await expectDialog(ctx, 'Run git gc?', ['rewrites Git\'s internal object storage/pack files', 'unreachable objects may expire']);
      await cancelDialog(ctx);
      await ctx.assert({ selector: `${health} h2`, text: 'maintenance result', count: 0 });
    },
  },
  {
    id: 'custom-command',
    fixture: 'dirty',
    async run(ctx) {
      await ctx.navigate('Custom Command');
      await runCommand(ctx, `git ${commandStatus}`);
      await expectCommandFinished(ctx);
      await expectDirtyStatus(ctx, `${commandEntries}:first-of-type`);
      const missingRef = 'rev-parse --verify refs/heads/qa-missing-ref';
      await runCommand(ctx, missingRef);
      await expectCommandFinished(ctx);
      const newest = `${commandEntries}:first-of-type`;
      await ctx.assert({ selector: `${newest} span`, text: 'Failed' });
      await ctx.assert({ selector: `${newest} span`, text: missingRef });
      await expectRow(ctx, `${newest} pre`, ['[stderr]', 'fatal:']);
      await expectDirtyStatus(ctx, `${commandEntries}:nth-of-type(2)`);
    },
  },
  {
    id: 'custom-command-confirm',
    fixture: 'dirty',
    async run(ctx) {
      await ctx.navigate('Custom Command');
      const repository = await ctx.evaluate(() => document.querySelector('.investigation-header .investigation-scope span')?.textContent);
      if (!repository || repository !== ctx.fixtures.dirty) throw new Error('Destructive preview requires the disposable dirty fixture.');
      const historyBeforePreview = await ctx.evaluate(readCommandHistory, commandEntries);
      await runCommand(ctx, 'git reset --hard HEAD');
      await expectDialog(ctx, 'Run destructive Git command?', ['can permanently delete data', `Repository: ${repository}`, 'git reset --hard HEAD']);
      await ctx.assert({ selector: `${dialog} [data-tone="danger"]` });
      await cancelDialog(ctx);
      await ctx.waitFor(function canceledPreviewPreservesHistory({ input, entries, before }) {
        const command = document.querySelector(input);
        const after = [...document.querySelectorAll(entries)];
        return command?.value === 'git reset --hard HEAD'
          && !command.disabled
          && after.length === before.length
          && after.every((entry, i) => entry.textContent === before[i]);
      }, { input: commandInput, entries: commandEntries, before: historyBeforePreview });
      await runCommand(ctx, commandStatus);
      await expectCommandFinished(ctx);
      await expectDirtyStatus(ctx, `${commandEntries}:first-of-type`);
    },
  },
];
