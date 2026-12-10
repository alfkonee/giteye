IVORY = '#fbfaf6'
SURFACE = '#f0f1eb'
INK = '#252b28'
MUTED = '#777d73'
FOREST = '#345c48'
PLUM = '#684a64'
GREEN = '#e5ece2'
ROSE = '#f0e5e6'
AMBER = '#f3eddd'


def label(c, x, y, text):
    c.text(x, y, text, 11, MUTED, 600)


def card(c, x, y, w, h, title=None):
    c.rect(x, y, w, h, SURFACE, 9)
    if title:
        c.text(x + 16, y + 26, title, 14, INK, 600)


def field(c, x, y, w, title, value):
    label(c, x, y, title)
    c.rect(x, y + 10, w, 33, IVORY, 5)
    c.text(x + 11, y + 31, value, 12)


def note(c, x, y, w, lines, tone=GREEN):
    c.rect(x, y, w, 18 + len(lines) * 19, tone, 6)
    for i, line in enumerate(lines):
        c.text(x + 13, y + 24 + i * 19, line, 12, FOREST if tone == GREEN else PLUM)


def code(c, x, y, lines, step=23):
    for i, line in enumerate(lines):
        c.text(x, y + i * step, line, 12, INK, mono=True)


def tabs(c, labels, active, x=20, y=20):
    for text in labels:
        w = len(text) * 7 + 28
        if text == active:
            c.rect(x, y, w, 30, GREEN, 5)
        c.text(x + 12, y + 20, text, 12, FOREST if text == active else MUTED, 600 if text == active else 400)
        x += w + 8


def connect(c):
    card(c, 94, 38, 772, 405)
    c.pill(116, 60, 'GitHub · repository capability')
    c.text(116, 119, 'Collaboration, when you need it.', 16, INK, 600)
    c.text(116, 146, 'Local Git stays primary. Provider data loads only after you open Connect.', 13, MUTED)
    c.line(116, 169, 844, 169)
    c.dot(130, 205, 5, FOREST)
    c.text(148, 210, 'Connected as alfkonee', 14, INK, 600)
    c.text(148, 233, 'alfkonee / giteye  ·  origin on github.com', 12, MUTED)
    for x, title, body in [(116, '4 pull requests', 'Open for this repository'), (363, '12 check runs', 'Cached provider context'), (610, '3 reviews', 'Live GitHub activity')]:
        c.rect(x, 264, 232, 76, IVORY, 6)
        c.text(x + 13, 291, title, 14, FOREST, 600)
        c.text(x + 13, 316, body, 11, MUTED)
    c.button(116, 366, 'Open Review Studio', True)
    c.button(307, 366, 'Open CI Status')
    c.text(658, 387, 'Refresh capability ↻', 12, FOREST)


def connect_missing(c):
    card(c, 140, 50, 680, 390, 'Connect GitHub')
    c.pill(160, 96, 'Provider unavailable', AMBER, PLUM)
    c.text(160, 155, 'GitHub CLI is not available in this backend session.', 14, INK, 600)
    c.text(160, 182, 'Install gh and authenticate in your terminal to enable reviews and CI.', 12, MUTED)
    c.rect(160, 208, 640, 80, IVORY, 6)
    label(c, 176, 232, 'TERMINAL')
    c.text(176, 264, 'gh auth login', 14, FOREST, mono=True)
    c.text(160, 321, 'No GitHub remote? Add a GitHub origin before checking again.', 12, MUTED)
    c.button(160, 362, 'Check again', True)
    c.text(320, 383, 'No credentials are entered into GitEye.', 12, MUTED)


def pr_list(c, width=228):
    c.rect(0, 0, width, 512, SURFACE)
    label(c, 16, 27, 'PULL REQUESTS')
    c.rect(12, 42, width - 24, 31, IVORY, 5)
    c.text(23, 62, 'Filter pull requests…', 12, MUTED)
    for i, (num, title, branch) in enumerate([('#148', 'Preserve review drafts', 'feature/review-drafts'), ('#146', 'Cache provider checks', 'feature/check-cache'), ('#143', 'Refine keyboard focus', 'fix/focus-ring')]):
        y = 87 + i * 95
        if i == 0:
            c.rect(10, y, width - 20, 83, GREEN, 6)
        c.text(22, y + 23, num, 11, FOREST, 600)
        c.text(22, y + 45, title, 12, INK, 600)
        c.text(22, y + 66, branch, 10, MUTED, mono=True)
    c.text(18, 477, 'GitHub · refreshed just now', 11, MUTED)


def ci(c):
    pr_list(c)
    c.text(248, 29, '#148 · Preserve review drafts', 14, INK, 600)
    c.button(802, 9, 'Refresh checks')
    for i, (a, b) in enumerate([('Total', '6'), ('Passing', '4'), ('Blocking', '1'), ('Pending', '1'), ('Result', 'Failing')]):
        x = 248 + i * 139
        c.rect(x, 58, 128, 64, SURFACE, 6)
        label(c, x + 12, 80, a)
        c.text(x + 12, 105, b, 14, PLUM if a in ('Blocking', 'Result') else FOREST, 600)
    field(c, 248, 150, 348, 'CHECK RUNS', 'Filter checks…')
    field(c, 610, 150, 328, 'RESULT', 'All results ▾')
    c.rect(248, 211, 690, 29, SURFACE, 4)
    c.text(261, 230, 'Build & test', 12, INK, 600)
    c.text(796, 230, '1 blocking', 11, PLUM)
    c.table(248, 241, 690, ['Check', 'Result', 'State', 'Duration', ''], [
        ['TypeScript', 'Pass', 'Success', '24s', '↗'],
        ['Rust tests · Linux', 'Fail', 'Failure', '1m 42s', '↗'],
        ['Rust tests · macOS', 'Pass', 'Success', '2m 10s', '↗'],
        ['Package AppImage', 'Pending', 'In progress', '—', '↗'],
    ], [270, 105, 140, 115, 60], selected=1)
    c.text(260, 431, 'Release hygiene', 12, INK, 600)
    c.text(260, 458, 'Dependency review', 12)
    c.text(620, 458, 'Pass', 12, FOREST)
    c.text(890, 458, '↗', 13, FOREST)
    c.text(248, 496, 'Only the selected PR loads detailed checks. Open a check to inspect it on GitHub.', 11, MUTED)


def review_shell(c, mode):
    pr_list(c, 207)
    c.text(225, 27, '#148  Preserve review drafts', 14, INK, 600)
    c.pill(806, 9, 'Open')
    tabs(c, ['Conversation', 'Files · 4', 'Checks · 6', 'Stack · 3'], mode, 216, 43)
    c.line(207, 83, 960, 83)


def conversation(c):
    review_shell(c, 'Conversation')
    card(c, 225, 99, 478, 122)
    c.text(241, 124, 'alfkonee', 12, INK, 600)
    c.text(324, 124, 'opened this pull request · 2 hours ago', 11, MUTED)
    c.text(241, 153, 'Keep review text when switching between changed files.', 12)
    c.text(241, 179, 'Includes draft restoration and stale-head protection.', 12)
    c.text(241, 205, 'feature/review-drafts → main', 11, FOREST, mono=True)
    c.line(239, 237, 239, 368)
    c.dot(239, 247, 5, FOREST)
    c.text(256, 251, 'mira approved these changes', 12, FOREST)
    card(c, 255, 269, 448, 93)
    c.text(270, 293, 'mira · src/review/drafts.ts:42', 11, PLUM, 600)
    c.text(270, 317, 'Could we retain the draft when the head changes?', 12)
    c.text(270, 345, 'View diff →', 12, FOREST)
    field(c, 225, 388, 478, 'REVIEW SUMMARY', 'Drafts survive file navigation. Looks good.')
    c.button(225, 454, 'Approve', True)
    c.button(338, 454, 'Request changes')
    c.button(511, 454, 'Comment')
    card(c, 719, 99, 223, 181, 'Current PR')
    c.pill(733, 140, 'Approved')
    c.text(735, 191, 'Merge state: clean', 12)
    c.button(733, 211, 'Checkout')
    c.text(735, 264, 'Update branch · Refresh', 11, FOREST)
    card(c, 719, 293, 223, 184, 'People & labels')
    c.pill(733, 337, 'enhancement')
    c.text(735, 390, 'mira              Approved', 12, FOREST)
    c.text(735, 415, 'jules               Requested', 12, MUTED)
    c.text(735, 451, 'Request review   ·   Add label', 11, FOREST)


def review_files(c):
    review_shell(c, 'Files · 4')
    c.rect(207, 84, 190, 428, SURFACE)
    label(c, 222, 111, 'CHANGED FILES')
    for i, (name, stats) in enumerate([('review/drafts.ts', '+32  −8'), ('review/store.ts', '+14  −2'), ('review/drafts.test.ts', '+51'), ('index.css', '+4  −1')]):
        y = 128 + 69 * i
        if i == 0:
            c.rect(217, y, 170, 59, GREEN, 5)
        c.text(227, y + 23, name, 11, mono=True)
        c.text(227, y + 44, stats, 11, FOREST)
    c.text(414, 110, 'src/review/drafts.ts', 12, INK, 600, mono=True)
    c.pill(790, 89, '1 line comment')
    c.rect(407, 127, 537, 33, SURFACE, 4)
    c.text(422, 148, '@@ −38,6 +38,9 @@ restoreDraft()', 11, MUTED, mono=True)
    lines = [(' 38', '  const previous = state.drafts[key];', None), (' 39', '  if (!previous) return null;', None), ('−40', '  return previous.body;', ROSE), ('+40', '  return {', GREEN), ('+41', '    body: previous.body,', GREEN), ('+42', '    head: previous.head,', GREEN), ('+43', '  };', GREEN), (' 44', '}', None)]
    for i, (num, text, bg) in enumerate(lines):
        y = 164 + 25 * i
        if bg:
            c.rect(407, y - 15, 537, 25, bg)
        c.text(416, y + 2, num, 11, MUTED, mono=True)
        c.text(455, y + 2, text, 11, mono=True)
    card(c, 407, 381, 537, 115)
    label(c, 422, 404, 'INLINE COMMENT · drafts.ts:42 RIGHT')
    c.text(422, 432, 'Should this be checked against the current PR head?', 12)
    c.text(422, 475, 'Clear selection', 11, MUTED)
    c.button(749, 454, 'Submit line comment', True)


def review_checks(c):
    review_shell(c, 'Checks · 6')
    c.text(229, 117, 'Checks', 14, INK, 600)
    c.text(806, 117, '4 of 6 passing', 12, PLUM)
    for i, (name, state, detail) in enumerate([('TypeScript', 'Passed', 'Build & test'), ('Rust tests · Linux', 'Failed', 'Build & test'), ('Rust tests · macOS', 'Passed', 'Build & test'), ('Package AppImage', 'In progress', 'Release'), ('Dependency review', 'Passed', 'Security'), ('License policy', 'Passed', 'Security')]):
        x = 226 + (i % 2) * 361
        y = 140 + (i // 2) * 99
        card(c, x, y, 346, 85)
        c.dot(x + 17, y + 25, 4, PLUM if state == 'Failed' else FOREST)
        c.text(x + 31, y + 29, name, 12, INK, 600)
        c.text(x + 16, y + 57, detail, 11, MUTED)
        c.text(x + 224, y + 57, state + ' ↗', 11, PLUM if state == 'Failed' else FOREST)
    note(c, 226, 453, 707, ['Check details open on GitHub; refresh metadata to see the latest suite.'], SURFACE)


def review_stack(c):
    review_shell(c, 'Stack · 3')
    c.text(229, 116, 'Pull request stack', 14, INK, 600)
    c.text(229, 143, 'Dependency order follows head and base branches.', 12, MUTED)
    c.button(797, 98, 'Land stack', True)
    for i, (num, title, branch) in enumerate([('#144', 'Persist review sessions', 'review-store → main'), ('#147', 'Restore per-file drafts', 'review-drafts → review-store'), ('#148', 'Preserve review drafts', 'review-ui → review-drafts')]):
        y = 175 + i * 82
        if i < 2:
            c.line(245, y + 33, 245, y + 103, '#bdcbbb', 2)
        c.dot(245, y + 30, 12, GREEN)
        c.text(241, y + 34, str(i + 1), 11, FOREST, 600)
        card(c, 270, y, 661, 68)
        c.text(286, y + 25, num + '  ' + title, 13, INK, 600)
        c.text(286, y + 49, branch, 11, MUTED, mono=True)
        c.text(790, y + 26, 'Approved', 11, FOREST)
        c.text(790, y + 48, 'Clean', 11, FOREST)
    note(c, 226, 438, 707, ['All 3 ready · Squash merge in order · No admin bypass · Preserve branches.'])


def complete_pr(c):
    card(c, 117, 37, 726, 442, 'Complete pull request #148')
    c.text(137, 96, 'feature/review-drafts  →  main', 13, FOREST, mono=True)
    c.pill(137, 116, 'Approved')
    c.pill(254, 116, 'Checks passing')
    c.pill(402, 116, 'Merge clean')
    for i, (title, desc) in enumerate([('Squash', 'Combine changes into one commit'), ('Merge', 'Preserve commits with a merge commit'), ('Rebase', 'Replay commits on the base branch')]):
        y = 169 + i * 63
        c.rect(137, y, 686, 53, GREEN if i == 0 else IVORY, 5)
        c.dot(153, y + 24, 5, FOREST if i == 0 else '#c9cdc3')
        c.text(169, y + 23, title, 13, INK, 600)
        c.text(291, y + 23, desc, 12, MUTED)
    c.text(141, 388, '☑  Delete head branch after merge', 12)
    c.text(141, 414, '☐  Admin override · bypass required checks and reviews', 12, PLUM)
    c.button(544, 436, 'Cancel')
    c.button(642, 436, 'Complete PR', True)


def create_pr(c):
    card(c, 125, 18, 710, 482, 'Create pull request')
    c.text(145, 74, 'No open pull request found for this branch.', 12, MUTED)
    field(c, 145, 106, 318, 'HEAD BRANCH', 'feature/review-drafts')
    field(c, 478, 106, 337, 'BASE BRANCH', 'main')
    field(c, 145, 178, 670, 'TITLE', 'Preserve review drafts between changed files')
    label(c, 145, 250, 'DESCRIPTION')
    c.text(667, 250, 'Generate with AI', 12, PLUM)
    c.rect(145, 261, 670, 112, IVORY, 6)
    code(c, 160, 288, ['## What changed', 'Retain per-file review text during navigation.', '', '## Verification', 'Draft restoration and stale-head handling.'], 18)
    c.text(146, 405, '☑  Create as draft', 12, INK, 600)
    c.text(168, 428, 'Open without notifying reviewers.', 12, MUTED)
    c.button(501, 452, 'Cancel')
    c.button(599, 452, 'Create pull request', True)


def conflict_shell(c, title='Rebase paused · 2 unresolved files'):
    c.rect(0, 0, 960, 43, SURFACE)
    c.text(18, 27, title, 14, INK, 600)
    c.text(801, 27, 'Refresh  ·  Close ×', 12, MUTED)
    c.rect(0, 44, 207, 425, SURFACE)
    label(c, 15, 70, 'FILES IN OPERATION')
    for i, (name, state) in enumerate([('src/review/drafts.ts', 'Unresolved · edited draft'), ('src/review/store.ts', 'Unresolved'), ('src/index.css', 'Resolved · staged')]):
        y = 85 + i * 65
        if i == 0:
            c.rect(8, y, 190, 56, GREEN, 5)
        c.text(17, y + 23, name, 10, mono=True)
        c.text(17, y + 44, state, 10, FOREST if i == 2 else MUTED)
    c.text(16, 314, 'Rebase plan  ▸', 12, PLUM, 600)
    c.text(16, 339, '2 done · 3 remaining', 11, MUTED)
    c.rect(0, 469, 960, 43, SURFACE)
    c.text(17, 495, 'Drafts stay local until saved.', 11, MUTED)
    c.button(316, 476, 'Save draft')
    c.button(440, 476, 'Mark resolved', True)
    c.button(593, 476, 'Skip commit…')
    c.button(744, 476, 'Abort…')
    c.text(851, 495, 'Continue', 12, MUTED)


def conflict_text(c):
    conflict_shell(c)
    c.text(224, 70, 'src/review/drafts.ts', 12, INK, 600, mono=True)
    c.text(630, 70, 'Show base  ·  External editor', 12, FOREST)
    for x, title, lines in [(222, 'Current · main', ['return { body: draft.body,', '  head: draft.head };']), (587, 'Incoming · a4d039b', ['return { body: draft.body,', '  updatedAt: Date.now() };'])]:
        card(c, x, 87, 351, 105)
        c.text(x + 12, 110, title, 11, PLUM, 600)
        code(c, x + 12, 141, lines, 20)
    c.text(224, 221, 'Editable result', 13, INK, 600)
    c.text(638, 221, 'Result vs saved diff  ·  ⌘S Save', 11, FOREST)
    c.rect(222, 236, 716, 34, GREEN, 5)
    c.text(235, 258, '‹   Conflict 1 of 1   ›', 12, FOREST, 600)
    c.text(437, 258, 'Current  ·  Incoming  ·  Both orders ▾', 12, FOREST)
    c.rect(222, 279, 716, 143, IVORY, 4)
    code(c, 237, 302, ['38   <<<<<<< HEAD', '39   return { body: draft.body, head: draft.head };', '40   =======', '41   return { body: draft.body, updatedAt: Date.now() };', '42   >>>>>>> a4d039b'], 23)
    c.text(224, 449, 'AI review queue  ▸    Preview selected file   ·   Preview all eligible files', 12, PLUM)


def conflict_ai_context(c):
    conflict_shell(c, 'AI conflict review · context preview')
    c.text(226, 73, 'Review context before sending', 14, INK, 600)
    c.pill(746, 52, '2 sequential requests', AMBER, PLUM)
    note(c, 224, 91, 713, ['Only selected conflict content and bounded file history leave this device.', 'Review for secrets. AI never writes, stages, or continues an operation.'], AMBER)
    c.text(226, 177, 'src/review/drafts.ts', 12, INK, 600, mono=True)
    c.text(655, 177, 'OpenAI / configured model', 11, PLUM)
    c.rect(224, 191, 713, 160, IVORY, 5)
    code(c, 238, 215, ['FILE  src/review/drafts.ts', 'BASE  restoreDraft(key): string | null', 'OURS  include stored head in restored draft', 'THEIRS  include update timestamp', '', 'HISTORY  a4d039b  Preserve review drafts', '         b91c820  Store draft metadata'], 19)
    c.rect(224, 365, 713, 35, SURFACE, 5)
    c.text(238, 387, '▸ src/review/store.ts · OpenAI / configured model · TRUNCATED', 11, PLUM)
    c.button(224, 418, 'Send reviewed context', True)
    c.button(440, 418, 'Cancel queue')
    c.text(609, 440, 'Sent requests cannot be recalled.', 11, MUTED)


def conflict_ai_proposal(c):
    conflict_shell(c, 'AI conflict review · proposal ready')
    c.text(224, 74, 'Preserve both draft metadata fields', 14, INK, 600)
    c.text(224, 99, 'OpenAI / configured model · src/review/drafts.ts', 11, PLUM)
    c.text(224, 133, '• Retains the stored head for stale-review detection.', 12)
    c.text(224, 158, '• Keeps the timestamp added by the incoming change.', 12)
    note(c, 224, 175, 714, ['Ambiguity: confirm whether the timestamp should reflect save time or restore time.'], AMBER)
    c.rect(224, 239, 714, 125, IVORY, 5)
    c.rect(224, 271, 714, 73, GREEN)
    code(c, 238, 261, ['@@ Result buffer → AI proposal', '+ return {', '+   body: draft.body, head: draft.head,', '+   updatedAt: Date.now(),', '+ };'], 23)
    c.button(224, 386, 'Accept into editor only', True)
    c.button(442, 386, 'Reject proposal')
    c.text(224, 447, 'Acceptance changes only the draft. Save and mark resolved after your own review.', 12, MUTED)


def conflict_submodule(c):
    conflict_shell(c, 'Merge paused · submodule pointer conflict')
    c.text(225, 72, 'packages/ui · Submodule commit pointers', 14, INK, 600)
    for i, (title, sha) in enumerate([('Base', '321d4a72'), ('Current', 'b98f7120'), ('Incoming', '2c4eaf11')]):
        x = 224 + i * 242
        card(c, x, 92, 230, 90, title)
        c.text(x + 15, 153, sha, 13, FOREST, mono=True)
    c.text(225, 216, 'Relationship: diverged', 12, PLUM, 600)
    c.text(225, 245, 'Child HEAD: cff1e908 · initialized · working tree clean', 12)
    c.button(224, 270, 'Choose current pointer')
    c.button(451, 270, 'Choose incoming pointer')
    c.button(692, 270, 'Use submodule HEAD')
    c.button(224, 322, 'Open submodule')
    note(c, 224, 373, 713, ['Draft choice: child HEAD cff1e908.', 'Only Mark resolved updates the parent index. Nested files are never changed.'])


def conflict_nontext(c):
    conflict_shell(c, 'Merge paused · binary / delete conflict')
    c.text(224, 75, 'assets/app-icon.png', 14, INK, 600, mono=True)
    c.pill(750, 53, 'Binary content', AMBER, PLUM)
    for x, name, detail in [(224, 'Current', 'PNG · 18 KB · present'), (588, 'Incoming', 'Deleted in incoming branch')]:
        card(c, x, 101, 350, 142, name)
        c.rect(x + 15, 148, 55, 70, '#e5e6de', 6)
        c.text(x + 83, 173, detail, 11, MUTED)
        c.text(x + 83, 198, 'No text preview', 11, MUTED)
    note(c, 224, 262, 714, ['Binary, symlink, and unsupported content is not sent to AI or edited as text.', 'Choose a whole side, preserve worktree bytes, or explicitly delete the result.'], AMBER)
    c.button(224, 345, 'Use current file')
    c.button(394, 345, 'Use incoming deletion')
    c.button(616, 345, 'Keep worktree result')
    c.text(224, 417, 'Deletion draft · The worktree is unchanged until an explicit save or resolve.', 12, PLUM)


def conflict_external(c):
    conflict_shell(c, 'Conflict draft · external changes detected')
    note(c, 224, 60, 714, ['The worktree or index changed outside GitEye. Both versions are preserved.', 'Reconcile before saving; changed side or child pointers must be selected again.'], AMBER)
    c.text(225, 155, 'External version → retained draft', 13, INK, 600)
    for x, title, lines in [(224, 'External worktree', ['return {', '  body: latest.body,', '  head: latest.head', '};']), (588, 'Your retained draft', ['return {', '  body: draft.body,', '  head: draft.head,', '  updatedAt: Date.now()', '};'])]:
        card(c, x, 174, 350, 178, title)
        code(c, x + 16, 232, lines, 23)
    c.button(224, 374, 'Reload external version')
    c.button(465, 374, 'Keep draft / allow overwrite')
    c.text(225, 437, 'Nothing is overwritten until Save Draft or Mark resolved.', 12, MUTED)


def integrate(c):
    tabs(c, ['Changes', 'Conflicts', 'Integrate'], 'Integrate')
    c.text(20, 83, 'Current branch: feature/review-drafts', 12, MUTED)
    card(c, 20, 105, 450, 371, 'Merge into feature/review-drafts')
    field(c, 36, 165, 418, 'SOURCE REF', 'origin/main')
    c.text(36, 245, '☑  Create merge commit (--no-ff)', 12)
    c.text(36, 275, '☐  Squash without committing (--squash)', 12)
    field(c, 36, 320, 418, 'STRATEGY OPTION', 'Default recursive strategy ▾')
    c.button(36, 418, 'Merge with options', True)
    card(c, 489, 105, 451, 206, 'Reuse Recorded Resolution')
    c.pill(505, 149, 'rerere enabled')
    c.text(505, 205, 'Git remembers conflict resolutions and can reuse', 12, MUTED)
    c.text(505, 228, 'them when the same conflict appears again.', 12, MUTED)
    c.text(505, 273, '3 recorded paths   ·   Refresh status', 12, FOREST)
    note(c, 489, 330, 451, ['Merge requires a clean working tree.', 'If Git stops, resolve in Conflicts or abort the merge.', 'No-ff and squash cannot be combined.'], SURFACE)


def rebase(c):
    tabs(c, ['Changes', 'Conflicts', 'Integrate'], 'Integrate')
    card(c, 20, 78, 410, 412, 'Rebase branch')
    field(c, 36, 139, 378, 'BRANCH', 'feature/review-drafts')
    field(c, 36, 208, 378, 'UPSTREAM', 'feature/review-store')
    field(c, 36, 277, 378, 'OPTIONAL --ONTO TARGET', 'origin/main')
    c.text(36, 361, '☑  Autostash local changes when Git can do so', 12)
    c.button(36, 415, 'Preview & start rebase', True)
    card(c, 448, 78, 492, 412, 'Preview before rewriting history')
    c.text(464, 143, 'Replay 3 commits onto origin/main', 14, INK, 600)
    c.text(464, 170, 'Excludes commits already in feature/review-store.', 12, MUTED)
    c.table(464, 195, 460, ['Commit', 'Subject'], [['c91d42a', 'Keep per-file review text'], ['d4f8810', 'Restore draft metadata'], ['f8a92bc', 'Handle stale PR heads']], [100, 360], selected=0)
    note(c, 464, 339, 460, ['This rewrites local branch history.', 'Abort while active; after completion use ORIG_HEAD', 'or reflog to create a recovery branch.'], AMBER)
    c.text(464, 461, 'Cancel', 12, MUTED)
    c.button(705, 439, 'Confirm rebase', True)


def rebase_plan(c):
    c.text(20, 29, 'Interactive rebase plan', 14, INK, 600)
    c.pill(733, 10, '2 done · 4 remaining')
    c.text(20, 61, 'Edit the remaining todo; completed commits stay read-only.', 12, MUTED)
    c.button(20, 82, 'Autosquash')
    c.button(151, 82, 'Revert draft')
    c.button(759, 82, 'Apply plan', True)
    c.table(20, 139, 920, ['Order', 'Action', 'Commit', 'Message', 'Move'], [
        ['✓ 1', 'pick · done', '8a3910e', 'Introduce review store', '—'],
        ['✓ 2', 'pick · done', 'cd09273', 'Track draft version', '—'],
        ['3', 'pick ▾', 'c91d42a', 'Keep per-file review text', '↑  ↓'],
        ['4', 'fixup ▾', 'd4f8810', 'fixup! Keep per-file review text', '↑  ↓'],
        ['5', 'reword ▾', 'f8a92bc', 'Handle stale PR heads', '↑  ↓'],
        ['6', 'edit ▾', '9fc4120', 'Refine draft recovery', '↑  ↓'],
    ], [70, 130, 110, 520, 90], selected=3)
    c.rect(20, 365, 920, 43, SURFACE, 5)
    c.text(35, 392, 'Actions   pick  ·  reword  ·  edit  ·  squash  ·  fixup  ·  exec  ·  break  ·  drop', 12, PLUM)
    note(c, 20, 430, 920, ['Unsaved plan · Review changes before applying. Drop removes commits; exec runs commands.'], AMBER)


def surgery(c):
    c.text(20, 28, 'History · feature/review-drafts', 14, INK, 600)
    c.table(20, 55, 545, ['Commit', 'Subject'], [['f8a92bc', 'Handle stale PR heads'], ['d4f8810', 'Restore draft metadata'], ['c91d42a', 'Keep per-file review text'], ['8a3910e', 'Introduce review store']], [108, 437], selected=1)
    card(c, 587, 23, 353, 467)
    c.text(604, 51, 'd4f8810 · Commit actions', 12, PLUM, 600)
    items = [('Cherry-pick', 'Apply onto current branch'), ('Revert', 'New commit that reverses it'), ('New branch from commit', 'Preserve a point in history'), ('Create tag…', 'Name this commit'), ('Merge origin/main', 'Into the checked-out branch'), ('Rebase onto origin/main', 'Preview before replay'), ('Advanced merge & rebase', 'Open Integrate'), ('Reset branch…', 'Soft · mixed · hard'), ('Amend HEAD', 'Only available on HEAD')]
    for i, (title, hint) in enumerate(items):
        y = 83 + i * 43
        c.text(604, y, title, 12, PLUM if title.startswith(('Reset', 'Rebase')) else INK, 600)
        c.text(604, y + 17, hint, 10, MUTED)
    note(c, 20, 249, 545, ['Cherry-pick and revert require a clean working tree.', 'If conflicts occur, continue or abort through the resolver.'], SURFACE)
    c.text(20, 363, 'Remote references', 12, INK, 600)
    c.text(20, 395, 'origin/main · 3 commits ahead of local main', 12, MUTED)
    c.button(20, 418, 'Fast-forward main')
    c.button(223, 418, 'Checkout tracking branch')


def reset_preview(c):
    card(c, 105, 23, 750, 466, 'Reset current branch?')
    c.text(126, 80, 'feature/review-drafts  →  c91d42a', 13, FOREST, mono=True)
    tabs(c, ['Soft · HEAD only', 'Mixed · HEAD + index', 'Hard · all tracked files'], 'Hard · all tracked files', 125, 100)
    note(c, 125, 149, 710, ['Hard reset moves HEAD, resets the index, and overwrites tracked working files.', 'Uncommitted tracked changes will be lost. Review the affected paths below.'], ROSE)
    c.table(125, 229, 710, ['Status', 'Affected path'], [['M', 'src/review/drafts.ts'], ['M', 'src/review/store.ts'], ['M', 'src/index.css']], [85, 625], selected=0)
    c.text(126, 382, 'Recovery: create a branch from ORIG_HEAD or the reflog after reset.', 12, MUTED)
    c.text(126, 407, 'Reflog cannot restore overwritten uncommitted file contents.', 12, PLUM)
    c.button(567, 440, 'Cancel')
    c.button(665, 440, 'Reset --hard')


def recovery(c):
    c.text(20, 30, 'Recovery center', 14, INK, 600)
    c.text(20, 57, 'Recover a previous HEAD or give a lost commit a branch before it is pruned.', 12, MUTED)
    label(c, 20, 98, 'REFLOG · RECENT HEAD MOVES')
    rows = [('HEAD@{0}', 'f8a92bc', 'rebase (finish): return to feature/review-drafts'), ('HEAD@{1}', 'e923bbc', 'rebase (pick): Handle stale PR heads'), ('HEAD@{2}', 'd4f8810', 'rebase (start): checkout origin/main'), ('HEAD@{3}', 'c91d42a', 'commit: Keep per-file review text')]
    for i, (selector, sha, message) in enumerate(rows):
        y = 112 + i * 59
        c.rect(20, y, 920, 52, GREEN if i == 2 else SURFACE, 5)
        c.text(33, y + 21, message, 12, INK, 600)
        c.text(33, y + 41, selector + ' · ' + sha, 10, MUTED, mono=True)
        c.button(699, y + 9, 'Checkout')
        c.button(814, y + 9, 'Branch')
    label(c, 20, 385, 'LOST COMMITS · DANGLING OBJECTS FOUND BY FSCK')
    card(c, 20, 404, 920, 72)
    c.text(35, 431, 'Retain the original draft timestamp', 12, INK, 600)
    c.text(35, 455, '76ba3201 · dangling commit', 11, MUTED, mono=True)
    c.button(726, 423, 'Create recovery branch', True)


def interrupted(c):
    c.text(20, 28, 'Operation recovery', 14, INK, 600)
    card(c, 20, 53, 920, 182, 'Captured Git job')
    c.pill(36, 95, 'Interrupted', AMBER, PLUM)
    c.text(176, 115, 'Rebase feature/review-drafts onto origin/main', 13)
    code(c, 36, 160, ['$ git rebase --autostash origin/main', 'Applying: Keep per-file review text', 'CONFLICT (content): Merge conflict in src/review/drafts.ts'], 23)
    card(c, 98, 260, 764, 222, 'Git operation interrupted')
    c.text(116, 318, 'The job did not finish before GitEye closed. Inspect before recovering.', 12, MUTED)
    c.text(116, 347, 'Git reports a rebase in progress · 1 unresolved file · no index lock', 12)
    c.text(116, 378, 'Continue is unavailable until conflicts and unsaved drafts are resolved.', 12, PLUM)
    c.button(116, 406, 'Inspect job', True)
    c.button(250, 406, 'Continue')
    c.button(365, 406, 'Abort operation')
    c.button(542, 406, 'Dismiss after inspection')
    c.text(116, 466, 'If an index lock is present, close the owning process before recovering.', 11, MUTED)




def apply_commit(c):
    c.text(20, 29, 'Apply or reverse a commit', 14, INK, 600)
    for x, title, action, lines in [
        (20, 'Cherry-pick commit?', 'Cherry-pick', ['Apply d4f8810 onto feature/review-drafts.', 'Creates a new commit with the selected changes.', 'The original branch and commit stay unchanged.']),
        (490, 'Revert commit?', 'Revert', ['Reverse d4f8810 on feature/review-drafts.', 'Creates a new commit that undoes the change.', 'Existing history is not rewritten.']),
    ]:
        card(c, x, 67, 450, 400, title)
        c.pill(x + 16, 112, 'd4f8810')
        c.text(x + 16, 170, 'Restore draft metadata', 14, INK, 600)
        for i, line in enumerate(lines):
            c.text(x + 16, 209 + i * 25, line, 12, MUTED)
        note(c, x + 16, 295, 418, ['Requires a clean working tree.', 'If conflicts occur, resolve and continue or abort.'], AMBER)
        c.button(x + 16, 407, 'Cancel')
        c.button(x + 236, 407, action, True)


def amend(c):
    card(c, 110, 27, 740, 456, 'Amend HEAD · preview')
    c.text(130, 84, 'f8a92bc · feature/review-drafts', 13, FOREST, mono=True)
    field(c, 130, 120, 700, 'AMENDED COMMIT MESSAGE', 'Preserve drafts and reject stale review heads')
    c.text(130, 205, 'Currently staged changes replace the HEAD commit.', 12, PLUM)
    c.table(130, 230, 700, ['Status', 'Staged path', 'Change'], [
        ['M', 'src/review/drafts.ts', '+12 / −3'],
        ['M', 'src/review/store.ts', '+6 / −1'],
    ], [70, 490, 140], selected=0)
    note(c, 130, 342, 700, ['This rewrites the current branch tip; the amended commit receives a new identity.', 'Only HEAD can be amended. Review the message and staged contents before proceeding.'], AMBER)
    c.button(556, 433, 'Cancel')
    c.button(654, 433, 'Amend HEAD', True)


def operation_ready(c):
    c.text(20, 29, 'Rebase · ready to continue', 14, INK, 600)
    note(c, 20, 52, 920, ['All conflicts resolved · Drafts saved · Edited resolved files restaged.'])
    c.table(20, 123, 920, ['File', 'Resolution', 'Index'], [
        ['src/review/drafts.ts', 'Manual result', 'Staged'],
        ['src/review/store.ts', 'Current + incoming', 'Staged'],
        ['src/index.css', 'Incoming file', 'Staged'],
    ], [445, 315, 160], selected=0)
    card(c, 20, 267, 920, 126, 'Remaining rebase plan')
    c.text(36, 322, '3 of 5 commits applied · next: f8a92bc Handle stale PR heads', 12)
    c.text(36, 356, 'Continue may stop at another conflict. Your saved results remain part of this operation.', 12, MUTED)
    c.text(20, 437, 'Skip omits the current commit; abort returns to the pre-operation branch state.', 12, PLUM)
    c.button(428, 464, 'Skip commit…')
    c.button(581, 464, 'Abort…')
    c.button(702, 464, 'Continue rebase', True)


PAGES = [
    {'id': 'collaboration-connect', 'title': 'Connect · provider context', 'group': 'Review & operations', 'source': 'src/components/collaboration/CollaborationConnect.tsx', 'description': 'Explicitly load GitHub context while keeping local Git work independent.', 'draw': connect},
    {'id': 'collaboration-setup', 'title': 'Connect · provider unavailable', 'group': 'Review & operations', 'source': 'src/components/collaboration/CollaborationConnect.tsx', 'description': 'A focused setup path explains CLI authentication and missing GitHub remotes.', 'draw': connect_missing},
    {'id': 'ci-status', 'title': 'CI status · workflow checks', 'group': 'Review & operations', 'source': 'src/components/ci/CiStatusView.tsx', 'description': 'Filter selected pull-request checks by workflow and result with external run links.', 'draw': ci},
    {'id': 'review-conversation', 'title': 'Review Studio · conversation', 'group': 'Review & operations', 'source': 'src/components/review-studio/DiffReviewStudio.tsx', 'description': 'Review the activity timeline, request reviewers, manage labels, and submit a review.', 'draw': conversation},
    {'id': 'review-files', 'title': 'Review Studio · files changed', 'group': 'Review & operations', 'source': 'src/components/review-studio/DiffReviewStudio.tsx', 'description': 'Inspect a real patch and compose a review comment on the selected diff line.', 'draw': review_files},
    {'id': 'review-checks', 'title': 'Review Studio · checks', 'group': 'Review & operations', 'source': 'src/components/review-studio/DiffReviewStudio.tsx', 'description': 'Scan PR checks without leaving the review context and open detailed provider runs.', 'draw': review_checks},
    {'id': 'review-stack', 'title': 'Review Studio · PR stack', 'group': 'Review & operations', 'source': 'src/components/review-studio/DiffReviewStudio.tsx', 'description': 'Inspect head/base dependencies and land an approved clean stack in safe order.', 'draw': review_stack},
    {'id': 'review-complete', 'title': 'Review Studio · complete pull request', 'group': 'Review & operations', 'source': 'src/components/review-studio/DiffReviewStudio.tsx', 'description': 'Choose squash, merge, or rebase with explicit branch deletion and admin override controls.', 'draw': complete_pr},
    {'id': 'create-pull-request', 'title': 'Create pull request', 'group': 'Review & operations', 'source': 'src/components/repository/CreatePullRequestDialog.tsx', 'description': 'Compose a draft PR with branch targeting, existing-PR awareness, and AI-assisted description.', 'draw': create_pr},
    {'id': 'conflict-text', 'title': 'Conflict resolver · text regions', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictResolverDialog.tsx', 'description': 'Compare current and incoming content, resolve individual regions, and stage deliberately.', 'draw': conflict_text},
    {'id': 'conflict-ai-context', 'title': 'Conflict AI · review context', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictAiReview.tsx', 'description': 'Inspect bounded context, provider, model, and truncation before sending sequential requests.', 'draw': conflict_ai_context},
    {'id': 'conflict-ai-proposal', 'title': 'Conflict AI · proposed resolution', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictAiReview.tsx', 'description': 'Review proposal rationale and ambiguities before accepting changes into the editor only.', 'draw': conflict_ai_proposal},
    {'id': 'conflict-submodule', 'title': 'Conflict resolver · submodule pointers', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictResolverDialog.tsx', 'description': 'Choose base-side commit pointers or child HEAD without implicitly modifying nested work.', 'draw': conflict_submodule},
    {'id': 'conflict-nontext', 'title': 'Conflict resolver · binary and deletion', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictResolverDialog.tsx', 'description': 'Resolve non-text conflicts through whole-side, worktree, and deletion choices without AI.', 'draw': conflict_nontext},
    {'id': 'conflict-external-change', 'title': 'Conflict resolver · reconcile external edits', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictResolverDialog.tsx', 'description': 'Preserve both external edits and the retained draft until a deliberate reconciliation.', 'draw': conflict_external},
    {'id': 'advanced-merge', 'title': 'Integrate · advanced merge', 'group': 'Review & operations', 'source': 'src/components/git-workspace/IntegratePanel.tsx', 'description': 'Configure merge mode, strategy, and recorded-resolution reuse before integrating a ref.', 'draw': integrate},
    {'id': 'advanced-rebase', 'title': 'Integrate · rebase and onto preview', 'group': 'Review & operations', 'source': 'src/components/git-workspace/IntegratePanel.tsx', 'description': 'Preview replayed commits with upstream, optional onto target, autostash, and recovery guidance.', 'draw': rebase},
    {'id': 'interactive-rebase-plan', 'title': 'Interactive rebase · remaining todo', 'group': 'Review & operations', 'source': 'src/components/conflicts/RebaseTodo.tsx', 'description': 'Reorder remaining commits, autosquash fixups, and apply a reviewed editable rebase plan.', 'draw': rebase_plan},
    {'id': 'history-operation-entry', 'title': 'History · commit and reference actions', 'group': 'Review & operations', 'source': 'src/components/commit-history/HistorySurgeryActions.tsx', 'description': 'Enter cherry-pick, revert, amend, reset, integration, and remote-ref workflows from history.', 'draw': surgery},
    {'id': 'reset-preview', 'title': 'History · reset impact preview', 'group': 'Review & operations', 'source': 'src/components/commit-history/HistorySurgeryActions.tsx', 'description': 'Distinguish soft, mixed, and hard resets with affected paths and honest recovery limits.', 'draw': reset_preview},
    {'id': 'recovery-center', 'title': 'Recovery center · reflog and lost commits', 'group': 'Review & operations', 'source': 'src/components/common/RecoveryCenter.tsx', 'description': 'Browse recent HEAD moves and dangling commits to check out or create recovery branches.', 'draw': recovery},
    {'id': 'interrupted-operation', 'title': 'Recovery · interrupted Git operation', 'group': 'Review & operations', 'source': 'src/components/common/InterruptedJobRecovery.tsx', 'description': 'Inspect captured output and repository state before continuing, aborting, or dismissing a job.', 'draw': interrupted},
    {'id': 'commit-apply-reverse', 'title': 'History · cherry-pick and revert', 'group': 'Review & operations', 'source': 'src/components/commit-history/HistorySurgeryActions.tsx', 'description': 'Confirm apply-versus-reverse semantics with clean-tree requirements and conflict recovery.', 'draw': apply_commit},
    {'id': 'amend-head-preview', 'title': 'History · amend HEAD preview', 'group': 'Review & operations', 'source': 'src/components/commit-history/HistorySurgeryActions.tsx', 'description': 'Review the amended message and staged contents before replacing the current branch tip.', 'draw': amend},
    {'id': 'operation-continue', 'title': 'Operation · resolved and ready', 'group': 'Review & operations', 'source': 'src/components/conflicts/ConflictResolverDialog.tsx', 'description': 'Resume a paused operation only after saved resolutions are staged, with skip and abort alternatives.', 'draw': operation_ready},
]
