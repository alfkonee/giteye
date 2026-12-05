# Quiet Workspace · screen index

Each link opens a standalone vector image. Source paths identify the current feature, not a proposed implementation.

## Workspace

- [History](screens/history.svg) — Current GitEye lanes with the selected commit and tracking jumps. `src/components/commit-history/CommitHistory.tsx`
- [Changes](screens/changes.svg) — A partially staged path appears on both sides of the index; the diff names which side is open. `src/components/working-tree/WorkingCommitDetails.tsx`
- [Commit detail](screens/commit-detail.svg) — Inspect a historical patch and its parent without exposing worktree staging controls. `src/components/commit-history/CommitDetails.tsx`
- [Single-ref history](screens/ref-history.svg) — Browse only reachable commits, then jump back to the selected graph row. `src/components/commit-history/RefHistoryDialog.tsx`
- [File blame & history](screens/file-inspect.svg) — Review line attribution and switch to the revision list for the same path. `src/components/diff-viewer/FileDetailsViews.tsx`
- [Ignore a path](screens/ignore-path.svg) — Choose the pattern, sharing scope, and tracked-file effect separately. `src/components/working-tree/IgnorePathDialog.tsx`
- [Fetch, pull & push](screens/remote-actions.svg) — Keep routine sync fast, but give a history-replacing push its own destination and warning. `src/components/layout/Toolbar.tsx`
- [Working tree list](screens/list-columns.svg) — Expose renames and partially staged paths without spending permanent width on every column. `src/components/working-tree/WorkingTreeColumnPicker.tsx`
- [Compare two commits](screens/compare-range.svg) — Read a file side by side at two selected graph revisions, independent of local edits. `src/components/layout/PanelLayout.tsx`
- [Focus a ref’s ancestry](screens/focus-ancestry.svg) — Keep graph geometry stable while inspecting tags, stash nodes and shared ancestors. `src/components/commit-history/CommitHistory.tsx`

## Repository

- [Branches](screens/branches.svg) — Local and remote refs with tracking, freshness and branch actions. `src/components/branches/BranchList.tsx`
- [Branches · Switch with local changes](screens/branch-switch.svg) — Choose whether to move, stash or explicitly discard local changes when switching. `src/components/branches/BranchSwitchDialog.tsx`
- [Branches · Prune stale refs](screens/branch-prune.svg) — Review remote dry-run results and select stale local branches for safe deletion. `src/components/branches/BranchPruneDialog.tsx`
- [Branches · Push preview](screens/branch-push.svg) — Review the remote, target ref, upstream and lease options before pushing. `src/components/branches/BranchContextMenu.tsx`
- [Worktrees](screens/worktrees.svg) — Inspect linked worktrees and open, move, lock, repair or remove the selection. `src/components/workspaces/WorktreesSubmodules.tsx`
- [Worktrees · Create](screens/worktree-create.svg) — Create a linked directory from an existing revision or a new branch with command preview. `src/components/workspaces/WorktreesSubmodules.tsx`
- [Worktrees · Force removal review](screens/worktree-remove.svg) — Review dirty state and type the exact worktree path before force removal. `src/components/workspaces/WorktreesSubmodules.tsx`
- [Submodules](screens/submodules.svg) — Compare pinned and current commits alongside recursive foreach status and module actions. `src/components/workspaces/WorktreesSubmodules.tsx`
- [Submodules · Add](screens/submodule-add.svg) — Set the URL, relative path, optional tracking branch and display name before linking a module. `src/components/workspaces/WorktreesSubmodules.tsx`
- [Submodules · Update and bump](screens/submodule-update.svg) — Distinguish a pinned checkout from a tracked-branch update and parent gitlink bump. `src/components/workspaces/WorktreesSubmodules.tsx`
- [Repository Settings](screens/repo-settings.svg) — Repository identity, local workflow reminders and non-destructive workspace removal controls. `src/components/repository/RepositorySettings.tsx`
- [Repository Settings · Git Hooks](screens/repo-settings-hooks.svg) — Inspect LFS hook status without suggesting unsupported hook-script editing. `src/components/repository/RepositorySettings.tsx`
- [Repository Settings · Security](screens/repo-settings-security.svg) — Route machine-wide keys, credential helpers and authentication tests to global security settings. `src/components/repository/RepositorySettings.tsx`
- [Repository Settings · Integrations](screens/repo-settings-integrations.svg) — Inspect provider capability and enter the dedicated provider connection destination. `src/components/repository/RepositorySettings.tsx`
- [Remotes](screens/remotes.svg) — Manage fetch and push URLs, add remotes and preview remote push or prune actions. `src/components/repository/LocalGitViews.tsx`
- [Stashes](screens/stashes.svg) — Save work including untracked files, then apply, pop, branch or drop a stash. `src/components/repository/LocalGitViews.tsx`
- [Stashes · Restore choices](screens/stash-restore.svg) — Make stash retention and conflict behavior explicit before restoring work. `src/components/repository/LocalGitViews.tsx`
- [Tags](screens/tags.svg) — Create lightweight or annotated tags and review push and deletion actions for an existing tag. `src/components/repository/LocalGitViews.tsx`
- [Git LFS · Tracking and locks](screens/lfs.svg) — Inspect tracked patterns and objects, configure hooks and coordinate remote file locks. `src/components/repository/LocalGitViews.tsx`
- [Git LFS · Transfers](screens/lfs-transfer.svg) — Preview fetch, pull or push with remote, ref and include or exclude scope. `src/components/repository/LocalGitViews.tsx`
- [Git LFS · Integrity and cleanup](screens/lfs-cleanup.svg) — Preview object integrity repair and remote-verified pruning before execution. `src/components/repository/LocalGitViews.tsx`
- [Git LFS · History migration](screens/lfs-migration.svg) — Scope an import or export rewrite to the checked-out branch with recovery and confirmation safeguards. `src/components/repository/LocalGitViews.tsx`
- [Search & Archaeology · Commit search](screens/archaeology.svg) — Read-only commit search with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Search & Archaeology · File history](screens/archaeology-files.svg) — Read-only file history with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Search & Archaeology · Blame](screens/archaeology-blame.svg) — Read-only blame with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Search & Archaeology · Grep](screens/archaeology-grep.svg) — Read-only grep with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Search & Archaeology · Pickaxe](screens/archaeology-pickaxe.svg) — Read-only pickaxe with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Search & Archaeology · Reflog](screens/archaeology-reflog.svg) — Read-only reflog with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Search & Archaeology · Lost commits](screens/archaeology-lost.svg) — Read-only lost commits with native Git results and explicit query scope. `src/components/repository/ArchaeologyView.tsx`
- [Diagnostics & Bisect](screens/diagnostics.svg) — Start a bounded regression search from known good and bad revisions with optional path limits. `src/components/repository/DiagnosticsView.tsx`
- [Diagnostics · Active bisect](screens/bisect-active.svg) — Test the current checkout, mark good, bad or skip, and reset to the original branch. `src/components/repository/DiagnosticsView.tsx`
- [Diagnostics · Repository health](screens/repository-health.svg) — Run object checks, deliberate maintenance and commit or tag signature verification. `src/components/repository/DiagnosticsView.tsx`
- [Custom Command](screens/custom-command.svg) — Run repository-scoped Git commands and inspect successful output or stderr in local history. `src/components/repository/CustomCommandView.tsx`
- [Custom Command · Destructive confirmation](screens/custom-command-confirm.svg) — Review the exact command and repository before executing a destructive operation. `src/components/repository/CustomCommandView.tsx`
- [Branches · Grid view](screens/branches-grid.svg) — A compact card alternative preserves ref freshness, tracking and branch actions. `src/components/branches/BranchList.tsx`
- [Branches · Create](screens/branch-create.svg) — Create a named local branch from an existing ref. `src/components/branches/BranchList.tsx`
- [Branches · Delete local and remote](screens/branch-delete.svg) — Review force deletion and optional tracked remote removal while retaining a local recovery point on failure. `src/components/branches/BranchDeleteDialog.tsx`
- [Worktrees · Move, lock and repair](screens/worktree-maintenance.svg) — Review location changes, lock reasons and dry-run repair or stale metadata pruning. `src/components/workspaces/WorktreesSubmodules.tsx`

## Review & operations

- [Connect · provider context](screens/collaboration-connect.svg) — Explicitly load GitHub context while keeping local Git work independent. `src/components/collaboration/CollaborationConnect.tsx`
- [Connect · provider unavailable](screens/collaboration-setup.svg) — A focused setup path explains CLI authentication and missing GitHub remotes. `src/components/collaboration/CollaborationConnect.tsx`
- [CI status · workflow checks](screens/ci-status.svg) — Filter selected pull-request checks by workflow and result with external run links. `src/components/ci/CiStatusView.tsx`
- [Review Studio · conversation](screens/review-conversation.svg) — Review the activity timeline, request reviewers, manage labels, and submit a review. `src/components/review-studio/DiffReviewStudio.tsx`
- [Review Studio · files changed](screens/review-files.svg) — Inspect a real patch and compose a review comment on the selected diff line. `src/components/review-studio/DiffReviewStudio.tsx`
- [Review Studio · checks](screens/review-checks.svg) — Scan PR checks without leaving the review context and open detailed provider runs. `src/components/review-studio/DiffReviewStudio.tsx`
- [Review Studio · PR stack](screens/review-stack.svg) — Inspect head/base dependencies and land an approved clean stack in safe order. `src/components/review-studio/DiffReviewStudio.tsx`
- [Review Studio · complete pull request](screens/review-complete.svg) — Choose squash, merge, or rebase with explicit branch deletion and admin override controls. `src/components/review-studio/DiffReviewStudio.tsx`
- [Create pull request](screens/create-pull-request.svg) — Compose a draft PR with branch targeting, existing-PR awareness, and AI-assisted description. `src/components/repository/CreatePullRequestDialog.tsx`
- [Conflict resolver · text regions](screens/conflict-text.svg) — Compare current and incoming content, resolve individual regions, and stage deliberately. `src/components/conflicts/ConflictResolverDialog.tsx`
- [Conflict AI · review context](screens/conflict-ai-context.svg) — Inspect bounded context, provider, model, and truncation before sending sequential requests. `src/components/conflicts/ConflictAiReview.tsx`
- [Conflict AI · proposed resolution](screens/conflict-ai-proposal.svg) — Review proposal rationale and ambiguities before accepting changes into the editor only. `src/components/conflicts/ConflictAiReview.tsx`
- [Conflict resolver · submodule pointers](screens/conflict-submodule.svg) — Choose base-side commit pointers or child HEAD without implicitly modifying nested work. `src/components/conflicts/ConflictResolverDialog.tsx`
- [Conflict resolver · binary and deletion](screens/conflict-nontext.svg) — Resolve non-text conflicts through whole-side, worktree, and deletion choices without AI. `src/components/conflicts/ConflictResolverDialog.tsx`
- [Conflict resolver · reconcile external edits](screens/conflict-external-change.svg) — Preserve both external edits and the retained draft until a deliberate reconciliation. `src/components/conflicts/ConflictResolverDialog.tsx`
- [Integrate · advanced merge](screens/advanced-merge.svg) — Configure merge mode, strategy, and recorded-resolution reuse before integrating a ref. `src/components/git-workspace/IntegratePanel.tsx`
- [Integrate · rebase and onto preview](screens/advanced-rebase.svg) — Preview replayed commits with upstream, optional onto target, autostash, and recovery guidance. `src/components/git-workspace/IntegratePanel.tsx`
- [Interactive rebase · remaining todo](screens/interactive-rebase-plan.svg) — Reorder remaining commits, autosquash fixups, and apply a reviewed editable rebase plan. `src/components/conflicts/RebaseTodo.tsx`
- [History · commit and reference actions](screens/history-operation-entry.svg) — Enter cherry-pick, revert, amend, reset, integration, and remote-ref workflows from history. `src/components/commit-history/HistorySurgeryActions.tsx`
- [History · reset impact preview](screens/reset-preview.svg) — Distinguish soft, mixed, and hard resets with affected paths and honest recovery limits. `src/components/commit-history/HistorySurgeryActions.tsx`
- [Recovery center · reflog and lost commits](screens/recovery-center.svg) — Browse recent HEAD moves and dangling commits to check out or create recovery branches. `src/components/common/RecoveryCenter.tsx`
- [Recovery · interrupted Git operation](screens/interrupted-operation.svg) — Inspect captured output and repository state before continuing, aborting, or dismissing a job. `src/components/common/InterruptedJobRecovery.tsx`
- [History · cherry-pick and revert](screens/commit-apply-reverse.svg) — Confirm apply-versus-reverse semantics with clean-tree requirements and conflict recovery. `src/components/commit-history/HistorySurgeryActions.tsx`
- [History · amend HEAD preview](screens/amend-head-preview.svg) — Review the amended message and staged contents before replacing the current branch tip. `src/components/commit-history/HistorySurgeryActions.tsx`
- [Operation · resolved and ready](screens/operation-continue.svg) — Resume a paused operation only after saved resolutions are staged, with skip and abort alternatives. `src/components/conflicts/ConflictResolverDialog.tsx`

## Application

- [Repository Hub](screens/repository-hub.svg) — Favorite repositories and recent workspaces share a quiet, searchable home. `src/components/repository/RepositoryWelcome.tsx`
- [Repository Hub · List and relationships](screens/repository-hub-list.svg) — A compact repository list preserves worktree and submodule relationships with quick actions. `src/components/repository/RepositoryWelcome.tsx`
- [Repository Hub · First visit](screens/repository-hub-empty.svg) — The empty hub offers open, create, and clone without distracting placeholder metrics. `src/components/repository/RepositoryWelcome.tsx`
- [Open repository](screens/open-repository.svg) — Open a local path directly or browse recent repository folders. `src/components/repository/RepositoryWelcome.tsx`
- [Create repository](screens/create-repository.svg) — A folder chooser initializes Git while explaining that existing files stay untouched. `src/components/repository/RepositoryWelcome.tsx`
- [Clone repository](screens/clone-repository.svg) — A compact two-step clone flow separates remote address, destination, and authentication guidance. `src/components/repository/RepositoryWelcome.tsx`
- [Clean up missing repositories](screens/stale-recents.svg) — A scoped confirmation distinguishes removing stale recent entries from deleting files. `src/components/repository/RepositoryWelcome.tsx`
- [Git toolchain onboarding](screens/toolchain-onboarding.svg) — First-run setup pairs required Git installation with optional Git LFS support. `src/components/toolchain/ToolchainSetup.tsx`
- [Terminal launcher · First-run offer](screens/cli-first-run.svg) — A non-modal terminal launcher offer explains its user-only installation and optional setup. `src/components/settings/CliSetup.tsx`
- [Settings · General](screens/settings-general.svg) — General preferences collect background review loading, the CLI launcher, and an external editor. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · Identity and backup](screens/settings-identity-backup.svg) — Local Git author overrides sit beside a clearly bounded settings export and import workflow. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · Appearance](screens/settings-appearance.svg) — Small theme previews and unified or split diff examples make appearance choices tangible. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · Git Toolchain](screens/settings-toolchain.svg) — Inspect active executable paths and manage isolated Git and Git LFS installations. `src/components/toolchain/ToolchainSetup.tsx`
- [Settings · AI provider](screens/settings-ai-provider.svg) — Provider, model, credential source, and commit prompt remain visible without exposing secrets. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · AI model catalog](screens/settings-ai-model-picker.svg) — A searchable model catalog includes context lengths, refresh, and exact custom identifiers. `src/components/settings/AiModelCombobox.tsx`
- [Settings · Merge Resolver AI](screens/settings-merge-ai.svg) — Merge assistance can inherit defaults or use a dedicated model and resolution prompt. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · SSH keys](screens/settings-ssh.svg) — Generate local SSH keys, inspect fingerprints, copy public keys, and load the agent. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · HTTPS credentials](screens/settings-credentials.svg) — Configure repository credential helpers with authentication testing and cache controls. `src/components/settings/SettingsPlaceholder.tsx`
- [Settings · About](screens/settings-about.svg) — Copy privacy-safe app details and find source, release notes, and issue reporting links. `src/components/settings/AboutSettings.tsx`
- [Diagnostic bundle](screens/diagnostic-bundle-preview.svg) — Select frozen diagnostic metadata and inspect the exact privacy-filtered JSON before saving locally. `src/components/settings/DiagnosticBundle.tsx`
- [Activity panel](screens/application-activity.svg) — A persistent side panel keeps cross-repository operation outcomes close to the hub. `src/components/layout/AppSidebar.tsx`
- [Operation transcript and notices](screens/operation-transcript.svg) — Recent outcomes, recovery hints, and live progress remain distinct from streamed command output. `src/components/common/NoticeCenter.tsx`
- [Command palette](screens/command-palette.svg) — Keyboard-first search groups repository sessions, navigation, and commands in one overlay. `src/components/common/CommandPalette.tsx`
- [Command palette · Search results](screens/command-palette-search.svg) — Filtered command results retain repository context and explain upstream-aware push behavior. `src/components/common/CommandPalette.tsx`
- [Command log console](screens/command-log.svg) — A resizable job console separates repository filtering, job status, metadata, and live output. `src/components/common/CommandLogConsole.tsx`
- [Application trace](screens/application-trace.svg) — Inspect persisted IPC and frontend traces with timing, recording levels, and structured metadata. `src/components/common/RustCallTracePanel.tsx`
- [Keyboard shortcuts](screens/keyboard-shortcuts.svg) — A focused shortcut editor supports key capture, collision feedback, cancellation, and reset. `src/components/common/ShortcutsDialog.tsx`
- [Learning · First repository guide](screens/learning-first-repository.svg) — A proposed learning reference explains the existing open, initialize, and clone entry points. `src/components/repository/RepositoryWelcome.tsx`
- [Learning · Command reference](screens/learning-command-reference.svg) — A proposed contextual reference teaches existing palette categories and keyboard navigation. `src/components/common/CommandPalette.tsx`
- [Setup · Detection error](screens/toolchain-detection-error.svg) — Failed tool detection remains an actionable setup state with a focused retry. `src/components/toolchain/ToolchainSetup.tsx`
- [Setup · Installation progress](screens/toolchain-install-progress.svg) — User-scoped installation exposes progress and cancellation while pausing competing tool changes. `src/components/toolchain/ToolchainSetup.tsx`
- [Interrupted operation recovery](screens/interrupted-operation-recovery.svg) — A restored session offers job inspection, guarded continuation, two-step abort, and dismissal. `src/components/common/InterruptedJobRecovery.tsx`
