// Synthetic offline responses only. URLs are display targets, not resources to fetch.
export const repository = "giteye-qa/quiet-workspace";
export const origin = `https://github.com/${repository}.git`;
export const web = `https://github.com/${repository}`;
export const timestamp = "2026-12-05T10:00:00Z";
export const account = { login: "quiet-qa", name: "Quiet Workspace QA", avatar_url: null, html_url: `${web}#offline-account` };
export const author = { login: account.login, avatar_url: null };
export const summaryFields = "number,title,state,author,url,headRefName,baseRefName,isDraft,updatedAt,labels,reviewRequests,reviewDecision,mergeStateStatus";
export const checkFields = "name,state,bucket,workflow,event,description,link,startedAt,completedAt";

export const pullRequests = [
  { number: 41, title: "QA: clarify workspace status", state: "OPEN", headRefName: "qa/review-base", baseRefName: "main" },
  { number: 42, title: "QA: explain review readiness", state: "OPEN", headRefName: "qa/review-detail", baseRefName: "qa/review-base" },
  { number: 40, title: "QA: prepare isolated workspace", state: "MERGED", headRefName: "qa/seed", baseRefName: "main" },
].map((pr) => ({
  ...pr, author, url: `${web}/pull/${pr.number}`, isDraft: false, updatedAt: timestamp,
  labels: [{ name: "offline-qa", color: "6e9dca", description: "Synthetic local fixture" }],
  reviewRequests: [{ __typename: "User", login: "qa-reviewer" }],
  reviewDecision: "APPROVED", mergeStateStatus: "CLEAN",
}));

export function patch(number) {
  const oldText = number === 42 ? "Review is ready." : "Workspace is ready.";
  const newText = number === 42 ? "Review is ready after checks pass." : "Workspace is ready for local review.";
  const filename = number === 42 ? "notes/review.txt" : "notes/workspace.txt";
  const hunk = `@@ -1,2 +1,2 @@\n-${oldText}\n+${newText}\n Offline QA only.\n`;
  return {
    filename, additions: 1, deletions: 1, changes: 2, status: "modified", patch: hunk,
    diff: `diff --git a/${filename} b/${filename}\nindex 1111111..2222222 100644\n--- a/${filename}\n+++ b/${filename}\n${hunk}`,
  };
}

function check(name, bucket, index) {
  return {
    name, bucket, state: { pass: "SUCCESS", fail: "FAILURE", pending: "IN_PROGRESS", skipping: "SKIPPED" }[bucket],
    workflow: index < 2 ? "Offline CI" : "Offline release", event: "pull_request",
    description: `Synthetic ${bucket} result; no workflow was executed.`,
    link: `${web}/actions/runs/${100 + index}`, startedAt: timestamp,
    completedAt: bucket === "pending" ? null : "2026-12-05T10:01:15Z",
  };
}

// Overview/CI deliberately covers multiple filter buckets. PR checks stay green so
// the real stack preflight can open; accepting it is forbidden by the fixture.
export const overviewChecks = [check("QA unit checks", "pass", 0), check("QA layout check", "fail", 1), check("QA package preview", "pending", 2), check("QA optional upload", "skipping", 3)];
export const readyChecks = [check("QA unit checks", "pass", 0), check("QA layout check", "pass", 1)];

export function detail(pr) {
  return {
    number: pr.number, title: pr.title, state: pr.state === "OPEN" ? "open" : "closed",
    merged: pr.state === "MERGED", html_url: pr.url, user: author, author_association: "OWNER",
    body: `## Offline review fixture\n\nSynthetic PR #${pr.number}; no GitHub request was made.\n\n- Clarify local status copy\n- Keep review and completion previews observable`,
    created_at: "2026-12-04T09:00:00Z", updated_at: timestamp,
    head: { ref: pr.headRefName, sha: "2222222222222222222222222222222222222222", repo: { full_name: repository } },
    base: { ref: pr.baseRefName, repo: { full_name: repository } },
    draft: false, labels: pr.labels, requested_reviewers: [{ login: "qa-reviewer" }],
  };
}

export function reviews(number) {
  return [{ id: 4100 + number, user: { login: "qa-reviewer", avatar_url: null }, author_association: "MEMBER", state: "APPROVED", submitted_at: timestamp, html_url: `${web}/pull/${number}#pullrequestreview-${4100 + number}`, body: "Offline approval: status wording is clear and scoped." }];
}

export function comments(number) {
  return [{ id: 4200 + number, user: { login: "qa-reviewer", avatar_url: null }, author_association: "MEMBER", path: patch(number).filename, line: 1, original_line: 1, side: "RIGHT", body: "Offline inline note: keep this wording visible in the diff.", html_url: `${web}/pull/${number}#discussion_r${4200 + number}`, created_at: timestamp }];
}

export function timeline(number) {
  return [
    { id: 4300 + number, event: "commented", actor: author, author_association: "OWNER", body: "Offline conversation: ready for visual QA; cancel all mutation prompts.", html_url: `${web}/pull/${number}#issuecomment-${4300 + number}`, created_at: timestamp },
    { id: 4400 + number, event: "labeled", actor: author, label: { name: "offline-qa" }, created_at: timestamp },
  ];
}

export const activity = [{ id: "4501", type: "PullRequestEvent", actor: author, created_at: timestamp, payload: { action: "opened", pull_request: { number: 41, title: pullRequests[0].title, html_url: pullRequests[0].url } } }];

// Consumer-visible assertions for the real Tauri screen runner, not a replacement UI.
export const observableAssertions = {
  account: account.login,
  connected: `Connected as ${account.login}.`,
  disconnected: "Provider collaboration is not active for this repository.",
  pullRequests: ["QA: clarify workspace status", "QA: explain review readiness"],
  conversation: "Offline conversation: ready for visual QA; cancel all mutation prompts.",
  inlineComment: "Offline inline note: keep this wording visible in the diff.",
  files: ["notes/workspace.txt", "notes/review.txt"],
  checks: ["QA unit checks", "QA layout check", "QA package preview", "QA optional upload"],
  stackOrder: [41, 42],
  createPreviewBranch: "qa/create-preview",
};
