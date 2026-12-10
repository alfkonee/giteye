IVORY = '#fbfaf6'
SURFACE = '#f0f1eb'
FOREST = '#345c48'
PLUM = '#684a64'
MUTED = '#788077'
BORDER = '#d9dcd3'


def label(c, x, y, text):
    c.text(x, y, text, 11, MUTED, 500)


def box(c, x, y, w, h, title=None):
    c.rect(x, y, w, h, SURFACE, 8)
    if title:
        c.text(x + 16, y + 26, title, 14, weight=500)


def field(c, x, y, w, title, value):
    label(c, x, y, title)
    c.rect(x, y + 9, w, 34, IVORY, 5)
    c.text(x + 12, y + 31, value, 12)


def settings(c, active, subtitle):
    c.text(22, 29, 'System preferences', 14, weight=500)
    c.text(22, 51, subtitle, 12, MUTED)
    c.button(650, 15, 'Discard changes')
    c.button(791, 15, 'Save preferences', primary=True)
    c.line(0, 68, 960, 68)
    for i, title in enumerate(['General', 'Appearance', 'Git Toolchain', 'AI Provider', 'Security', 'About']):
        y = 96 + i * 42
        if title == active:
            c.rect(12, y - 21, 155, 34, '#e4e9de', 5)
            c.rect(12, y - 17, 3, 26, FOREST, 1)
        c.text(28, y, title, 12, FOREST if title == active else MUTED, 500 if title == active else 400)
    c.line(180, 68, 180, 512)


def hub(c):
    c.text(24, 30, 'Your repositories', 16, weight=500)
    c.text(24, 53, 'Pick up where you left off.', 12, MUTED)
    c.button(630, 15, 'Open folder')
    c.button(745, 15, 'New repo')
    c.button(845, 15, 'Clone', primary=True)
    c.rect(24, 74, 912, 34, SURFACE, 5)
    c.text(38, 96, 'Search repositories by name or path…', 12, MUTED)
    label(c, 24, 138, 'FAVORITES · 3')
    for x, name, path, branch, relationship in [
        (24, 'GitEye', '~/Code/GitEye', 'quiet-workspace', 'Desktop client'),
        (334, 'Platform', '~/Code/Platform', 'master', 'Backend services'),
        (644, 'Platform / ui', '~/Code/Platform/ui', 'main', 'Submodule of Platform')]:
        box(c, x, 151, 292, 119)
        c.text(x + 15, 178, name, 14, weight=500)
        c.text(x + 260, 178, '★', 13, PLUM)
        c.text(x + 15, 201, path, 11, MUTED, mono=True)
        c.text(x + 15, 225, relationship, 11, MUTED)
        c.line(x + 15, 237, x + 277, 237)
        c.text(x + 15, 255, branch, 11, FOREST, mono=True)
        c.text(x + 219, 255, '2h ago', 11, MUTED)
    label(c, 24, 304, 'RECENTLY OPENED')
    c.text(811, 304, 'List  /  Grid', 11, FOREST)
    c.table(24, 319, 912, ['Repository', 'Location', 'Branch', 'Last opened'], [
        ['atlas-web', '~/Code/atlas-web', 'main', 'Yesterday'],
        ['design-system', '~/Code/design-system', 'tokens', '2 days ago'],
        ['↳ design-system-preview', '~/Code/design-preview', 'preview', '3 days ago']], [230, 340, 200, 142], selected=-1)
    c.text(24, 477, 'Git 2.50.1 installed', 11, FOREST)
    c.text(344, 477, '6 remote connections', 11, MUTED)
    c.text(670, 477, '18 commits this week', 11, MUTED)


def hub_list(c):
    c.text(24, 31, 'Repositories / list', 16, weight=500)
    c.rect(24, 55, 620, 34, SURFACE, 5)
    c.text(37, 77, 'platform', 12)
    c.pill(664, 61, 'List selected')
    c.button(818, 55, 'Open folder')
    label(c, 24, 121, 'FAVORITES')
    c.table(24, 137, 912, ['Repository', 'Relationship', 'Branch', 'Opened'], [
        ['★ Platform', 'Root repository', 'master', 'Today'],
        ['    ↳ ui', 'Submodule · Platform', 'main', 'Today'],
        ['    ↳ release-check', 'Worktree · Platform', 'release/2.4', 'Yesterday']], [310, 270, 190, 142], selected=1)
    label(c, 24, 292, 'RECENTS · 2 MATCHES')
    c.table(24, 308, 912, ['Repository', 'Path', 'Last opened', ''], [
        ['platform-docs', '~/Code/platform-docs', '2 days ago', '•••'],
        ['platform-sandbox', '~/Code/platform-sandbox', '1 week ago', '•••']], [260, 370, 200, 82], selected=-1)
    box(c, 701, 397, 235, 94)
    c.text(716, 422, 'Repository actions', 12, weight=500)
    c.text(716, 447, 'Add to favorites', 12, FOREST)
    c.text(716, 473, 'Remove from recents', 12, PLUM)


def empty_hub(c):
    c.text(25, 32, 'Repository Hub', 16, weight=500)
    c.text(25, 54, 'Your local workspaces, in one place.', 12, MUTED)
    c.line(24, 79, 936, 79)
    box(c, 125, 125, 710, 248)
    c.path('M 460 162 L 460 198 M 460 177 C 460 190 487 174 487 162', FOREST, 2)
    c.dot(460, 159, 5, FOREST)
    c.dot(487, 157, 5, PLUM)
    c.dot(460, 202, 5, FOREST)
    c.text(320, 239, 'Bring your first repository into focus', 16, weight=500)
    c.text(284, 266, 'Open an existing folder, start a project, or clone a remote.', 12, MUTED)
    c.button(260, 300, 'Open folder', primary=True)
    c.button(391, 300, 'New repository')
    c.button(549, 300, 'Clone remote')
    c.text(234, 422, 'Already in a terminal? Install the optional launcher in Settings → General.', 12, MUTED)
    c.text(390, 453, 'giteye .', 13, FOREST, mono=True)


def open_repo(c):
    c.text(24, 31, 'Open a repository', 16, weight=500)
    c.text(24, 55, 'Use a local Git folder, linked worktree, or submodule.', 12, MUTED)
    box(c, 24, 82, 912, 126)
    field(c, 42, 110, 633, 'Repository path', '/home/river/Code/atlas-web')
    c.button(692, 119, 'Browse…')
    c.button(803, 119, 'Open', primary=True)
    c.text(42, 185, 'Press Enter to open. Existing sessions switch without opening a duplicate.', 11, MUTED)
    label(c, 24, 244, 'RECENT LOCATIONS')
    for i, (name, path) in enumerate([('GitEye', '~/Code/GitEye'), ('atlas-web', '~/Code/atlas-web'), ('design-system', '~/Code/design-system')]):
        y = 276 + i * 59
        c.text(41, y, name, 13, weight=500)
        c.text(41, y + 19, path, 11, MUTED, mono=True)
        c.text(889, y + 7, '↗', 14, FOREST)
        c.line(24, y + 32, 936, y + 32)
    c.text(24, 493, 'Folder is not a Git repository? Choose New repository instead.', 11, MUTED)


def create_repo(c):
    c.rect(0, 0, 960, 512, SURFACE)
    box(c, 200, 43, 560, 423)
    c.rect(200, 43, 560, 423, IVORY, 8)
    c.text(224, 77, 'New repository', 16, weight=500)
    c.text(224, 104, 'Choose a folder to initialize with Git.', 12, MUTED)
    c.line(224, 124, 736, 124)
    label(c, 224, 150, 'CHOOSE FOLDER')
    c.text(224, 179, 'Home  /  Code', 12, FOREST)
    for i, name in enumerate(['atlas-web', 'design-system', 'notes', 'weekend-project']):
        y = 195 + i * 35
        if i == 3:
            c.rect(217, y - 2, 526, 33, '#e4e9de', 4)
        c.text(235, y + 19, '▱  ' + name, 12)
    c.line(224, 346, 736, 346)
    c.text(224, 370, '~/Code/weekend-project', 12, FOREST, mono=True)
    c.text(224, 392, 'Existing files stay in place; a new .git directory is created.', 11, MUTED)
    c.button(497, 417, 'Cancel')
    c.button(590, 417, 'Choose folder', primary=True)


def clone_repo(c):
    c.text(24, 31, 'Clone repository', 16, weight=500)
    c.text(24, 54, 'A remote URL, then a local destination.', 12, MUTED)
    box(c, 24, 82, 566, 386)
    c.pill(43, 100, '1  Remote URL')
    c.pill(220, 100, '2  Destination', '#e8e2e7', PLUM)
    field(c, 44, 156, 524, 'Repository URL', 'git@github.com:studio/atlas-web.git')
    c.text(44, 221, 'HTTPS and SSH URLs are supported.', 11, MUTED)
    field(c, 44, 261, 524, 'Destination path', '/home/river/Code/atlas-web')
    c.text(44, 326, 'The destination must be empty or not yet exist.', 11, MUTED)
    c.line(44, 354, 568, 354)
    c.button(323, 382, 'Cancel')
    c.button(416, 382, 'Clone', primary=True)
    label(c, 622, 105, 'AUTHENTICATION')
    c.text(622, 138, 'Use your existing Git credentials', 14, weight=500)
    c.text(622, 165, 'SSH uses your local key and agent.', 12, MUTED)
    c.text(622, 188, 'HTTPS uses your credential helper.', 12, MUTED)
    c.line(622, 215, 928, 215)
    c.text(622, 247, 'Need to check your setup?', 13)
    c.text(622, 274, 'Settings → Security', 12, FOREST)
    c.text(622, 312, 'Clone progress is streamed into', 12, MUTED)
    c.text(622, 335, 'the command log, not a blocking screen.', 12, MUTED)


def stale_recents(c):
    c.rect(0, 0, 960, 512, SURFACE)
    c.rect(176, 86, 608, 335, IVORY, 8)
    c.text(202, 124, 'Remove stale recent repositories?', 16, weight=500)
    c.text(202, 154, 'These folders no longer exist at their saved paths.', 12, MUTED)
    c.table(202, 180, 556, ['Repository', 'Saved location'], [
        ['atlas-old', '~/Code/archive/atlas-old'],
        ['ui-preview', '~/Code/preview-removed']], [180, 376], selected=-1)
    c.text(202, 314, 'Only the Recents entries will be removed.', 12)
    c.text(202, 336, 'No files or repository history will be deleted.', 12, MUTED)
    c.button(514, 368, 'Keep entries')
    c.button(642, 368, 'Remove', primary=True)


def toolchain(c):
    c.text(24, 31, 'Prepare your Git toolchain', 16, weight=500)
    c.text(24, 55, 'Use system tools, select a portable build, or install an isolated user copy.', 12, MUTED)
    for x, title, detail, status in [(24, 'Git', 'Required for repository operations', 'Missing'), (492, 'Git LFS', 'Optional support for large files', 'Optional')]:
        box(c, x, 87, 444, 317, title)
        c.pill(x + 332, 100, status, '#eee6d8', '#866b43')
        c.text(x + 17, 145, detail, 12, MUTED)
        c.line(x + 17, 163, x + 427, 163)
    field(c, 42, 190, 408, 'Version', 'Latest, or e.g. 2.50.1')
    c.text(42, 264, 'Installed only in your user tools directory.', 12, MUTED)
    c.text(42, 285, 'No administrator access is used.', 12, MUTED)
    c.button(42, 321, 'Install Git', primary=True)
    c.button(164, 321, 'Choose portable Git')
    c.text(510, 204, 'Downloads the official archive for this platform', 12)
    c.text(510, 227, 'and enables Git LFS for your user account.', 12)
    c.text(510, 265, 'Install Git first to enable this step.', 12, MUTED)
    c.button(510, 321, 'Install and enable LFS')
    c.text(24, 447, 'Already have Git? Choosing a portable executable does not change your system installation.', 11, MUTED)
    c.text(374, 481, 'Continue without Git LFS →', 12, FOREST)


def cli_offer(c):
    empty_hub(c)
    c.rect(24, 237, 507, 252, IVORY, 8)
    c.rect(24, 237, 4, 252, FOREST, 2)
    c.text(46, 269, 'Use GitEye from your terminal?', 15, weight=500)
    c.text(46, 299, 'Open the current repository with a single command.', 12, MUTED)
    c.rect(46, 318, 463, 43, SURFACE, 5)
    c.text(61, 345, '$ giteye .', 13, FOREST, mono=True)
    c.text(46, 389, 'Installs a launcher in your user directory only.', 12)
    c.text(46, 412, 'PATH and shell profiles are never changed automatically.', 11, MUTED)
    c.button(46, 443, 'Install CLI', primary=True)
    c.button(388, 443, 'Not now')


def general(c):
    settings(c, 'General', 'Work habits, terminal access, and external tools.')
    box(c, 201, 86, 737, 83, 'Background pull request loading')
    c.text(217, 143, 'Keep collaboration data ready while working elsewhere.', 12, MUTED)
    c.rect(874, 111, 42, 22, FOREST, 11)
    c.dot(904, 122, 8, IVORY)
    box(c, 201, 185, 737, 142, 'Command-line launcher')
    c.text(217, 242, 'Open repositories with giteye . from your terminal.', 12)
    c.text(217, 267, '~/.local/bin/giteye', 12, FOREST, mono=True)
    c.button(217, 284, 'Reinstall CLI')
    c.button(359, 284, 'Remove CLI')
    c.pill(805, 202, 'Installed')
    box(c, 201, 343, 737, 146, 'External conflict editor')
    c.text(217, 400, '/usr/bin/code', 12, mono=True)
    c.text(217, 424, 'Device-only setting; excluded from exported preferences.', 11, MUTED)
    c.button(217, 446, 'Choose editor')
    c.button(365, 446, 'Use system default')


def identity_backup(c):
    settings(c, 'General', 'Git author identity and portable preferences.')
    box(c, 201, 86, 737, 220, 'Identity · atlas-web')
    field(c, 217, 141, 332, 'Local user.name', 'River Morgan')
    field(c, 568, 141, 352, 'Local user.email', 'river@example.test')
    c.text(217, 221, 'Effective author: River Morgan · river@example.test', 12, FOREST)
    c.button(627, 253, 'Use global')
    c.button(747, 253, 'Save local identity', primary=True)
    box(c, 201, 324, 737, 164, 'Export / Import')
    c.text(217, 380, 'Include appearance, AI prompts, recent repositories, and favorites.', 12)
    c.text(217, 403, 'API keys, SSH private keys, and credential secrets are never exported.', 11, MUTED)
    c.button(217, 437, 'Export settings', primary=True)
    c.button(375, 437, 'Import settings')


def appearance(c):
    settings(c, 'Appearance', 'Choose a calm interface and a default diff presentation.')
    label(c, 205, 104, 'THEME')
    for i, (name, fill, ink) in enumerate([('Light', IVORY, FOREST), ('Dark', '#303832', '#c4d6bd'), ('System', '#e4e7df', PLUM)]):
        x = 205 + i * 247
        c.rect(x, 122, 231, 131, fill, 7)
        c.rect(x + 12, 137, 45, 99, '#788077', 4)
        for n, w in enumerate([139, 109, 124, 79]):
            c.rect(x + 69, 143 + n * 21, w, 6, ink, 2)
        c.text(x + 12, 277, name, 12, FOREST if i == 0 else MUTED, 500)
    c.pill(357, 260, 'Selected')
    c.line(205, 301, 936, 301)
    label(c, 205, 330, 'DEFAULT DIFF MODE')
    for x, title in [(205, 'Unified'), (578, 'Split')]:
        box(c, x, 347, 358, 121)
        c.text(x + 13, 371, title, 12, weight=500)
        if title == 'Split':
            c.line(x + 176, 384, x + 176, 452)
        for n in range(3):
            c.rect(x + 13, 388 + n * 20, 332, 14, '#e4e9de' if n != 1 else '#ece2de', 2)
    c.text(205, 497, 'Theme and diff mode apply immediately.', 11, MUTED)


def toolchain_settings(c):
    settings(c, 'Git Toolchain', 'Detect, install, and select user-scoped Git and Git LFS versions.')
    box(c, 201, 86, 737, 221, 'Git')
    c.pill(831, 102, 'Ready')
    c.text(217, 145, 'git version 2.50.1', 13, FOREST, mono=True)
    c.text(217, 170, '/usr/bin/git', 12, MUTED, mono=True)
    field(c, 217, 201, 331, 'Install another version', 'Latest')
    c.button(567, 210, 'Install')
    c.button(657, 210, 'Choose portable Git')
    c.text(217, 281, 'Selected tool applies to all GitEye repository operations.', 11, MUTED)
    box(c, 201, 324, 737, 164, 'Git LFS')
    c.pill(831, 340, 'Ready')
    c.text(217, 386, 'git-lfs/3.7.0 · enabled for this user', 13, FOREST, mono=True)
    c.text(217, 413, 'Managed tools: ~/.local/share/GitEye/tools', 11, MUTED, mono=True)
    c.button(217, 441, 'Enable Git LFS')
    c.button(388, 441, 'Use system Git')


def ai_settings(c):
    settings(c, 'AI Provider', 'Configure default assistance without mixing provider credentials.')
    box(c, 201, 86, 737, 273, 'Default AI provider')
    field(c, 217, 139, 278, 'Provider', 'Claude  ▾')
    field(c, 515, 139, 405, 'Model', 'claude-sonnet-4  ▾')
    field(c, 217, 211, 703, 'API key', 'Stored in OS keychain — leave blank to keep current key')
    c.pill(217, 281, 'Keychain configured')
    c.text(406, 297, 'Environment keys take precedence.', 11, MUTED)
    c.button(603, 316, 'Clear stored key')
    c.button(767, 316, 'Save AI settings', primary=True)
    box(c, 201, 375, 737, 113, 'Commit message prompt')
    c.text(217, 430, 'Write a concise commit message describing the intent of the staged diff.', 12)
    c.text(217, 454, 'Prefer imperative mood. Explain why when it is not obvious.', 12, MUTED)
    c.text(749, 476, 'Edit prompt →', 11, FOREST)


def model_picker(c):
    settings(c, 'AI Provider', 'Browse provider models or enter an exact model identifier.')
    box(c, 201, 86, 737, 400, 'Model selection')
    field(c, 217, 140, 703, 'Provider', 'OpenRouter')
    field(c, 217, 207, 703, 'Find a model', 'claude')
    c.table(217, 268, 703, ['Model', 'Context'], [
        ['anthropic/claude-sonnet-4', '200k'],
        ['anthropic/claude-opus-4', '200k'],
        ['anthropic/claude-3.7-sonnet', '200k']], [555, 148], selected=0)
    c.text(217, 418, 'Provider catalog refreshed just now.', 11, MUTED)
    c.button(217, 441, 'Refresh models')
    c.button(674, 441, 'Use custom model ID')


def merge_ai(c):
    settings(c, 'AI Provider', 'Merge Resolver can inherit defaults or use a separate model.')
    box(c, 201, 86, 737, 398, 'Merge Resolver')
    c.text(217, 143, '○ Use default provider and model', 12)
    c.text(217, 175, '● Use a dedicated model', 12, FOREST, 500)
    field(c, 217, 210, 315, 'Provider', 'OpenAI  ▾')
    field(c, 550, 210, 370, 'Model', 'gpt-4o-mini  ▾')
    label(c, 217, 288, 'MERGE RESOLUTION PROMPT')
    c.rect(217, 301, 703, 92, IVORY, 5)
    for i, text in enumerate(['Resolve the selected conflict while preserving both sides’ intent.', 'Respect surrounding code and do not invent unrelated changes.', 'Return only the resolved file content.']):
        c.text(230, 326 + i * 23, text, 12)
    c.text(217, 418, 'Provider keys are shared securely; errors never switch providers.', 11, MUTED)
    c.button(544, 442, 'Restore merge prompt')
    c.button(756, 442, 'Save Merge Resolver', primary=True)


def ssh(c):
    settings(c, 'Security', 'Local SSH keys and the authentication agent.')
    box(c, 201, 86, 737, 396, 'SSH keys')
    c.text(217, 143, '~/.ssh · ssh-keygen available · agent: 1 identity loaded', 12, FOREST, mono=True)
    field(c, 217, 179, 225, 'Key filename', 'id_giteye')
    field(c, 460, 179, 319, 'Comment', 'river@example.test')
    c.button(799, 188, 'Generate', primary=True)
    c.line(217, 244, 920, 244)
    c.text(217, 276, 'id_ed25519', 13, weight=500)
    c.pill(765, 259, 'Loaded in agent')
    c.text(217, 301, 'ssh-ed25519 AAAAC3NzaC1lZDI1… river@example.test', 11, MUTED, mono=True)
    c.text(217, 326, 'SHA256:KX9k…wP2q', 11, MUTED, mono=True)
    c.button(217, 352, 'Copy public key')
    c.button(385, 352, 'Add to agent')
    c.line(217, 402, 920, 402)
    c.text(217, 433, 'Private keys stay on this device.', 12)
    c.text(217, 456, 'Only public key content is available to copy.', 11, MUTED)


def credentials(c):
    settings(c, 'Security', 'Credential helpers for HTTPS remotes in atlas-web.')
    box(c, 201, 86, 737, 394, 'Credential helper')
    field(c, 217, 143, 703, 'Local credential.helper', 'libsecret')
    c.pill(217, 211, 'cache --timeout=3600')
    c.pill(418, 211, 'store')
    c.pill(496, 211, 'libsecret')
    c.pill(602, 211, 'manager-core')
    c.text(217, 274, 'Effective: libsecret     Global: manager-core', 12, mono=True)
    c.text(217, 304, 'Shell-command helpers beginning with ! are rejected.', 12, MUTED)
    c.rect(217, 327, 703, 51, '#e4e9de', 5)
    c.text(232, 357, 'Authentication succeeded for origin · github.com', 12, FOREST)
    c.button(217, 406, 'Test auth')
    c.button(328, 406, 'Clear cache')
    c.button(676, 406, 'Use global')
    c.button(794, 406, 'Save helper', primary=True)
    c.text(217, 463, 'GitEye never displays or stores credential secrets.', 11, MUTED)


def about(c):
    settings(c, 'About', 'Application details and support resources.')
    c.text(205, 110, 'GitEye', 16, FOREST, 500)
    c.text(205, 137, 'A desktop Git client for repositories, worktrees, and reviews.', 12, MUTED)
    c.table(205, 159, 729, ['Application detail', 'Value'], [
        ['Version', '0.12.0-beta.2'], ['Build commit', '8a17c2f'],
        ['Release channel', 'Pre-release'], ['Operating system', 'Linux'],
        ['Tauri runtime', '2.x'], ['Git / LFS', '2.50.1 / 3.7.0']], [260, 469], selected=-1)
    c.button(205, 381, 'Copy app details')
    c.text(205, 440, 'Source code ↗', 12, FOREST)
    c.text(378, 440, 'Release notes ↗', 12, FOREST)
    c.text(566, 440, 'Report an issue ↗', 12, FOREST)
    c.text(205, 481, 'No repository paths, account details, or credentials are copied.', 11, MUTED)


def diagnostic(c):
    c.text(24, 31, 'Diagnostic bundle / preview', 16, weight=500)
    c.pill(753, 15, 'Local only · frozen')
    c.text(24, 56, 'Select records, inspect the exact JSON, then save. Nothing is uploaded.', 12, MUTED)
    box(c, 24, 82, 365, 344, 'Include metadata')
    c.text(41, 144, 'TRACE RECORDS', 11, MUTED)
    for i, text in enumerate(['☑ trace-01 · rust · success · 41 ms', '☐ trace-02 · navigation · 2 ms', '☐ trace-03 · rust · error · 120 ms']):
        c.text(41, 175 + i * 30, text, 12)
    c.line(41, 256, 370, 256)
    c.text(41, 282, 'JOB RECORDS', 11, MUTED)
    c.text(41, 312, '☑ job-01 · success · exit 0', 12)
    c.text(41, 344, '☐ Include recent failure summary', 12)
    c.text(41, 380, 'Commands, paths, original IDs, and', 11, MUTED)
    c.text(41, 399, 'exception text are deliberately omitted.', 11, MUTED)
    box(c, 407, 82, 529, 344, 'Exact JSON to be saved')
    for i, line in enumerate(['{', '  "schemaVersion": 1,', '  "app": { "name": "GitEye" },', '  "traces": [', '    { "id": "trace-01",', '      "category": "rust",', '      "status": "success",', '      "durationMs": 41 }', '  ],', '  "recentFailures": []', '}']):
        c.text(424, 144 + i * 23, line, 12, FOREST if i in [1, 2] else MUTED, mono=True)
    c.button(24, 452, 'Refresh snapshot')
    c.button(215, 452, 'Cancel')
    c.button(721, 452, 'Save previewed JSON', primary=True)


def activity(c):
    c.rect(0, 0, 318, 512, SURFACE)
    c.text(20, 31, 'Activity', 15, weight=500)
    c.text(282, 31, '×', 16, MUTED)
    c.line(0, 50, 318, 50)
    for i, (title, detail, repo, color) in enumerate([
        ('Fetched origin', 'Remote refs updated.', 'atlas-web · 2m ago', FOREST),
        ('Push rejected', 'Remote contains work not present locally.', 'GitEye · 7m ago', PLUM),
        ('Commit created', 'Refresh workspace spacing', 'GitEye · 12m ago', FOREST),
        ('Preferences saved', 'Global preferences persisted.', 'System · 18m ago', MUTED)]):
        y = 66 + i * 103
        c.rect(12, y, 294, 91, IVORY, 6)
        c.dot(28, y + 23, 4, color)
        c.text(42, y + 27, title, 12, weight=500)
        c.text(25, y + 51, detail, 11, MUTED)
        c.text(25, y + 74, repo, 11, color)
    c.text(350, 34, 'Repository Hub', 16, weight=500)
    c.text(350, 58, 'Activity stays visible while you move between repositories.', 12, MUTED)
    for i, name in enumerate(['GitEye', 'atlas-web', 'design-system']):
        box(c, 350, 88 + i * 105, 580, 86, name)
        c.text(366, 144 + i * 105, '~/Code/' + name, 12, MUTED, mono=True)
    c.text(350, 461, 'Completed operations from this session appear in the side panel.', 11, MUTED)


def notices(c):
    c.text(24, 31, 'Operation transcript', 16, weight=500)
    c.text(24, 55, 'Recent completed Git actions, with recovery guidance when needed.', 12, MUTED)
    c.button(821, 15, 'Clear history')
    for y, title, detail, meta, color in [
        (82, 'Fetch completed', 'origin · 3 remote branches updated', 'Git · duration 2s · 1 minute ago', FOREST),
        (180, 'Push failed', 'Remote rejected the update: branch is behind origin/main.', 'Git · duration 1s · 5 minutes ago', PLUM),
        (318, 'Repository opened', 'atlas-web is ready.', 'System · duration <1s · 12 minutes ago', FOREST)]:
        box(c, 24, y, 912, 119 if y == 180 else 82)
        c.dot(45, y + 23, 4, color)
        c.text(61, y + 27, title, 13, color, 500)
        c.text(61, y + 51, detail, 12)
        c.text(61, y + 72, meta, 11, MUTED)
        if y == 180:
            c.text(61, y + 101, 'Fetch, review the incoming commits, then retry the push.', 12, PLUM)
    c.rect(515, 419, 421, 78, '#e4e9de', 7)
    c.text(531, 445, 'Fetching origin…', 13, FOREST, 500)
    c.text(531, 469, 'Git is still working. Views refresh after completion.', 11, MUTED)
    c.rect(515, 493, 210, 3, FOREST, 1)


def palette(c):
    c.rect(0, 0, 960, 512, SURFACE)
    c.rect(148, 32, 664, 453, IVORY, 8)
    c.text(169, 67, 'Search commands, repositories, and views…', 14, MUTED)
    c.pill(746, 47, 'Esc')
    c.line(148, 87, 812, 87)
    label(c, 168, 114, 'REPOSITORIES')
    c.rect(159, 126, 642, 53, '#e4e9de', 5)
    c.text(175, 148, 'Switch to GitEye', 13, FOREST, 500)
    c.text(175, 168, 'Active · Open session · ~/Code/GitEye', 11, MUTED)
    c.text(175, 203, 'Open atlas-web', 13)
    c.text(175, 223, 'Favorite · ~/Code/atlas-web', 11, MUTED)
    label(c, 168, 255, 'NAVIGATION')
    for i, (title, detail) in enumerate([('Open Repo Hub', 'Return to all repositories'), ('Open Settings', 'Configure Git, appearance, and AI'), ('Keyboard shortcuts', 'View and remap global shortcuts')]):
        y = 284 + i * 51
        c.text(175, y, title, 13)
        c.text(175, y + 19, detail, 11, MUTED)
    c.line(148, 436, 812, 436)
    c.text(169, 466, '↑ ↓  Navigate       Enter  Run', 11, MUTED, mono=True)
    c.text(643, 466, 'Ctrl K  Search', 11, FOREST, mono=True)


def palette_search(c):
    c.rect(0, 0, 960, 512, SURFACE)
    c.rect(148, 52, 664, 404, IVORY, 8)
    c.text(170, 88, 'push', 14)
    c.line(148, 108, 812, 108)
    label(c, 169, 139, 'COMMANDS')
    for i, (title, detail) in enumerate([
        ('Push', 'Push the current branch to its upstream'),
        ('Force push with lease', 'Check remote state before overwriting'),
        ('Publish branch', 'Preview and set up a new upstream')]):
        y = 153 + i * 72
        if i == 0:
            c.rect(159, y, 642, 62, '#e4e9de', 5)
        c.text(175, y + 25, title, 13, FOREST if i == 0 else '#252b28', 500)
        c.text(175, y + 47, detail, 11, MUTED)
    c.line(148, 390, 812, 390)
    c.text(169, 419, 'Commands use the active repository: atlas-web', 12, MUTED)
    c.text(169, 441, 'No upstream? GitEye opens the publish preview first.', 11, FOREST)


def command_log(c):
    c.text(20, 29, 'Command log', 15, weight=500)
    c.pill(155, 12, '1 running', '#e8e2e7', PLUM)
    c.button(563, 9, 'All repositories ▾')
    c.button(745, 9, 'Clear output')
    c.text(922, 30, '×', 16, MUTED)
    c.line(0, 48, 960, 48)
    c.rect(0, 49, 252, 430, SURFACE)
    for i, (title, time) in enumerate([('Fetch origin', '11:42'), ('Push main', '11:36'), ('Create commit', '11:31'), ('Open repository', '11:20')]):
        y = 70 + i * 51
        if i == 0:
            c.rect(7, y - 10, 237, 42, '#e4e9de', 4)
        c.dot(20, y + 5, 4, FOREST if i != 1 else PLUM)
        c.text(34, y + 9, title, 12)
        c.text(202, y + 9, time, 10, MUTED)
    c.text(270, 79, 'Fetch origin', 14, weight=500)
    c.pill(395, 61, 'Running')
    c.button(845, 59, 'Cancel')
    c.text(270, 108, 'atlas-web · git fetch --prune origin', 12, mono=True)
    c.text(270, 132, 'kind fetch · took 3.4s · job #0182', 11, MUTED)
    c.line(253, 149, 960, 149)
    for i, (channel, text) in enumerate([
        ('stderr', 'remote: Enumerating objects: 24, done.'),
        ('stderr', 'remote: Counting objects: 100% (24/24), done.'),
        ('stderr', 'remote: Compressing objects: 100% (8/8), done.'),
        ('stderr', 'Receiving objects: 100% (24/24), 6.18 KiB'),
        ('stdout', 'From github.com:studio/atlas-web'),
        ('stdout', '   a34be12..f5c73da  main -> origin/main')]):
        c.text(270, 180 + i * 28, channel, 11, PLUM if channel == 'stderr' else FOREST, mono=True)
        c.text(331, 180 + i * 28, text, 11, mono=True)
    c.text(270, 402, 'Streaming output…', 11, MUTED)
    c.line(0, 479, 960, 479, FOREST, 2)
    c.text(20, 502, 'Drag edge to resize · ` toggles console · Escape closes', 11, MUTED)


def trace(c):
    c.text(20, 29, 'Application trace', 15, weight=500)
    c.pill(179, 12, '1 active')
    c.pill(280, 12, '2 slow', '#eee6d8', '#866b43')
    c.button(477, 9, 'Navigation ▾')
    c.button(639, 9, 'Pause')
    c.button(730, 9, 'Export')
    c.button(825, 9, 'Clear')
    c.text(20, 61, 'Rust IPC, navigation, and frontend events · persisted across restarts', 11, MUTED)
    c.line(0, 79, 960, 79)
    c.table(16, 96, 569, ['Kind', 'Command', 'Status', 'Duration'], [
        ['rust', 'get_status', 'success', '41 ms'],
        ['navigation', 'workspace', 'success', '2 ms'],
        ['rust', 'get_history', 'running', '1.2 s'],
        ['rust', 'fetch', 'success', '2.1 s'],
        ['frontend', 'pane_resize', 'success', '1 ms']], [91, 256, 111, 111], selected=0)
    c.line(601, 80, 601, 512)
    c.text(621, 119, 'get_status', 14, FOREST, 500, mono=True)
    c.text(621, 150, 'Rust · success · 41 ms', 12, MUTED)
    label(c, 621, 193, 'METADATA')
    c.rect(621, 208, 318, 139, SURFACE, 5)
    for i, line in enumerate(['{', '  "repoPath": "~/Code/atlas-web",', '  "includeUntracked": true', '}']):
        c.text(635, 235 + i * 26, line, 11, mono=True)
    c.text(621, 386, 'Started 11:42:08', 11, MUTED)
    c.text(20, 485, 'Ctrl ` opens trace · levels: Rust only / Navigation / Verbose UI', 11, MUTED)


def shortcuts(c):
    c.rect(0, 0, 960, 512, SURFACE)
    c.rect(179, 97, 602, 319, IVORY, 8)
    c.text(202, 133, 'Keyboard shortcuts', 16, weight=500)
    c.text(745, 133, '×', 16, MUTED)
    c.line(179, 154, 781, 154)
    c.text(202, 192, 'Open command palette', 13, weight=500)
    c.text(202, 214, 'Search and run any command or view', 11, MUTED)
    c.pill(658, 181, 'Ctrl + K')
    c.line(201, 238, 759, 238)
    c.text(202, 275, 'Toggle command log console', 13, weight=500)
    c.text(202, 297, 'Show or hide streamed Git activity', 11, MUTED)
    c.pill(635, 261, 'Press keys…', '#e8e2e7', PLUM)
    c.line(179, 328, 781, 328)
    c.text(202, 360, 'Click a binding, then press new keys. Escape cancels.', 11, MUTED)
    c.button(202, 376, 'Reset all')
    c.text(479, 398, 'Duplicate bindings show a conflict warning.', 11, PLUM)


def learning(c):
    c.text(24, 31, 'Getting oriented', 16, weight=500)
    c.text(24, 55, 'A small reference for the first repository session.', 12, MUTED)
    c.rect(24, 82, 234, 406, SURFACE, 7)
    for i, title in enumerate(['1  Prepare Git', '2  Bring a repository', '3  Find your way', '4  Inspect activity']):
        y = 122 + i * 55
        if i == 1:
            c.rect(35, y - 24, 212, 38, '#e4e9de', 4)
        c.text(48, y, title, 12, FOREST if i == 1 else MUTED, 500)
    c.text(282, 111, 'Bring a repository', 15, weight=500)
    c.text(282, 140, 'Three entry points, depending on where your project lives.', 12, MUTED)
    for y, title, detail in [
        (165, 'Open folder', 'You already have a local Git repository.'),
        (258, 'New repository', 'Your folder has files but is not yet tracked by Git.'),
        (351, 'Clone remote', 'The repository lives on GitHub or another remote host.')]:
        box(c, 282, y, 654, 77, title)
        c.text(298, y + 55, detail, 12, MUTED)
    c.text(282, 466, 'Worktrees and submodules can also be opened as repositories.', 11, FOREST)


def learning_commands(c):
    c.text(24, 31, 'Find your way with commands', 16, weight=500)
    c.text(24, 55, 'A reference built around the existing palette and shortcut surfaces.', 12, MUTED)
    box(c, 24, 84, 412, 346, 'One search, three kinds of result')
    for i, (title, detail) in enumerate([
        ('Repositories', 'Switch open sessions or reopen a favorite.'),
        ('Views', 'Jump to Workspace, Branches, or Review Studio.'),
        ('Commands', 'Fetch, push, change theme, or open settings.')]):
        y = 148 + i * 92
        c.text(42, y, title, 13, FOREST, 500)
        c.text(42, y + 24, detail, 11, MUTED)
        if i < 2:
            c.line(42, y + 44, 418, y + 44)
    box(c, 456, 84, 480, 346, 'Keyboard reference')
    for i, (key, action) in enumerate([('Ctrl K', 'Open command search'), ('↑ / ↓', 'Move through results'), ('Enter', 'Run selected command'), ('Escape', 'Close the active overlay'), ('`', 'Show background Git jobs')]):
        y = 143 + i * 50
        c.pill(474, y - 16, key)
        c.text(594, y + 2, action, 12)
    c.text(24, 475, 'Bindings are editable in Keyboard shortcuts. Repository-only commands need an open repository.', 11, MUTED)


PAGES = [
    dict(id='repository-hub', title='Repository Hub', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='Favorite repositories and recent workspaces share a quiet, searchable home.', draw=hub, global_page=True),
    dict(id='repository-hub-list', title='Repository Hub · List and relationships', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='A compact repository list preserves worktree and submodule relationships with quick actions.', draw=hub_list, global_page=True),
    dict(id='repository-hub-empty', title='Repository Hub · First visit', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='The empty hub offers open, create, and clone without distracting placeholder metrics.', draw=empty_hub, global_page=True),
    dict(id='open-repository', title='Open repository', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='Open a local path directly or browse recent repository folders.', draw=open_repo, global_page=True),
    dict(id='create-repository', title='Create repository', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='A folder chooser initializes Git while explaining that existing files stay untouched.', draw=create_repo, global_page=True),
    dict(id='clone-repository', title='Clone repository', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='A compact two-step clone flow separates remote address, destination, and authentication guidance.', draw=clone_repo, global_page=True),
    dict(id='stale-recents', title='Clean up missing repositories', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='A scoped confirmation distinguishes removing stale recent entries from deleting files.', draw=stale_recents, global_page=True),
    dict(id='toolchain-onboarding', title='Git toolchain onboarding', group='Application', source='src/components/toolchain/ToolchainSetup.tsx', description='First-run setup pairs required Git installation with optional Git LFS support.', draw=toolchain, global_page=True),
    dict(id='cli-first-run', title='Terminal launcher · First-run offer', group='Application', source='src/components/settings/CliSetup.tsx', description='A non-modal terminal launcher offer explains its user-only installation and optional setup.', draw=cli_offer, global_page=True),
    dict(id='settings-general', title='Settings · General', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='General preferences collect background review loading, the CLI launcher, and an external editor.', draw=general),
    dict(id='settings-identity-backup', title='Settings · Identity and backup', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='Local Git author overrides sit beside a clearly bounded settings export and import workflow.', draw=identity_backup),
    dict(id='settings-appearance', title='Settings · Appearance', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='Small theme previews and unified or split diff examples make appearance choices tangible.', draw=appearance),
    dict(id='settings-toolchain', title='Settings · Git Toolchain', group='Application', source='src/components/toolchain/ToolchainSetup.tsx', description='Inspect active executable paths and manage isolated Git and Git LFS installations.', draw=toolchain_settings),
    dict(id='settings-ai-provider', title='Settings · AI provider', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='Provider, model, credential source, and commit prompt remain visible without exposing secrets.', draw=ai_settings),
    dict(id='settings-ai-model-picker', title='Settings · AI model catalog', group='Application', source='src/components/settings/AiModelCombobox.tsx', description='A searchable model catalog includes context lengths, refresh, and exact custom identifiers.', draw=model_picker),
    dict(id='settings-merge-ai', title='Settings · Merge Resolver AI', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='Merge assistance can inherit defaults or use a dedicated model and resolution prompt.', draw=merge_ai),
    dict(id='settings-ssh', title='Settings · SSH keys', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='Generate local SSH keys, inspect fingerprints, copy public keys, and load the agent.', draw=ssh),
    dict(id='settings-credentials', title='Settings · HTTPS credentials', group='Application', source='src/components/settings/SettingsPlaceholder.tsx', description='Configure repository credential helpers with authentication testing and cache controls.', draw=credentials),
    dict(id='settings-about', title='Settings · About', group='Application', source='src/components/settings/AboutSettings.tsx', description='Copy privacy-safe app details and find source, release notes, and issue reporting links.', draw=about),
    dict(id='diagnostic-bundle-preview', title='Diagnostic bundle', group='Application', source='src/components/settings/DiagnosticBundle.tsx', description='Select frozen diagnostic metadata and inspect the exact privacy-filtered JSON before saving locally.', draw=diagnostic),
    dict(id='application-activity', title='Activity panel', group='Application', source='src/components/layout/AppSidebar.tsx', description='A persistent side panel keeps cross-repository operation outcomes close to the hub.', draw=activity, global_page=True),
    dict(id='operation-transcript', title='Operation transcript and notices', group='Application', source='src/components/common/NoticeCenter.tsx', description='Recent outcomes, recovery hints, and live progress remain distinct from streamed command output.', draw=notices),
    dict(id='command-palette', title='Command palette', group='Application', source='src/components/common/CommandPalette.tsx', description='Keyboard-first search groups repository sessions, navigation, and commands in one overlay.', draw=palette),
    dict(id='command-palette-search', title='Command palette · Search results', group='Application', source='src/components/common/CommandPalette.tsx', description='Filtered command results retain repository context and explain upstream-aware push behavior.', draw=palette_search),
    dict(id='command-log', title='Command log console', group='Application', source='src/components/common/CommandLogConsole.tsx', description='A resizable job console separates repository filtering, job status, metadata, and live output.', draw=command_log),
    dict(id='application-trace', title='Application trace', group='Application', source='src/components/common/RustCallTracePanel.tsx', description='Inspect persisted IPC and frontend traces with timing, recording levels, and structured metadata.', draw=trace),
    dict(id='keyboard-shortcuts', title='Keyboard shortcuts', group='Application', source='src/components/common/ShortcutsDialog.tsx', description='A focused shortcut editor supports key capture, collision feedback, cancellation, and reset.', draw=shortcuts),
    dict(id='learning-first-repository', title='Learning · First repository guide', group='Application', source='src/components/repository/RepositoryWelcome.tsx', description='A proposed learning reference explains the existing open, initialize, and clone entry points.', draw=learning, global_page=True),
    dict(id='learning-command-reference', title='Learning · Command reference', group='Application', source='src/components/common/CommandPalette.tsx', description='A proposed contextual reference teaches existing palette categories and keyboard navigation.', draw=learning_commands),
]


def tool_detection_failure(c):
    c.rect(0, 0, 960, 512, SURFACE)
    c.rect(175, 111, 610, 287, IVORY, 8)
    c.pill(201, 136, 'Toolchain setup', '#e8e2e7', PLUM)
    c.text(201, 196, 'Tool detection failed', 16, weight=500)
    c.text(201, 228, 'GitEye could not inspect the available Git tools.', 13)
    c.rect(201, 251, 558, 53, SURFACE, 5)
    c.text(215, 282, 'Unable to execute the configured Git executable.', 12, PLUM)
    c.text(201, 333, 'Retry detection before opening a repository.', 12, MUTED)
    c.button(201, 353, 'Retry detection', primary=True)


def tool_install_progress(c):
    c.text(24, 31, 'Git toolchain / installing', 16, weight=500)
    c.text(24, 55, 'Installation runs inside your user profile.', 12, MUTED)
    box(c, 24, 89, 912, 294, 'Git LFS')
    c.pill(807, 105, 'Installing', '#e8e2e7', PLUM)
    c.text(43, 161, 'Official Linux archive · user-scoped install', 13)
    c.text(43, 189, '~/.local/share/GitEye/tools', 12, MUTED, mono=True)
    c.line(43, 215, 918, 215)
    c.text(43, 247, 'Git is ready. Installing and enabling Git LFS…', 13, FOREST)
    c.rect(43, 267, 874, 4, '#dfe3d8', 2)
    c.rect(43, 267, 356, 4, FOREST, 2)
    c.text(43, 305, 'This may take several minutes. Other tool changes are paused.', 12, MUTED)
    c.button(817, 328, 'Cancel')
    c.text(24, 429, 'If installation fails, its error appears here with the selected tool state preserved.', 12, MUTED)
    c.text(24, 457, 'A portable Git executable can also be selected without installing a managed copy.', 11, MUTED)


def interrupted_job(c):
    c.text(24, 31, 'Repository session restored', 16, weight=500)
    c.text(24, 55, 'GitEye found an unfinished operation from the previous session.', 12, MUTED)
    c.table(24, 83, 912, ['Repository', 'Branch', 'State'], [
        ['atlas-web', 'feature/navigation', 'Rebase in progress'],
        ['GitEye', 'quiet-workspace', 'Ready']], [390, 320, 202], selected=0)
    c.rect(104, 231, 752, 254, SURFACE, 8)
    c.rect(104, 231, 4, 254, PLUM, 2)
    c.pill(125, 249, 'Interrupted operation', '#e8e2e7', PLUM)
    c.text(125, 303, 'Rebase feature/navigation did not finish before GitEye closed.', 14, weight=500)
    c.text(125, 331, 'Git reports a rebase in progress. Inspect the repository first.', 12)
    c.text(125, 357, 'If an index lock exists, close the owning process before recovery.', 12, MUTED)
    c.line(125, 381, 834, 381)
    c.button(125, 402, 'Inspect job')
    c.button(252, 402, 'Continue', primary=True)
    c.button(365, 402, 'Abort operation')
    c.button(552, 402, 'Dismiss after inspection')
    c.text(125, 465, 'Aborting requires a second confirmation. Dismissal does not change Git state.', 11, PLUM)


PAGES.extend([
    dict(id='toolchain-detection-error', title='Setup · Detection error', group='Application', source='src/components/toolchain/ToolchainSetup.tsx', description='Failed tool detection remains an actionable setup state with a focused retry.', draw=tool_detection_failure, global_page=True),
    dict(id='toolchain-install-progress', title='Setup · Installation progress', group='Application', source='src/components/toolchain/ToolchainSetup.tsx', description='User-scoped installation exposes progress and cancellation while pausing competing tool changes.', draw=tool_install_progress, global_page=True),
    dict(id='interrupted-operation-recovery', title='Interrupted operation recovery', group='Application', source='src/components/common/InterruptedJobRecovery.tsx', description='A restored session offers job inspection, guarded continuation, two-step abort, and dismissal.', draw=interrupted_job),
])
