IVORY = '#fbfaf6'
SURFACE = '#f0f1eb'
FOREST = '#345c48'
PLUM = '#684a64'
MUTED = '#757c72'
DANGER = '#965b50'


def label(c, x, y, text):
    c.text(x, y, text, size=11, color=MUTED, weight=600)


def field(c, x, y, w, name, value):
    label(c, x, y, name)
    c.rect(x, y + 9, w, 32, '#ffffff', r=5)
    c.text(x + 11, y + 30, value, size=12)


def note(c, x, y, w, lines, warning=False):
    c.rect(x, y, w, 22 + len(lines) * 20, '#f3eae3' if warning else SURFACE, r=6)
    for i, line in enumerate(lines):
        c.text(x + 12, y + 24 + i * 20, line, size=12, color=DANGER if warning else MUTED)


def tabs(c, items, active):
    x = 24
    for item in items:
        w = len(item) * 7 + 24
        c.text(x + 8, 29, item, size=12, color=FOREST if item == active else MUTED, weight=600 if item == active else 400)
        if item == active:
            c.line(x, 43, x + w - 8, 43, FOREST, width=2)
        x += w
    c.line(24, 44, 936, 44)


def panel(c, x, y, w, h, title):
    c.rect(x, y, w, h, SURFACE, r=7)
    c.text(x + 16, y + 28, title, size=14, weight=600)


def kv(c, x, y, rows, gap=29):
    for i, (name, value) in enumerate(rows):
        label(c, x, y + i * gap, name)
        c.text(x + 130, y + i * gap, value, size=12)


def branches(c):
    tabs(c, ['Local branches · 5', 'Remote branches · 8', 'Tags · 4'], 'Local branches · 5')
    c.button(648, 62, 'List / Grid')
    c.button(756, 62, 'Prune')
    c.button(832, 62, 'New branch', primary=True)
    c.table(24, 111, 912, ['Branch', 'Latest commit', 'Upstream', 'Ahead / Behind'], [
        ['● main', 'Improve repository discovery', 'origin/main', '0 / 0'],
        ['feature/quiet-workspace', 'Refine commit list spacing', 'origin/feature/quiet-workspace', '3 / 1'],
        ['fix/lfs-locks', 'Refresh lock ownership', 'origin/fix/lfs-locks', '1 / 0'],
        ['docs/keyboard-guide', 'Document branch shortcuts', '—', '—'],
        ['archive/old-toolbar', 'Earlier toolbar layout', 'origin/archive/old-toolbar [gone]', '—'],
    ], [230, 285, 285, 112], selected=1)
    c.line(24, 303, 936, 303)
    c.text(24, 333, 'feature/quiet-workspace', size=14, weight=600)
    c.text(24, 357, 'a41c8d2 · Lena Ortiz · 18 minutes ago · created 2 days ago', size=12, color=MUTED)
    c.button(24, 383, 'Switch branch', primary=True)
    c.button(151, 383, 'Push…')
    c.button(237, 383, 'Merge into main')
    c.button(383, 383, 'Advanced merge & rebase…')
    c.text(24, 458, 'Rename · Set upstream · New branch from here · Rebase current onto this · Delete…', size=12, color=PLUM)
    c.text(24, 484, 'Open pull request #148  →  Review Studio', size=12, color=FOREST)


def branch_switch(c):
    c.text(24, 30, 'Branches / Switch to feature/quiet-workspace', size=13, color=MUTED)
    panel(c, 115, 65, 730, 392, 'Switch branch?')
    c.pill(696, 83, 'Local branch')
    note(c, 135, 112, 690, ['Your working copy has uncommitted changes.', 'Choose what to carry to feature/quiet-workspace.'], True)
    for x, title, lines in [
        (135, 'Move changes', ['Keep modifications in the', 'working copy while switching.']),
        (369, 'Stash changes', ['Save staged, unstaged and', 'untracked files before switching.']),
        (603, 'Discard changes…', ['Delete edits and untracked files.', 'Requires another confirmation.'])]:
        c.rect(x, 205, 222, 119, IVORY, r=6)
        c.text(x + 12, 231, title, size=13, weight=600, color=DANGER if x == 603 else FOREST)
        for i, line in enumerate(lines):
            c.text(x + 12, 257 + i * 20, line, size=11, color=MUTED)
    c.text(135, 354, 'Ignored files stay. Unsafe nested repository or submodule work is not discarded.', size=11, color=MUTED)
    c.button(135, 391, 'Cancel')
    c.button(303, 391, 'Stash and switch')
    c.button(483, 391, 'Move changes and switch', primary=True)


def branch_prune(c):
    c.text(24, 31, 'Branches / Prune stale branches', size=13, color=MUTED)
    field(c, 24, 68, 205, 'REMOTE', 'origin')
    c.button(247, 77, 'Preview remote prune')
    c.pill(738, 81, '2 stale remote refs')
    c.table(24, 127, 912, ['Dry run', 'Remote-tracking ref'], [
        ['Prune', 'origin/feature/old-toolbar'], ['Prune', 'origin/fix/menu-shadow']
    ], [135, 777])
    c.text(24, 246, 'Stale local branches', size=14, weight=600)
    c.text(24, 268, 'Merged into HEAD or tracking a deleted upstream.', size=12, color=MUTED)
    c.button(781, 240, 'Scan local')
    c.table(24, 289, 912, ['Select', 'Local branch', 'Reason'], [
        ['☑', 'feature/old-toolbar', 'Merged into HEAD'],
        ['☑', 'fix/menu-shadow', 'Upstream deleted'],
    ], [80, 350, 482])
    c.text(24, 413, '□ Force delete unmerged branches (-D)', size=12, color=DANGER)
    c.text(24, 436, 'Safe delete (-d) skips unmerged branches and reports them.', size=12, color=MUTED)
    c.button(517, 459, 'Cancel')
    c.button(610, 459, 'Prune remote refs')
    c.button(775, 459, 'Prune 2 local', primary=True)


def branch_push(c):
    c.text(24, 31, 'Branches / Push branch', size=13, color=MUTED)
    panel(c, 24, 61, 420, 400, 'Push feature/quiet-workspace')
    field(c, 42, 117, 384, 'REMOTE', 'origin')
    field(c, 42, 185, 384, 'REMOTE BRANCH', 'feature/quiet-workspace')
    c.text(42, 264, '☑ Set tracking upstream after push', size=12, color=FOREST)
    c.text(42, 293, '□ Force with lease', size=12, color=DANGER)
    note(c, 42, 317, 384, ['Force with lease can rewrite a remote branch.', 'Review the ref update before confirming.'], True)
    c.button(42, 412, 'Cancel')
    c.button(137, 412, 'Preview push', primary=True)
    label(c, 476, 90, 'DRY RUN')
    c.text(476, 129, 'origin / feature/quiet-workspace', size=14, weight=600)
    kv(c, 476, 171, [('Local tip', 'a41c8d2'), ('Remote tip', '90e7f4a'), ('Ref update', '90e7f4a → a41c8d2')])
    note(c, 476, 279, 460, ['Preview succeeded. No refs have been changed.', 'Confirming pushes only the selected branch.'])
    c.button(476, 381, 'Confirm push', primary=True)


def worktrees(c):
    c.pill(24, 20, 'Workspace clean')
    c.text(194, 36, '3 linked worktrees', size=12, color=MUTED)
    c.button(611, 17, 'Preview prune')
    c.button(770, 17, 'Create worktree', primary=True)
    c.table(24, 77, 592, ['Worktree / branch', 'State', 'HEAD', 'A / B'], [
        ['GitEye · main (current)', 'Clean', '90e7f4a', '0 / 0'],
        ['giteye-layout · feature/layout', 'Dirty', 'a41c8d2', '3 / 1'],
        ['giteye-release · release/0.9', 'Locked', 'b311e09', '0 / 0'],
    ], [292, 100, 110, 90], selected=1)
    note(c, 24, 237, 592, ['Linked working directories share Git objects, not local edits.', 'Open a worktree to change the active repository.'])
    panel(c, 640, 77, 296, 411, 'Selected worktree')
    c.text(656, 139, 'giteye-layout', size=14, weight=600)
    c.text(656, 164, '../giteye-layout', size=12, mono=True, color=MUTED)
    kv(c, 656, 204, [('Branch', 'feature/layout'), ('Changes', '2 modified · 1 staged'), ('Detached', 'No'), ('Locked', 'No')])
    for x, y, title in [(656, 335, 'Open'), (783, 335, 'Move'), (656, 376, 'Lock'), (783, 376, 'Repair'), (656, 417, 'Remove'), (783, 417, 'Force remove')]:
        c.button(x, y, title, primary=title == 'Open')
    c.text(24, 468, 'Prune previews remove stale metadata, not live worktrees.', size=12, color=MUTED)


def worktree_create(c):
    c.text(24, 30, 'Worktrees / Create worktree', size=13, color=MUTED)
    panel(c, 130, 63, 700, 397, 'Create another working directory')
    field(c, 150, 120, 660, 'WORKTREE PATH', '../giteye-search')
    field(c, 150, 192, 660, 'BRANCH OR COMMIT · OPTIONAL', 'feature/search')
    c.text(150, 276, '☑ Create branch if it does not exist', size=12, color=FOREST)
    label(c, 150, 318, 'COMMAND PREVIEW')
    c.text(150, 347, 'git worktree add -b feature/search ../giteye-search', size=12, mono=True)
    c.button(518, 402, 'Cancel')
    c.button(615, 402, 'Create worktree', primary=True)


def worktree_remove(c):
    c.text(24, 30, 'Worktrees / Review force removal', size=13, color=MUTED)
    panel(c, 130, 65, 700, 402, 'Force remove giteye-layout?')
    note(c, 150, 111, 660, ['This deletes the selected working directory, including local changes.', 'The current worktree cannot be removed.'], True)
    kv(c, 150, 211, [('Path', '../giteye-layout'), ('Status', 'Dirty · unlocked'), ('Changes', '2 modified · 1 staged')])
    c.text(150, 313, 'Dry run: worktree exists and contains modified or staged files.', size=12, mono=True)
    field(c, 150, 344, 410, 'TYPE THE EXACT WORKTREE PATH', '../giteye-layout')
    c.button(150, 413, 'Cancel')
    c.button(571, 413, 'Force remove worktree')


def submodules(c):
    c.button(24, 18, 'Add submodule', primary=True)
    c.button(173, 18, 'Init/update recursive')
    c.button(365, 18, 'Sync recursive')
    c.button(524, 18, 'Refresh foreach')
    c.table(24, 78, 592, ['Path', 'Pinned', 'Current', 'State'], [
        ['packages/ui-kit', 'c829a41', 'c829a41', '3 behind'],
        ['vendor/syntax', '91b2c44', '91b2c44', 'Up to date'],
        ['vendor/icons', '0c41abc', '—', 'Not initialized'],
    ], [215, 110, 110, 157])
    label(c, 24, 245, 'RECURSIVE FOREACH STATUS')
    c.table(24, 266, 592, ['Path', 'Branch / HEAD', 'Changes', 'A / B'], [
        ['packages/ui-kit', 'main', '0', '0 / 3'],
        ['packages/ui-kit/tokens', 'detached 2c4487a', '0', '0 / 0'],
        ['vendor/syntax', 'main', '0', '0 / 0'],
    ], [215, 175, 100, 102])
    panel(c, 640, 78, 296, 410, 'Selected submodule')
    c.text(656, 139, 'ui-kit', size=14, weight=600)
    c.text(656, 163, 'github.com/acme/ui-kit.git', size=11, color=MUTED)
    kv(c, 656, 204, [('Pinned', 'c829a41'), ('Current', 'c829a41'), ('Branch', 'main'), ('Ahead / behind', '0 / 3'), ('Recursive', 'Yes')])
    c.button(656, 357, 'Open')
    c.button(772, 357, 'Track branch')
    c.button(656, 398, 'Init/update')
    c.button(772, 398, 'Pinned update')
    c.button(656, 439, 'Bump parent', primary=True)
    c.text(24, 453, 'Row updates stay local; use recursive actions for nested modules.', size=12, color=MUTED)


def submodule_add(c):
    c.text(24, 30, 'Submodules / Add submodule', size=13, color=MUTED)
    panel(c, 130, 62, 700, 408, 'Link a repository into this workspace')
    field(c, 150, 114, 660, 'REPOSITORY URL', 'https://github.com/acme/ui-kit.git')
    field(c, 150, 182, 320, 'RELATIVE PATH', 'packages/ui-kit')
    field(c, 490, 182, 320, 'BRANCH TO TRACK · OPTIONAL', 'main')
    field(c, 150, 252, 660, 'DISPLAY NAME · OPTIONAL', 'ui-kit')
    c.text(150, 329, 'git submodule add --branch main --name ui-kit --', size=12, mono=True)
    c.text(150, 350, 'https://github.com/acme/ui-kit.git packages/ui-kit', size=12, mono=True)
    c.text(150, 385, 'Commit the generated .gitmodules entry and gitlink in the parent.', size=12, color=MUTED)
    c.button(547, 421, 'Cancel')
    c.button(645, 421, 'Add submodule', primary=True)


def submodule_update(c):
    c.text(24, 30, 'Submodules / Update packages/ui-kit', size=13, color=MUTED)
    panel(c, 24, 67, 440, 390, 'Choose the update target')
    c.text(42, 120, 'Pinned update', size=14, weight=600)
    c.text(42, 147, 'Restore the commit recorded by the parent.', size=12, color=MUTED)
    c.pill(42, 168, 'c829a41 · recorded gitlink')
    c.line(42, 216, 446, 216)
    c.text(42, 247, 'Tracked remote branch', size=14, weight=600)
    c.text(42, 274, 'Fetch and update to the tracked branch tip.', size=12, color=MUTED)
    c.pill(42, 295, 'main · 3 commits available')
    c.text(42, 351, '☑ Include nested submodules', size=12, color=FOREST)
    c.button(42, 397, 'Update to tracked tip', primary=True)
    panel(c, 488, 67, 448, 390, 'Record the change in the parent')
    kv(c, 506, 129, [('Module', 'packages/ui-kit'), ('Old gitlink', 'c829a41'), ('Tracked branch', 'main')])
    note(c, 506, 236, 412, ['Bump parent advances to the tracked branch tip.', 'Review and commit the changed gitlink in Workspace.', 'Nested module changes need their own commits first.'])
    c.button(506, 370, 'Bump parent', primary=True)


SETTINGS_TABS = ['General', 'Remotes', 'Git Hooks', 'Security', 'Integrations']


def repo_settings(c):
    tabs(c, SETTINGS_TABS, 'General')
    c.text(24, 79, 'Repository identity', size=14, weight=600)
    field(c, 24, 107, 420, 'PROJECT NAME · READ ONLY', 'GitEye')
    panel(c, 468, 70, 468, 105, 'Connected remotes')
    c.text(484, 133, '2 remotes configured', size=12, color=MUTED)
    c.button(797, 115, 'Change')
    c.text(24, 210, 'Development workflow', size=14, weight=600)
    kv(c, 24, 246, [('Current branch', 'main')])
    c.button(797, 223, 'Branches')
    c.line(24, 272, 936, 272)
    c.text(24, 301, '☑ Linear history reminder', size=13)
    c.text(440, 301, 'Local reminder to rebase; not a Git enforcement rule.', size=12, color=MUTED)
    c.text(24, 340, '☑ Delete head branches reminder', size=13)
    c.text(440, 340, 'Remind me to remove feature branches after merging.', size=12, color=MUTED)
    note(c, 24, 372, 912, ['Workspace actions only affect GitEye. Files on disk are not deleted.'])
    c.button(24, 447, 'Close workspace')
    c.button(199, 447, 'Remove from GitEye')
    c.text(615, 466, 'Workflow reminders are stored locally.', size=11, color=MUTED)


def settings_hooks(c):
    tabs(c, SETTINGS_TABS, 'Git Hooks')
    panel(c, 24, 75, 912, 158, 'Git Hooks')
    c.pill(42, 127, 'LFS hooks installed')
    c.text(42, 186, 'GitEye reports LFS hook status; it does not edit hook scripts.', size=13, color=MUTED)
    note(c, 24, 267, 912, ['Manage local LFS installation and large-file operations in Git LFS.'])


def settings_security(c):
    tabs(c, SETTINGS_TABS, 'Security')
    panel(c, 24, 75, 912, 220, 'Repository security')
    c.text(42, 138, 'SSH keys and credential helpers belong to this machine, not this repository.', size=13, color=MUTED)
    c.text(42, 168, 'Inspect keys, helpers and authentication tests in global Settings → Security.', size=13, color=MUTED)
    c.button(42, 219, 'Open Security settings', primary=True)


def settings_integrations(c):
    tabs(c, SETTINGS_TABS, 'Integrations')
    panel(c, 24, 75, 912, 286, 'Provider connection')
    c.text(42, 138, 'GitHub · acme/GitEye', size=14, weight=600)
    c.pill(42, 162, 'Provider available')
    c.text(42, 216, 'Provider capability is checked here without loading pull request data eagerly.', size=13, color=MUTED)
    c.text(42, 247, 'Use Connect Provider for repository connection details.', size=12, color=MUTED)
    c.button(42, 296, 'Connect Provider', primary=True)


def remotes(c):
    c.pill(24, 20, 'Current branch · main')
    c.button(802, 17, 'Fetch all', primary=True)
    field(c, 24, 81, 180, 'NEW REMOTE NAME', 'upstream')
    field(c, 224, 81, 527, 'REMOTE URL', 'https://github.com/acme/GitEye.git')
    c.button(774, 91, 'Add remote')
    for y, name, host in [(163, 'origin', 'git@github.com:lena/GitEye.git'), (317, 'upstream', 'https://github.com/acme/GitEye.git')]:
        panel(c, 24, y, 912, 135, name)
        c.text(42, y + 59, 'Fetch   ' + host, size=12, mono=True)
        c.text(42, y + 82, 'Push    ' + host, size=12, mono=True, color=MUTED)
        c.button(574, y + 18, 'Edit URLs')
        c.button(694, y + 18, 'Prune…')
        c.button(798, y + 18, 'Delete…')
        c.text(42, y + 113, 'Fetch   ·   Pull main   ·   Push main   ·   Push branch…   ·   Force-with-lease push…', size=12, color=FOREST)
    c.text(24, 487, 'Push and prune actions show a dry run before confirmation.', size=12, color=MUTED)


def stashes(c):
    field(c, 24, 34, 570, 'STASH MESSAGE · OPTIONAL', 'WIP: refine branch cards')
    c.text(614, 66, '☑ Include untracked', size=12)
    c.button(791, 43, 'Create stash', primary=True)
    for y, ref, message, branch, age in [
        (116, 'stash@{0}', 'Refine branch cards', 'feature/quiet-workspace · a41c8d2', '24 minutes ago'),
        (245, 'stash@{1}', 'Investigate lock ownership', 'fix/lfs-locks · e7b4d12', 'Yesterday'),
        (374, 'stash@{2}', 'WIP on main: keyboard guide', 'main · 90e7f4a', '3 days ago')]:
        panel(c, 24, y, 912, 110, ref)
        c.text(149, y + 28, age, size=12, color=MUTED)
        c.text(42, y + 57, message, size=14, weight=600)
        c.text(42, y + 84, branch, size=12, color=MUTED)
        for x, action in [(570, 'Apply'), (653, 'Pop'), (728, 'Branch…'), (839, 'Drop…')]:
            c.button(x, y + 44, action)


def stash_restore(c):
    c.text(24, 30, 'Stashes / Restore stash@{0}', size=13, color=MUTED)
    panel(c, 130, 70, 700, 375, 'Apply or pop this stash?')
    c.text(150, 134, 'Refine branch cards', size=14, weight=600)
    c.text(150, 162, 'feature/quiet-workspace · a41c8d2', size=12, mono=True, color=MUTED)
    note(c, 150, 191, 660, ['Apply restores changes and keeps the stash.', 'Pop restores changes and removes the stash after a successful apply.', 'If conflicts occur, resolve them in Workspace before continuing.'])
    c.text(150, 316, 'Branch… creates a branch from the stash for separate work.', size=12, color=MUTED)
    c.button(150, 380, 'Cancel')
    c.button(432, 380, 'Apply · keep stash', primary=True)
    c.button(632, 380, 'Pop stash')


def tags(c):
    field(c, 24, 33, 200, 'TAG NAME', 'v0.9.0-rc.1')
    field(c, 244, 33, 200, 'TARGET · DEFAULT HEAD', 'HEAD')
    field(c, 464, 33, 330, 'ANNOTATION · OPTIONAL', 'Quiet workspace release candidate')
    c.button(816, 43, 'Create', primary=True)
    c.table(24, 119, 912, ['Tag', 'Kind', 'Subject', 'Target'], [
        ['v0.8.3', 'Annotated', 'Fix provider connection detection', 'd2719c4'],
        ['v0.9.0-beta.1', 'Annotated', 'Quiet workspace preview', 'b311e09'],
        ['demo-baseline', 'Lightweight', 'Demo repository seed', '710a81c'],
    ], [200, 130, 442, 140], selected=1)
    panel(c, 24, 278, 912, 196, 'v0.9.0-beta.1')
    c.pill(215, 292, 'Annotated')
    c.text(42, 344, 'Quiet workspace preview', size=14)
    c.text(42, 372, 'b311e09 · Lena Ortiz · 2 days ago', size=12, color=MUTED)
    c.button(42, 414, 'Push tag…', primary=True)
    c.button(173, 414, 'Delete remote…')
    c.button(343, 414, 'Delete local…')


def lfs(c):
    tabs(c, ['Tracking & locks', 'Transfers', 'Integrity & cleanup', 'History migration'], 'Tracking & locks')
    c.pill(24, 65, 'Git LFS 3.7 · hooks installed')
    c.text(316, 82, '.git/lfs/objects · 8 concurrent transfers', size=12, color=MUTED)
    c.button(748, 58, 'Install local hooks')
    panel(c, 24, 116, 300, 185, 'Tracked patterns')
    field(c, 40, 169, 170, 'NEW PATTERN', '*.psd')
    c.button(222, 178, 'Track', primary=True)
    c.text(40, 249, '*.psd     .gitattributes', size=12, mono=True)
    c.text(40, 275, 'assets/**                 Untrack', size=12, color=FOREST)
    c.table(344, 116, 592, ['Tracked file', 'Object / Size', 'Action'], [
        ['assets/hero.psd', '9fb1c0a · 24 MB', 'Lock'],
        ['assets/demo.mov', 'a42e7d1 · 82 MB', 'Lock'],
        ['assets/logo.psd', '4a72e09 · 6 MB', 'Locked'],
    ], [280, 210, 102])
    label(c, 24, 336, 'REMOTE FILE LOCKS · ORIGIN')
    c.button(803, 314, 'Refresh')
    c.table(24, 356, 912, ['File', 'Owner', 'Lock ID', 'Action'], [
        ['assets/logo.psd', 'You · 18 minutes ago', '117', 'Unlock'],
        ['assets/cover.psd', 'Noah · 2 hours ago', '112', 'Force unlock…'],
    ], [380, 260, 110, 162])
    c.text(24, 483, 'Lock file: assets/hero.psd   ·   Remote: origin   ·   Lock file', size=12, color=FOREST)


def lfs_transfer(c):
    tabs(c, ['Tracking & locks', 'Transfers', 'Integrity & cleanup', 'History migration'], 'Transfers')
    panel(c, 24, 73, 428, 414, 'Transfer objects')
    field(c, 42, 127, 392, 'OPERATION', 'Fetch  ▾     Pull / Push')
    field(c, 42, 195, 185, 'REMOTE', 'origin')
    field(c, 247, 195, 187, 'REF', 'main')
    field(c, 42, 263, 185, 'INCLUDE PATHS', 'assets/**')
    field(c, 247, 263, 187, 'EXCLUDE PATHS', '*.mov')
    c.text(42, 345, '□ All refs / objects', size=12)
    c.button(42, 414, 'Preview and start', primary=True)
    label(c, 484, 100, 'TRANSFER PREVIEW')
    c.text(484, 141, 'git lfs fetch origin main', size=13, mono=True)
    c.text(484, 171, '--include=assets/** --exclude=*.mov', size=12, mono=True)
    note(c, 484, 211, 452, ['Fetch downloads objects without changing files.', 'Pull populates files in the working tree.', 'Push uploads objects for the chosen ref or all refs.'])
    c.text(484, 348, 'Review the exact command before queuing the transfer.', size=12, color=MUTED)
    c.button(484, 414, 'Confirm LFS fetch', primary=True)


def lfs_cleanup(c):
    tabs(c, ['Tracking & locks', 'Transfers', 'Integrity & cleanup', 'History migration'], 'Integrity & cleanup')
    panel(c, 24, 74, 438, 395, 'Integrity repair')
    field(c, 42, 133, 402, 'FSCK REVISION · DEFAULT HEAD', 'HEAD')
    c.text(42, 218, 'Verify LFS pointers and object contents.', size=12, color=MUTED)
    c.button(42, 267, 'Preview and run fsck', primary=True)
    panel(c, 486, 74, 450, 395, 'Prune local LFS objects')
    c.text(504, 140, '☑ Verify objects exist remotely', size=13)
    c.text(504, 182, '□ Force prune', size=13, color=DANGER)
    note(c, 504, 215, 414, ['Review the dry run before deleting local objects.', 'Remote verification is enabled.'], True)
    c.button(504, 331, 'Preview and prune')
    c.text(504, 414, 'Preview → Review command → Confirm → Activity', size=11, color=MUTED)


def lfs_migration(c):
    tabs(c, ['Tracking & locks', 'Transfers', 'Integrity & cleanup', 'History migration'], 'History migration')
    field(c, 24, 88, 420, 'MODE', 'Import into LFS  ▾   / Export from LFS')
    field(c, 24, 162, 420, 'INCLUDE PATTERN · REQUIRED', '*.psd')
    field(c, 24, 236, 420, 'EXCLUDE PATTERN', 'archive/**')
    c.button(24, 323, 'Preview history rewrite')
    note(c, 476, 72, 460, ['This rewrites commit history.', 'A clean working tree is required.', 'GitEye creates a recovery branch before starting.'], True)
    label(c, 476, 205, 'PREVIEW SCOPE')
    kv(c, 476, 242, [('Branch', 'feature/assets'), ('Include', '*.psd'), ('Exclude', 'archive/**')])
    note(c, 476, 344, 460, ['Only the checked-out branch is migrated.', 'No remote refs are fetched.', 'Review preview, then confirm the history rewrite.'])
    c.text(24, 464, 'Use the recovery branch to retain the pre-migration history.', size=12, color=MUTED)


ARCH_TOOLS = ['Commit search', 'File history', 'Blame', 'Grep', 'Pickaxe', 'Reflog', 'Lost commits']


def archaeology(c, tool):
    c.rect(0, 0, 178, 512, SURFACE)
    for i, item in enumerate(ARCH_TOOLS):
        y = 23 + i * 51
        if item == tool:
            c.rect(12, y - 8, 154, 38, '#e1e7dc', r=5)
        c.text(24, y + 15, item, size=12, color=FOREST if item == tool else MUTED, weight=600 if item == tool else 400)
    c.text(24, 466, 'Read-only Git tools', size=11, color=MUTED)
    x = 202
    c.text(x, 32, tool, size=14, weight=600)
    if tool in ['Reflog', 'Lost commits']:
        c.text(x, 62, 'Recent HEAD positions' if tool == 'Reflog' else 'Unreachable commits outside the reflog · bounded fsck discovery', size=12, color=MUTED)
        if tool == 'Reflog':
            headers = ['Commit', 'Selector', 'Action']
            rows = [['a41c8d2', 'HEAD@{0}', 'commit: Refine commit list spacing'], ['90e7f4a', 'HEAD@{1}', 'checkout: main → feature/layout'], ['b311e09', 'HEAD@{2}', 'reset: moving to HEAD~1']]
            widths = [110, 140, 484]
        else:
            field(c, x, 87, 120, 'RESULT LIMIT', '50  ▾')
            headers = ['Commit', 'Author', 'Subject']
            rows = [['40d92ab', 'Lena Ortiz', 'Explore compact branch rows'], ['2f911a8', 'Noah Bell', 'Earlier empty state copy']]
            widths = [110, 160, 464]
        c.table(x, 155, 734, headers, rows, widths)
        note(c, x, 319, 734, ['Discovery only: copy a commit ID and decide whether to recover it elsewhere.', 'No branches or files are modified by this view.'])
        return
    names = {'Commit search': ('QUERY', 'branch switch'), 'File history': ('FILE PATH', 'src/components/branches/BranchList.tsx'), 'Blame': ('FILE PATH', 'src/lib/branch-push.ts'), 'Grep': ('QUERY', 'forceWithLease'), 'Pickaxe': ('NEEDLE', 'forceWithLease')}
    name, value = names[tool]
    field(c, x, 77, 480, name, value)
    field(c, 702, 77, 110, 'LIMIT', '50  ▾')
    c.button(836, 88, 'Run', primary=True)
    y = 151
    if tool == 'Blame':
        field(c, x, 147, 220, 'REVISION', 'HEAD')
        y = 218
    elif tool == 'Grep':
        field(c, x, 147, 320, 'PATH FILTER', 'src/')
        c.text(550, 178, '☑ Case sensitive', size=12)
        y = 218
    elif tool == 'Pickaxe':
        c.pill(x, 150, '-S literal')
        c.text(x + 118, 166, '-G regex changes', size=12, color=MUTED)
        y = 204
    if tool == 'Blame':
        c.table(x, y, 734, ['Commit / author', 'Line', 'Content'], [
            ['a41c8d2 · Lena', '42', 'const request = {'], ['a41c8d2 · Lena', '43', '  remote, localBranch, remoteBranch,'], ['b311e09 · Noah', '44', '  forceWithLease, setUpstream,'], ['b311e09 · Noah', '45', '};'],
        ], [190, 60, 484])
    elif tool == 'Grep':
        c.table(x, y, 734, ['Path', 'Line', 'Match'], [
            ['src/lib/branch-push.ts', '44', 'forceWithLease, setUpstream'], ['src/components/branches/BranchList.tsx', '184', 'forceWithLease: false'],
        ], [350, 60, 324])
    else:
        c.table(x, y, 734, ['Commit', 'Author', 'Subject'], [
            ['a41c8d2', 'Lena Ortiz', 'Review branch switch choices'], ['e7b4d12', 'Noah Bell', 'Preserve tracking on branch push'], ['b311e09', 'Lena Ortiz', 'Add safe branch activation'],
        ], [110, 135, 489])
    c.text(x, 446, '3 results · limit 50' if tool != 'Grep' else '2 content matches · tracked files only', size=12, color=MUTED)
    c.text(x, 480, {'Commit search': 'Search commit subjects and bodies without changing the working copy.', 'File history': 'Follow this tracked path through recent commits.', 'Blame': 'Line ownership at the selected revision; result count is bounded.', 'Grep': 'Search tracked file contents with optional path and case filtering.', 'Pickaxe': 'Find commits that added or removed this text; switch modes for regex.'}[tool], size=11, color=MUTED)


def diagnostics(c):
    tabs(c, ['Guided bisect', 'Repository health'], 'Guided bisect')
    panel(c, 24, 72, 438, 413, 'Start a bisect')
    field(c, 42, 128, 402, 'BAD REVISION', 'HEAD')
    field(c, 42, 199, 402, 'GOOD REVISIONS · COMMA OR NEWLINE SEPARATED', 'v0.8.3')
    field(c, 42, 270, 402, 'PATH LIMIT · OPTIONAL', 'src/components/branches/')
    note(c, 42, 331, 402, ['Bisect checks out commits and moves HEAD.', 'Save or stash local work before starting.'], True)
    c.button(42, 430, 'Start bisect…', primary=True)
    label(c, 494, 100, 'HOW THE SESSION WORKS')
    for i, (title, detail) in enumerate([('1  Select the range', 'Mark a known bad tip and at least one good revision.'), ('2  Test each checkout', 'Mark the current revision good, bad, or skip it.'), ('3  Find the first bad commit', 'Inspect the result and reset to your original branch.')]):
        y = 145 + i * 100
        c.text(494, y, title, size=14, weight=600)
        c.text(494, y + 27, detail, size=12, color=MUTED)


def bisect_active(c):
    tabs(c, ['Guided bisect', 'Repository health'], 'Guided bisect')
    c.pill(24, 67, 'Bisect active · detached HEAD', fill='#eee3d7', color=DANGER)
    c.text(24, 135, 'Test the current checkout, then mark the result.', size=14, weight=600)
    kv(c, 24, 180, [('Current revision', 'e7b4d12'), ('Subject', 'Preserve tracking on branch push'), ('Original branch', 'main')])
    field(c, 24, 287, 412, 'MARK REVISION · OPTIONAL, DEFAULT CURRENT', 'Current checkout')
    c.button(24, 357, 'Good', primary=True)
    c.button(111, 357, 'Bad')
    c.button(192, 357, 'Skip')
    panel(c, 476, 109, 460, 278, 'Bisect log')
    for i, line in enumerate(['git bisect start HEAD v0.8.3', '# bad: 90e7f4a Improve discovery', '# good: d2719c4 Provider detection', '# checkout: e7b4d12', 'Bisecting: 6 revisions left to test']):
        c.text(494, 169 + i * 31, line, size=12, mono=True, color=FOREST if i == 4 else MUTED)
    c.line(24, 411, 936, 411)
    c.text(24, 443, 'Finished or need to stop? Reset restores the original branch.', size=12, color=MUTED)
    c.button(719, 438, 'Reset bisect…')


def repository_health(c):
    tabs(c, ['Guided bisect', 'Repository health'], 'Repository health')
    panel(c, 24, 72, 286, 404, 'Object integrity')
    c.text(42, 134, '☑ Full object check', size=12)
    c.text(42, 172, '□ Strict mode', size=12)
    c.button(42, 215, 'Run fsck', primary=True)
    c.line(42, 275, 292, 275)
    c.pill(42, 295, 'Completed')
    c.text(42, 350, 'No object errors reported.', size=12)
    c.text(42, 379, '1 dangling commit found.', size=12, color=MUTED)
    panel(c, 334, 72, 286, 404, 'Maintenance')
    field(c, 352, 130, 250, 'MODE', 'git maintenance run  ▾')
    c.text(352, 208, 'Alternative: git gc', size=12, color=MUTED)
    c.button(352, 252, 'Run maintenance…')
    note(c, 352, 311, 250, ['Rewrites object storage.', 'Unreachable objects can expire.', 'Requires confirmation.'], True)
    panel(c, 644, 72, 292, 404, 'Signature verification')
    field(c, 662, 130, 256, 'COMMIT OR TAG', 'v0.8.3')
    c.button(662, 207, 'Verify signature', primary=True)
    c.line(662, 267, 918, 267)
    c.pill(662, 287, 'Good signature')
    c.text(662, 340, 'Lena Ortiz', size=13, weight=600)
    c.text(662, 367, 'SSH signing key', size=12, color=MUTED)
    c.text(662, 394, 'SHA256:8V…pQ', size=12, mono=True, color=MUTED)


def custom_command(c):
    c.text(24, 29, 'Repository: /projects/GitEye', size=12, color=MUTED)
    c.rect(24, 51, 912, 51, SURFACE, r=6)
    c.text(40, 82, 'git', size=13, mono=True, color=FOREST)
    c.text(82, 82, 'log --oneline -5', size=13, mono=True)
    c.button(737, 60, 'Clear')
    c.button(831, 60, 'Run', primary=True)
    label(c, 24, 139, 'COMMAND HISTORY · NEWEST FIRST')
    c.text(24, 179, '$ git status --short', size=12, mono=True, color=FOREST)
    c.rect(24, 194, 912, 72, SURFACE, r=5)
    c.text(40, 222, ' M src/components/branches/BranchList.tsx', size=12, mono=True)
    c.text(40, 246, '?? plans/quiet-workspace/', size=12, mono=True)
    c.text(24, 308, '! git show missing-ref', size=12, mono=True, color=DANGER)
    c.rect(24, 324, 912, 93, '#f3eae3', r=5)
    c.text(40, 352, '[stderr] fatal: ambiguous argument missing-ref:', size=12, mono=True, color=DANGER)
    c.text(40, 378, 'unknown revision or path not in the working tree.', size=12, mono=True, color=DANGER)
    c.text(24, 468, 'Commands run in this repository. Recognized destructive commands require confirmation.', size=12, color=MUTED)


def custom_destructive(c):
    c.text(24, 30, 'Custom Command / Confirmation', size=13, color=MUTED)
    panel(c, 130, 87, 700, 330, 'Run destructive Git command?')
    note(c, 150, 143, 660, ['This command can permanently delete data.', 'Review the repository and arguments before continuing.'], True)
    c.text(150, 257, 'GitEye · /projects/GitEye', size=12, color=MUTED)
    c.text(150, 291, 'git reset --hard HEAD~1', size=14, mono=True, color=DANGER)
    c.button(492, 360, 'Cancel')
    c.button(624, 360, 'Run anyway')


PAGES = []


def page(id, title, source, description, draw):
    PAGES.append(dict(id=id, title=title, group='Repository', source=source, description=description, draw=draw))


BRANCH = 'src/components/branches/'
REPO = 'src/components/repository/'
WORKSPACE = 'src/components/workspaces/WorktreesSubmodules.tsx'
LOCAL = REPO + 'LocalGitViews.tsx'
page('branches', 'Branches', BRANCH + 'BranchList.tsx', 'Local and remote refs with tracking, freshness and branch actions.', branches)
page('branch-switch', 'Branches · Switch with local changes', BRANCH + 'BranchSwitchDialog.tsx', 'Choose whether to move, stash or explicitly discard local changes when switching.', branch_switch)
page('branch-prune', 'Branches · Prune stale refs', BRANCH + 'BranchPruneDialog.tsx', 'Review remote dry-run results and select stale local branches for safe deletion.', branch_prune)
page('branch-push', 'Branches · Push preview', BRANCH + 'BranchContextMenu.tsx', 'Review the remote, target ref, upstream and lease options before pushing.', branch_push)
page('worktrees', 'Worktrees', WORKSPACE, 'Inspect linked worktrees and open, move, lock, repair or remove the selection.', worktrees)
page('worktree-create', 'Worktrees · Create', WORKSPACE, 'Create a linked directory from an existing revision or a new branch with command preview.', worktree_create)
page('worktree-remove', 'Worktrees · Force removal review', WORKSPACE, 'Review dirty state and type the exact worktree path before force removal.', worktree_remove)
page('submodules', 'Submodules', WORKSPACE, 'Compare pinned and current commits alongside recursive foreach status and module actions.', submodules)
page('submodule-add', 'Submodules · Add', WORKSPACE, 'Set the URL, relative path, optional tracking branch and display name before linking a module.', submodule_add)
page('submodule-update', 'Submodules · Update and bump', WORKSPACE, 'Distinguish a pinned checkout from a tracked-branch update and parent gitlink bump.', submodule_update)
page('repo-settings', 'Repository Settings', REPO + 'RepositorySettings.tsx', 'Repository identity, local workflow reminders and non-destructive workspace removal controls.', repo_settings)
page('repo-settings-hooks', 'Repository Settings · Git Hooks', REPO + 'RepositorySettings.tsx', 'Inspect LFS hook status without suggesting unsupported hook-script editing.', settings_hooks)
page('repo-settings-security', 'Repository Settings · Security', REPO + 'RepositorySettings.tsx', 'Route machine-wide keys, credential helpers and authentication tests to global security settings.', settings_security)
page('repo-settings-integrations', 'Repository Settings · Integrations', REPO + 'RepositorySettings.tsx', 'Inspect provider capability and enter the dedicated provider connection destination.', settings_integrations)
page('remotes', 'Remotes', LOCAL, 'Manage fetch and push URLs, add remotes and preview remote push or prune actions.', remotes)
page('stashes', 'Stashes', LOCAL, 'Save work including untracked files, then apply, pop, branch or drop a stash.', stashes)
page('stash-restore', 'Stashes · Restore choices', LOCAL, 'Make stash retention and conflict behavior explicit before restoring work.', stash_restore)
page('tags', 'Tags', LOCAL, 'Create lightweight or annotated tags and review push and deletion actions for an existing tag.', tags)
page('lfs', 'Git LFS · Tracking and locks', LOCAL, 'Inspect tracked patterns and objects, configure hooks and coordinate remote file locks.', lfs)
page('lfs-transfer', 'Git LFS · Transfers', LOCAL, 'Preview fetch, pull or push with remote, ref and include or exclude scope.', lfs_transfer)
page('lfs-cleanup', 'Git LFS · Integrity and cleanup', LOCAL, 'Preview object integrity repair and remote-verified pruning before execution.', lfs_cleanup)
page('lfs-migration', 'Git LFS · History migration', LOCAL, 'Scope an import or export rewrite to the checked-out branch with recovery and confirmation safeguards.', lfs_migration)
for tool, id in [('Commit search', 'archaeology'), ('File history', 'archaeology-files'), ('Blame', 'archaeology-blame'), ('Grep', 'archaeology-grep'), ('Pickaxe', 'archaeology-pickaxe'), ('Reflog', 'archaeology-reflog'), ('Lost commits', 'archaeology-lost')]:
    page(id, 'Search & Archaeology · ' + tool, REPO + 'ArchaeologyView.tsx', 'Read-only ' + tool.lower() + ' with native Git results and explicit query scope.', lambda c, tool=tool: archaeology(c, tool))
page('diagnostics', 'Diagnostics & Bisect', REPO + 'DiagnosticsView.tsx', 'Start a bounded regression search from known good and bad revisions with optional path limits.', diagnostics)
page('bisect-active', 'Diagnostics · Active bisect', REPO + 'DiagnosticsView.tsx', 'Test the current checkout, mark good, bad or skip, and reset to the original branch.', bisect_active)
page('repository-health', 'Diagnostics · Repository health', REPO + 'DiagnosticsView.tsx', 'Run object checks, deliberate maintenance and commit or tag signature verification.', repository_health)
page('custom-command', 'Custom Command', REPO + 'CustomCommandView.tsx', 'Run repository-scoped Git commands and inspect successful output or stderr in local history.', custom_command)
page('custom-command-confirm', 'Custom Command · Destructive confirmation', REPO + 'CustomCommandView.tsx', 'Review the exact command and repository before executing a destructive operation.', custom_destructive)


def branch_grid(c):
    tabs(c, ['Local branches · 5', 'Remote branches · 8', 'Tags · 4'], 'Local branches · 5')
    c.button(648, 62, 'List / Grid')
    c.button(756, 62, 'Prune')
    c.button(832, 62, 'New branch', primary=True)
    cards = [
        ('main', 'Current branch', 'Improve repository discovery', 'origin/main · in sync', '18 minutes ago'),
        ('feature/quiet-workspace', '3 ahead · 1 behind', 'Refine commit list spacing', 'origin/feature/quiet-workspace', '24 minutes ago'),
        ('fix/lfs-locks', '1 ahead', 'Refresh lock ownership', 'origin/fix/lfs-locks', 'Yesterday'),
        ('docs/keyboard-guide', 'No upstream', 'Document branch shortcuts', 'Created 3 days ago', '2 days ago'),
        ('archive/old-toolbar', 'Upstream gone', 'Earlier toolbar layout', 'origin/archive/old-toolbar', '45 days ago'),
    ]
    for i, (name, state, subject, tracking, age) in enumerate(cards):
        x, y = 24 + (i % 3) * 310, 119 + (i // 3) * 177
        c.rect(x, y, 292, 158, '#e7ecdf' if i == 0 else SURFACE, r=7)
        c.text(x + 14, y + 27, name, size=12, weight=600)
        c.pill(x + 14, y + 42, state)
        c.text(x + 14, y + 91, subject, size=11)
        c.text(x + 14, y + 114, tracking, size=10, color=MUTED)
        c.text(x + 14, y + 139, age, size=11, color=MUTED)
    c.text(24, 488, 'Double-click to activate · Branch context menu keeps the same actions as List view.', size=12, color=MUTED)


def branch_create(c):
    c.text(24, 30, 'Branches / New branch from main', size=13, color=MUTED)
    panel(c, 130, 85, 700, 318, 'Create branch')
    c.text(150, 145, 'Start a new line of work from an existing ref.', size=13, color=MUTED)
    field(c, 150, 188, 660, 'BRANCH NAME', 'feature/search-polish')
    kv(c, 150, 281, [('Starting ref', 'main · 90e7f4a')])
    c.button(518, 346, 'Cancel')
    c.button(615, 346, 'Create branch', primary=True)


def branch_delete(c):
    c.text(24, 30, 'Branches / Delete fix/lfs-locks', size=13, color=MUTED)
    panel(c, 130, 65, 700, 404, 'Delete branch')
    c.text(150, 128, 'Local ref: fix/lfs-locks', size=14, weight=600)
    c.text(150, 158, 'The current branch cannot be deleted.', size=12, color=MUTED)
    c.line(150, 181, 810, 181)
    c.text(150, 215, '□ Force delete (not fully merged)', size=13, color=DANGER)
    c.text(175, 243, 'Unmerged commits may become unreachable; recovery relies on reflog.', size=12, color=MUTED)
    c.text(150, 286, '☑ Also delete tracking remote branch', size=13)
    c.text(175, 314, 'origin/fix/lfs-locks', size=12, mono=True, color=MUTED)
    note(c, 150, 336, 660, ['Remote deletion is previewed and runs first, preserving the local ref if it fails.'])
    c.button(481, 414, 'Cancel')
    c.button(588, 414, 'Delete local + remote')


def worktree_maintenance(c):
    c.text(24, 30, 'Worktrees / Metadata and location', size=13, color=MUTED)
    panel(c, 24, 66, 438, 405, 'Move or lock a worktree')
    field(c, 42, 124, 402, 'NEW WORKTREE PATH', '../giteye-layout-review')
    c.text(42, 200, 'Current location: ../giteye-layout', size=12, color=MUTED)
    c.button(42, 233, 'Review move…', primary=True)
    field(c, 42, 300, 402, 'OPTIONAL LOCK REASON', 'Keep for release verification')
    c.button(42, 378, 'Lock worktree')
    panel(c, 486, 66, 450, 405, 'Repair and prune previews')
    label(c, 504, 127, 'REPAIR · ../GITEYE-LAYOUT')
    c.text(504, 162, 'Review linked-worktree administrative paths.', size=12)
    c.button(504, 195, 'Preview repair')
    c.button(673, 195, 'Repair…')
    c.line(504, 253, 918, 253)
    label(c, 504, 284, 'PRUNE STALE METADATA')
    c.text(504, 320, '../giteye-old-demo · no longer on disk', size=12, mono=True)
    c.text(504, 350, 'Pruning does not remove a live working directory.', size=12, color=MUTED)
    c.button(504, 394, 'Preview prune')
    c.button(673, 394, 'Prune stale…')


page('branches-grid', 'Branches · Grid view', BRANCH + 'BranchList.tsx', 'A compact card alternative preserves ref freshness, tracking and branch actions.', branch_grid)
page('branch-create', 'Branches · Create', BRANCH + 'BranchList.tsx', 'Create a named local branch from an existing ref.', branch_create)
page('branch-delete', 'Branches · Delete local and remote', BRANCH + 'BranchDeleteDialog.tsx', 'Review force deletion and optional tracked remote removal while retaining a local recovery point on failure.', branch_delete)
page('worktree-maintenance', 'Worktrees · Move, lock and repair', WORKSPACE, 'Review location changes, lock reasons and dry-run repair or stale metadata pruning.', worktree_maintenance)
