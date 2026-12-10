use crate::errors::AppError;
use crate::git::cli::{required_git_arg, GitCli};
use crate::models::rebase::{
    ConflictFile, OperationAction, OperationCommit, OperationConflict, OperationSnapshot,
    RebasePreviewItem, RebaseState, RebaseTodoItem, RerereStatus,
};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::ops::Bound::{Included, Unbounded};
use std::path::{Path, PathBuf};

struct RebasePaths {
    dir: PathBuf,
    display_dir: String,
}

fn get_rebase_state(repo_path: &Path) -> Result<RebaseState, AppError> {
    let rebase_paths = find_rebase_dir(repo_path)?;

    let Some(rebase_paths) = rebase_paths else {
        return Ok(RebaseState {
            in_progress: false,
            rebase_dir: None,
            head_name: None,
            onto: None,
            orig_head: None,
            current_step: None,
            total_steps: None,
            todo: Vec::new(),
            done: Vec::new(),
            conflicts: Vec::new(),
        });
    };

    let comment_prefix = GitCli::run(
        repo_path,
        &["config", "--get-regexp", r"^core\.comment(char|string)$"],
    )
    .ok();
    let comment_prefix = comment_prefix
        .as_deref()
        .and_then(|config| config.lines().last())
        .and_then(|line| line.split_once(' '))
        .map(|(_, value)| value)
        .filter(|value| !value.is_empty() && *value != "auto")
        .unwrap_or("#");
    let mut todo = parse_todo_file(
        &rebase_paths.dir.join("git-rebase-todo"),
        false,
        comment_prefix,
    )?;
    let mut done = parse_todo_file(&rebase_paths.dir.join("done"), true, comment_prefix)?;
    resolve_todo_subjects(repo_path, todo.iter_mut().chain(&mut done));

    Ok(RebaseState {
        in_progress: true,
        rebase_dir: Some(rebase_paths.display_dir),
        head_name: read_optional_file(&rebase_paths.dir.join("head-name"))?,
        onto: read_optional_file(&rebase_paths.dir.join("onto"))?,
        orig_head: read_optional_file(&rebase_paths.dir.join("orig-head"))?,
        current_step: read_first_optional_u32(&rebase_paths.dir, &["msgnum", "next"])?,
        total_steps: read_first_optional_u32(&rebase_paths.dir, &["end", "last"])?,
        todo,
        done,
        conflicts: get_conflicted_files(repo_path)?,
    })
}

pub fn update_rebase_todo(repo_path: &Path, items: Vec<RebaseTodoItem>) -> Result<(), AppError> {
    let rebase_paths = find_rebase_dir(repo_path)?.ok_or_else(|| {
        AppError::GitError("No rebase in progress; git-rebase-todo is unavailable".to_string())
    })?;

    let mut todo = String::new();
    for item in items {
        append_todo_item(&mut todo, &item)?;
    }

    fs::write(rebase_paths.dir.join("git-rebase-todo"), todo)
        .map_err(|e| AppError::IoError(e.to_string()))
}

pub fn preview_rebase(
    repo_path: &Path,
    upstream: &str,
    onto: Option<&str>,
    branch: Option<&str>,
) -> Result<Vec<RebasePreviewItem>, AppError> {
    let upstream = required_git_arg(upstream, "rebase upstream")?;
    verify_commit(repo_path, upstream)?;

    if let Some(onto) = onto.map(str::trim).filter(|value| !value.is_empty()) {
        verify_commit(repo_path, required_git_arg(onto, "rebase onto target")?)?;
    }

    let branch = match branch.map(str::trim).filter(|value| !value.is_empty()) {
        Some(branch) => required_git_arg(branch, "rebase branch")?,
        None => "HEAD",
    };
    verify_commit(repo_path, branch)?;

    let range = format!("{upstream}..{branch}");
    let output = GitCli::run(
        repo_path,
        &[
            "log",
            "--reverse",
            "--no-merges",
            "--format=%H%x00%s",
            &range,
        ],
    )?;

    Ok(output
        .lines()
        .filter_map(parse_rebase_preview_line)
        .collect())
}

pub fn get_rerere_config(repo_path: &Path) -> Result<bool, AppError> {
    get_rerere_enabled(repo_path)
}

pub fn get_rerere_status(repo_path: &Path) -> Result<RerereStatus, AppError> {
    let paths = GitCli::run(repo_path, &["rerere", "status"])?
        .lines()
        .filter_map(|line| {
            let path = line.trim();
            (!path.is_empty()).then(|| path.to_string())
        })
        .collect();

    Ok(RerereStatus {
        enabled: get_rerere_enabled(repo_path)?,
        paths,
    })
}

pub fn set_rerere_enabled(repo_path: &Path, enabled: bool) -> Result<RerereStatus, AppError> {
    GitCli::run(
        repo_path,
        &[
            "config",
            "--local",
            "rerere.enabled",
            if enabled { "true" } else { "false" },
        ],
    )?;
    get_rerere_status(repo_path)
}

pub fn get_operation_summary(repo_path: &Path) -> Result<OperationSnapshot, AppError> {
    let rebase = get_rebase_state(repo_path)?;
    let merge_head = read_git_state_file(repo_path, "MERGE_HEAD")?;
    let cherry_pick_head = read_git_state_file(repo_path, "CHERRY_PICK_HEAD")?;
    let revert_head = read_git_state_file(repo_path, "REVERT_HEAD")?;
    let conflicts = get_operation_conflicts(repo_path)?;
    let sequencer = read_git_state_file(repo_path, "sequencer/todo")?;
    let operation = if rebase.in_progress {
        Some("rebase")
    } else if merge_head.is_some() {
        Some("merge")
    } else if cherry_pick_head.is_some() {
        Some("cherryPick")
    } else if revert_head.is_some() {
        Some("revert")
    } else if sequencer
        .as_deref()
        .is_some_and(|todo| todo.starts_with("pick "))
    {
        Some("cherryPick")
    } else if sequencer
        .as_deref()
        .is_some_and(|todo| todo.starts_with("revert "))
    {
        Some("revert")
    } else if !conflicts.is_empty() {
        Some("conflict")
    } else {
        None
    };
    let (current_label, incoming_label) = match operation {
        Some("rebase") => (
            "Updated target (current)",
            "Commit being replayed (incoming)",
        ),
        Some("revert") => ("Current HEAD", "Parent of reverted commit (incoming)"),
        Some("cherryPick") => ("Current HEAD", "Picked commit (incoming)"),
        _ => ("Current branch", "Incoming branch"),
    };
    let head = commit_descriptor(repo_path, Some("HEAD"), "Current branch");
    let (source, target, current, marker) = match operation {
        Some("rebase") => (
            commit_descriptor(
                repo_path,
                rebase.orig_head.as_deref(),
                rebase.head_name.as_deref().unwrap_or("Original branch"),
            ),
            commit_descriptor(repo_path, rebase.onto.as_deref(), "Rebase target"),
            commit_descriptor(repo_path, Some("REBASE_HEAD"), "Replaying commit"),
            format!(
                "{}/orig-head",
                rebase.rebase_dir.as_deref().unwrap_or("rebase-merge")
            ),
        ),
        Some("merge") => (
            commit_descriptor(
                repo_path,
                merge_head.as_deref().and_then(|s| s.lines().next()),
                "Incoming branch",
            ),
            head,
            None,
            "MERGE_HEAD".into(),
        ),
        Some("cherryPick") | Some("revert") => {
            let is_revert = operation == Some("revert");
            let source = commit_descriptor(
                repo_path,
                if is_revert {
                    revert_head.as_deref()
                } else {
                    cherry_pick_head.as_deref()
                },
                if is_revert {
                    "Reverting commit"
                } else {
                    "Picked commit"
                },
            );
            let marker = if read_git_state_file(repo_path, "sequencer/head")?.is_some() {
                "sequencer/head"
            } else if is_revert {
                "REVERT_HEAD"
            } else {
                "CHERRY_PICK_HEAD"
            };
            (source.clone(), head, source, marker.into())
        }
        _ => (None, head, None, "HEAD".into()),
    };
    let id = if let Some(kind) = operation {
        let marker_path = if kind == "rebase" {
            PathBuf::from(&marker)
        } else {
            path_from_git_output(
                repo_path,
                GitCli::run(repo_path, &["rev-parse", "--git-path", &marker])?.trim(),
            )
        };
        let mut hash = Sha256::new();
        hash.update(kind.as_bytes());
        hash.update(fs::read(&marker_path).unwrap_or_default());
        if kind == "conflict" {
            hash.update(GitCli::run(repo_path, &["rev-parse", "--verify", "HEAD"])?.as_bytes());
        }
        if let Ok(metadata) = fs::metadata(&marker_path) {
            if let Ok(modified) = metadata.modified().and_then(|t| {
                t.duration_since(std::time::UNIX_EPOCH)
                    .map_err(std::io::Error::other)
            }) {
                hash.update(modified.as_nanos().to_le_bytes());
            }
        }
        Some(hex::encode(hash.finalize()))
    } else {
        None
    };
    let mut allowed_actions = Vec::new();
    if matches!(
        operation,
        Some("rebase" | "merge" | "cherryPick" | "revert")
    ) {
        if conflicts.is_empty() {
            allowed_actions.push(OperationAction::Continue);
        }
        allowed_actions.push(OperationAction::Abort);
        if operation == Some("rebase") {
            allowed_actions.push(OperationAction::Skip);
        }
    }
    Ok(OperationSnapshot {
        id,
        operation: operation.map(str::to_string),
        phase: if operation.is_none() {
            "idle"
        } else if conflicts.is_empty() {
            "ready"
        } else {
            "conflicted"
        }
        .into(),
        source,
        target: if operation.is_some() { target } else { None },
        current,
        rebase,
        conflicts,
        allowed_actions,
        current_label: current_label.into(),
        incoming_label: incoming_label.into(),
    })
}

fn commit_descriptor(
    repo_path: &Path,
    revision: Option<&str>,
    label: &str,
) -> Option<OperationCommit> {
    let revision = revision?;
    let output = GitCli::run(
        repo_path,
        &["show", "-s", "--format=%H%x00%s", revision, "--"],
    )
    .ok()?;
    let (hash, subject) = output.trim_end().split_once('\0')?;
    Some(OperationCommit {
        hash: hash.into(),
        subject: subject.into(),
        label: label.into(),
    })
}

pub fn preflight_operation_action(
    repo_path: &Path,
    operation_id: &str,
    action: OperationAction,
) -> Result<OperationSnapshot, AppError> {
    let snapshot = get_operation_summary(repo_path)?;
    if snapshot.id.as_deref() != Some(operation_id) {
        return Err(AppError::GitError(
            "The Git operation changed. Reload before taking an action.".into(),
        ));
    }
    if !snapshot.allowed_actions.contains(&action) {
        return Err(AppError::GitError(
            if action == OperationAction::Continue && !snapshot.conflicts.is_empty() {
                "Resolve and stage every conflicted file before continuing."
            } else {
                "This action is not available for the current Git operation."
            }
            .into(),
        ));
    }
    Ok(snapshot)
}

fn get_rerere_enabled(repo_path: &Path) -> Result<bool, AppError> {
    let (status, output) = GitCli::run_allowing_statuses(
        repo_path,
        &["config", "--bool", "--get", "rerere.enabled"],
        &[1],
    )?;
    if status == 1 {
        return Ok(false);
    }

    Ok(matches!(output.trim(), "true" | "yes" | "on" | "1"))
}

fn verify_commit(repo_path: &Path, rev: &str) -> Result<(), AppError> {
    let commit_rev = format!("{rev}^{{commit}}");
    GitCli::run(repo_path, &["rev-parse", "--verify", &commit_rev])?;
    Ok(())
}

fn parse_rebase_preview_line(line: &str) -> Option<RebasePreviewItem> {
    let (commit, message) = line.split_once('\0')?;
    Some(RebasePreviewItem {
        action: "pick".to_string(),
        commit: commit.to_string(),
        message: message.to_string(),
    })
}

fn read_git_state_file(repo_path: &Path, name: &str) -> Result<Option<String>, AppError> {
    let path_output = GitCli::run(repo_path, &["rev-parse", "--git-path", name])?;
    let path = path_from_git_output(repo_path, path_output.trim());
    read_optional_file(&path)
}

fn get_operation_conflicts(repo_path: &Path) -> Result<Vec<OperationConflict>, AppError> {
    let output = GitCli::run(repo_path, &["status", "--porcelain=v2", "-z"])?;
    Ok(output
        .split('\0')
        .filter_map(parse_operation_conflict_entry)
        .collect())
}

fn parse_operation_conflict_entry(entry: &str) -> Option<OperationConflict> {
    if !entry.starts_with("u ") {
        return None;
    }

    let parts: Vec<&str> = entry.splitn(11, ' ').collect();
    if parts.len() < 11 {
        return None;
    }

    let status = parts[1].to_string();
    Some(OperationConflict {
        path: parts[10].to_string(),
        conflict_type: conflict_type_for_status(&status).to_string(),
        status,
    })
}

fn conflict_type_for_status(status: &str) -> &'static str {
    match status {
        "DD" => "bothDeleted",
        "AU" => "addedByUs",
        "UD" => "deletedByThem",
        "UA" => "addedByThem",
        "DU" => "deletedByUs",
        "AA" => "bothAdded",
        "UU" => "bothModified",
        _ => "unmerged",
    }
}

fn find_rebase_dir(repo_path: &Path) -> Result<Option<RebasePaths>, AppError> {
    let git_dir_output = GitCli::run(repo_path, &["rev-parse", "--git-dir"])?;
    let git_dir_text = git_dir_output.trim();
    if git_dir_text.is_empty() {
        return Ok(None);
    }

    let git_dir = path_from_git_output(repo_path, git_dir_text);
    for name in ["rebase-merge", "rebase-apply"] {
        let candidate = git_dir.join(name);
        if candidate.is_dir() {
            return Ok(Some(RebasePaths {
                display_dir: candidate.to_string_lossy().to_string(),
                dir: candidate,
            }));
        }
    }

    Ok(None)
}

fn path_from_git_output(repo_path: &Path, path_text: &str) -> PathBuf {
    let path = Path::new(path_text);
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        repo_path.join(path)
    }
}

fn read_optional_file(path: &Path) -> Result<Option<String>, AppError> {
    match fs::read_to_string(path) {
        Ok(value) => {
            let trimmed = value
                .trim_end_matches(|c| c == '\r' || c == '\n')
                .to_string();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed))
            }
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(AppError::IoError(e.to_string())),
    }
}

fn read_optional_u32(path: &Path) -> Result<Option<u32>, AppError> {
    let Some(value) = read_optional_file(path)? else {
        return Ok(None);
    };

    Ok(value.trim().parse::<u32>().ok())
}

fn read_first_optional_u32(dir: &Path, names: &[&str]) -> Result<Option<u32>, AppError> {
    for name in names {
        if let Some(value) = read_optional_u32(&dir.join(name))? {
            return Ok(Some(value));
        }
    }

    Ok(None)
}

fn parse_todo_file(
    path: &Path,
    completed: bool,
    comment_prefix: &str,
) -> Result<Vec<RebaseTodoItem>, AppError> {
    let content = match fs::read_to_string(path) {
        Ok(content) => content,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(AppError::IoError(e.to_string())),
    };

    Ok(content
        .lines()
        .filter_map(|line| parse_todo_line(line, completed, comment_prefix))
        .collect())
}

fn parse_todo_line(line: &str, completed: bool, comment_prefix: &str) -> Option<RebaseTodoItem> {
    let trimmed = line.trim_start_matches([' ', '\t']);
    if trimmed.is_empty() {
        return None;
    }

    let (action, mut after_action) = split_todo_token(trimmed);
    if trimmed.starts_with(comment_prefix) && !is_todo_action(action) {
        return None;
    }
    if matches!(action, "fixup" | "f" | "merge" | "m") {
        let (option, argument) = split_todo_token(after_action);
        if matches!(option, "-c" | "-C") {
            after_action = argument;
        }
    }
    let (commit, message) = if matches!(action, "exec" | "x") {
        ("", after_action)
    } else {
        split_todo_token(after_action.trim_end())
    };

    Some(RebaseTodoItem {
        action: action.to_string(),
        commit: commit.to_string(),
        message: message.to_string(),
        raw: line.to_string(),
        completed,
    })
}

fn split_todo_token(value: &str) -> (&str, &str) {
    let end = value.find([' ', '\t']).unwrap_or(value.len());
    (&value[..end], value[end..].trim_start_matches([' ', '\t']))
}

fn is_todo_action(action: &str) -> bool {
    is_todo_commit_action(action)
        || matches!(
            action,
            "exec"
                | "x"
                | "break"
                | "b"
                | "label"
                | "l"
                | "reset"
                | "t"
                | "merge"
                | "m"
                | "update-ref"
                | "u"
                | "noop"
        )
}

fn is_todo_commit_action(action: &str) -> bool {
    matches!(
        action,
        "pick"
            | "p"
            | "revert"
            | "edit"
            | "e"
            | "reword"
            | "r"
            | "fixup"
            | "f"
            | "squash"
            | "s"
            | "drop"
            | "d"
    )
}

fn resolve_todo_subjects<'a>(
    repo_path: &Path,
    items: impl Iterator<Item = &'a mut RebaseTodoItem>,
) {
    // Recent Git prefixes inline instruction text with literal "# " regardless
    // of core.commentString. Older Git may put a real subject beginning "# "
    // in that same position. Ask Git for the subjects only when ambiguous.
    let candidates: Vec<_> = items
        .filter(|item| {
            is_todo_commit_action(&item.action)
                && item.message.starts_with("# ")
                && (4..=64).contains(&item.commit.len())
                && item.commit.bytes().all(|byte| byte.is_ascii_hexdigit())
        })
        .collect();
    if candidates.is_empty() {
        return;
    }
    let ids: BTreeSet<_> = candidates.iter().map(|item| item.commit.as_str()).collect();
    let mut stdin = String::new();
    for id in ids {
        stdin.push_str(id);
        stdin.push('\n');
    }
    let Ok(output) = GitCli::run_with_input(
        repo_path,
        &[
            "log",
            "--no-walk=unsorted",
            "--no-notes",
            "--no-show-signature",
            "--format=%H%x00%s",
            "--stdin",
        ],
        &stdin,
    ) else {
        return;
    };
    let subjects: BTreeMap<_, _> = output
        .lines()
        .filter_map(|line| line.split_once('\0'))
        .collect();
    for item in candidates {
        let id = item.commit.as_str();
        if let Some((_, subject)) = subjects
            .range::<str, _>((Included(id), Unbounded))
            .next()
            .filter(|(hash, _)| hash.starts_with(id))
        {
            if todo_subject_annotation(&item.message, subject) {
                item.message = subject.to_string();
            }
        }
    }
}

fn todo_subject_annotation(message: &str, subject: &str) -> bool {
    message.strip_prefix("# ").is_some_and(|annotation| {
        annotation == subject
            || (!subject.is_empty()
                && annotation
                    .strip_prefix(subject)
                    .is_some_and(|suffix| suffix.starts_with(' ')))
    })
}

fn get_conflicted_files(repo_path: &Path) -> Result<Vec<ConflictFile>, AppError> {
    let output = GitCli::run(repo_path, &["diff", "--name-only", "--diff-filter=U", "-z"])?;
    Ok(output
        .split('\0')
        .filter(|path| !path.is_empty())
        .map(|path| ConflictFile {
            path: path.to_string(),
        })
        .collect())
}

fn append_todo_item(todo: &mut String, item: &RebaseTodoItem) -> Result<(), AppError> {
    validate_todo_field(&item.action)?;
    validate_todo_field(&item.commit)?;

    let action = item.action.trim();
    let commit = item.commit.trim();
    if action.is_empty() {
        return Err(AppError::SerializationError(
            "Rebase todo items require an action".to_string(),
        ));
    }

    if let Some(original) = parse_todo_line(&item.raw, false, "#") {
        validate_todo_field(&item.raw)?;
        let unchanged_message = original.message == item.message
            || (is_todo_commit_action(&original.action)
                && todo_subject_annotation(&original.message, &item.message));
        if action != original.action
            && !(is_todo_commit_action(action) && is_todo_commit_action(&original.action))
        {
            return Err(AppError::SerializationError(
                "Only commit actions can be changed in the rebase plan".to_string(),
            ));
        }
        if original.commit == commit && unchanged_message {
            let raw = item.raw.as_str();
            let action_start = raw.len() - raw.trim_start_matches([' ', '\t']).len();
            let action_end = action_start + original.action.len();
            if action == original.action {
                todo.push_str(raw);
                todo.push('\n');
                return Ok(());
            }
            if is_todo_commit_action(action) && is_todo_commit_action(&original.action) {
                todo.push_str(&raw[..action_start]);
                todo.push_str(action);
                let tail = &raw[action_end..];
                let (option, _) = split_todo_token(tail.trim_start_matches([' ', '\t']));
                if matches!(original.action.as_str(), "fixup" | "f")
                    && !matches!(action, "fixup" | "f")
                    && matches!(option, "-c" | "-C")
                {
                    let option_start = tail.len() - tail.trim_start_matches([' ', '\t']).len();
                    todo.push_str(&tail[option_start + option.len()..]);
                } else {
                    todo.push_str(tail);
                }
                todo.push('\n');
                return Ok(());
            }
        }
    }

    if matches!(action, "exec" | "x") {
        validate_todo_field(&item.message)?;
        if !commit.is_empty() || item.message.trim().is_empty() {
            return Err(AppError::SerializationError(
                "Exec steps require a shell command and no commit".to_string(),
            ));
        }
        todo.push_str(action);
        todo.push(' ');
        todo.push_str(&item.message);
        todo.push('\n');
        return Ok(());
    }
    if matches!(action, "break" | "b") && (!commit.is_empty() || !item.message.is_empty()) {
        return Err(AppError::SerializationError(
            "Break steps do not accept arguments".to_string(),
        ));
    }

    todo.push_str(action);
    if !commit.is_empty() {
        todo.push(' ');
        todo.push_str(commit);
    }

    let message = item.message.replace(|c| c == '\r' || c == '\n', " ");
    if !message.is_empty() {
        todo.push(' ');
        todo.push_str(&message);
    }

    todo.push('\n');
    Ok(())
}

fn validate_todo_field(value: &str) -> Result<(), AppError> {
    if value.contains(['\r', '\n', '\0']) {
        Err(AppError::SerializationError(
            "Rebase todo fields cannot contain newlines or NUL characters".to_string(),
        ))
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{
        append_todo_item, get_rerere_config, get_rerere_status, parse_operation_conflict_entry,
        parse_todo_line, preview_rebase, required_git_arg, resolve_todo_subjects,
        set_rerere_enabled, GitCli,
    };
    use crate::models::rebase::RebaseTodoItem;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TestDir {
        path: PathBuf,
    }

    impl TestDir {
        fn new(name: &str) -> Self {
            let nonce = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("system clock before unix epoch")
                .as_nanos();
            let path = std::env::temp_dir().join(format!("giteye-rebase-{name}-{nonce}"));
            fs::create_dir_all(&path).expect("create test dir");
            Self { path }
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn git(cwd: &Path, args: &[&str]) -> String {
        GitCli::run(cwd, args).expect("run git").trim().to_string()
    }

    fn init_repo(path: &Path) {
        git(path, &["init", "-b", "main"]);
        git(path, &["config", "user.name", "GitEye Test"]);
        git(path, &["config", "user.email", "test@giteye.local"]);
    }

    fn commit_file(path: &Path, file: &str, contents: &str, message: &str) -> String {
        fs::write(path.join(file), contents).expect("write file");
        git(path, &["add", file]);
        git(path, &["commit", "-m", message]);
        git(path, &["rev-parse", "HEAD"])
    }

    #[test]
    fn parses_rebase_todo_lines() {
        let item = parse_todo_line("pick abc123 Add checkout validation", false, "#").unwrap();
        assert_eq!(item.action, "pick");
        assert_eq!(item.commit, "abc123");
        assert_eq!(item.message, "Add checkout validation");
        assert!(!item.completed);

        assert!(parse_todo_line("# pick ignored comment", false, "#").is_none());
        assert!(parse_todo_line("// configured comment", false, "//").is_none());
        assert!(parse_todo_line("", false, "#").is_none());
    }

    #[test]
    fn resolves_annotated_todo_subjects_without_losing_literal_hash_subjects_or_raw_lines() {
        let temp = TestDir::new("todo-subjects");
        init_repo(&temp.path);
        git(&temp.path, &["config", "commit.cleanup", "verbatim"]);
        let fixup = commit_file(&temp.path, "fix.txt", "fix\n", "fixup! Feature");
        let literal = commit_file(&temp.path, "title.txt", "title\n", "# fixup! Literal");
        let annotated = format!("pick {}  # fixup! Feature", &fixup[..12]);
        let older = format!("pick {fixup} fixup! Feature");
        let older_literal = format!("pick {literal} # fixup! Literal");
        let annotated_literal = format!("pick {literal} # # fixup! Literal");
        let exec = "exec printf 'a  b # literal'   ";
        let short_exec = "\tx\tprintf 'repeated  spaces # literal' ";
        let fixup_with_message = format!("f -C {fixup}  # fixup! Feature");
        let mut items: Vec<_> = [
            annotated.as_str(),
            older.as_str(),
            older_literal.as_str(),
            annotated_literal.as_str(),
            exec,
            short_exec,
            fixup_with_message.as_str(),
        ]
        .into_iter()
        .map(|line| parse_todo_line(line, false, "//").expect("parse todo"))
        .collect();

        resolve_todo_subjects(&temp.path, items.iter_mut());
        assert_eq!(items[0].message, "fixup! Feature");
        assert_eq!(items[1].message, "fixup! Feature");
        assert_eq!(items[2].message, "# fixup! Literal");
        assert_eq!(items[3].message, "# fixup! Literal");
        assert_eq!(items[4].commit, "");
        assert_eq!(items[4].message, "printf 'a  b # literal'   ");
        assert_eq!(items[5].message, "printf 'repeated  spaces # literal' ");
        assert_eq!(items[6].commit, fixup);
        assert_eq!(items[6].message, "fixup! Feature");

        items[0].action = "fixup".to_string();
        let mut output = String::new();
        for item in &items {
            append_todo_item(&mut output, item).expect("serialize todo");
        }
        assert_eq!(
            output,
            format!("fixup {}  # fixup! Feature\n{older}\n{older_literal}\n{annotated_literal}\n{exec}\n{short_exec}\n{fixup_with_message}\n", &fixup[..12])
        );

        items[6].action = "pick".to_string();
        output.clear();
        append_todo_item(&mut output, &items[6]).expect("change fixup to pick");
        assert_eq!(output, format!("pick {fixup}  # fixup! Feature\n"));

        items[0].action = "exec".to_string();
        items[5].action = "drop".to_string();
        assert!(append_todo_item(&mut output, &items[0]).is_err());
        assert!(append_todo_item(&mut output, &items[5]).is_err());
    }

    #[test]
    fn serializes_safe_rebase_todo_items() {
        let mut output = String::new();

        append_todo_item(
            &mut output,
            &RebaseTodoItem {
                action: "squash".to_string(),
                commit: "def456".to_string(),
                message: "Combine fixes".to_string(),
                raw: String::new(),
                completed: false,
            },
        )
        .unwrap();

        assert_eq!(output, "squash def456 Combine fixes\n");
    }

    #[test]
    fn adds_exec_and_break_without_reinterpreting_their_arguments() {
        let mut output = String::new();
        let mut item = RebaseTodoItem {
            action: "exec".to_string(),
            commit: String::new(),
            message: "printf 'a  b # literal'   ".to_string(),
            raw: String::new(),
            completed: false,
        };
        append_todo_item(&mut output, &item).unwrap();
        item.action = "break".to_string();
        assert!(append_todo_item(&mut output, &item).is_err());
        item.message.clear();
        append_todo_item(&mut output, &item).unwrap();
        item.action = "exec".to_string();
        assert!(append_todo_item(&mut output, &item).is_err());
        item.message = "printf safe\nbreak".to_string();
        assert!(append_todo_item(&mut output, &item).is_err());
        assert_eq!(output, "exec printf 'a  b # literal'   \nbreak\n");
    }

    #[test]
    fn edits_exec_and_removes_directives_without_changing_other_instructions() {
        let lines = [
            "label onto",
            "pick abc123 Keep subject",
            "\tx\tprintf old",
            "b",
            "exec printf untouched",
            "reset onto",
            "merge -C def456 side # preserve merge",
            "update-ref refs/heads/topic",
        ];
        let mut items: Vec<_> = lines
            .iter()
            .map(|line| parse_todo_line(line, false, "#").expect("parse instruction"))
            .collect();
        items[2].message = "printf 'a  b # literal'   ".to_string();
        items.remove(3);
        let mut output = String::new();
        for item in &items {
            append_todo_item(&mut output, item).expect("serialize edited plan");
        }
        assert_eq!(
            output,
            "label onto\npick abc123 Keep subject\nx printf 'a  b # literal'   \nexec printf untouched\nreset onto\nmerge -C def456 side # preserve merge\nupdate-ref refs/heads/topic\n"
        );
        items.remove(2);
        output.clear();
        for item in &items {
            append_todo_item(&mut output, item).expect("serialize removed exec");
        }
        assert_eq!(
            output,
            "label onto\npick abc123 Keep subject\nexec printf untouched\nreset onto\nmerge -C def456 side # preserve merge\nupdate-ref refs/heads/topic\n"
        );
    }

    #[test]
    fn parses_operation_conflict_status_map() {
        let entry = "u UU N... 100644 100644 100644 100644 aaaaaaa bbbbbbb ccccccc file.txt";
        let conflict = parse_operation_conflict_entry(entry).expect("parse conflict");

        assert_eq!(conflict.path, "file.txt");
        assert_eq!(conflict.status, "UU");
        assert_eq!(conflict.conflict_type, "bothModified");
        assert!(
            parse_operation_conflict_entry("1 .M N... 100644 100644 100644 abc abc file.txt")
                .is_none()
        );
    }

    #[test]
    fn preview_rebase_lists_commits_to_replay_without_mutating() {
        let temp = TestDir::new("preview");
        init_repo(&temp.path);
        let base = commit_file(&temp.path, "README.md", "base\n", "Base");
        git(&temp.path, &["switch", "-c", "feature"]);
        let first = commit_file(&temp.path, "one.txt", "one\n", "Feature one");
        let second = commit_file(&temp.path, "two.txt", "two\n", "Feature two");
        git(&temp.path, &["switch", "main"]);

        let preview =
            preview_rebase(&temp.path, "main", Some(&base), Some("feature")).expect("preview");

        assert_eq!(preview.len(), 2);
        assert_eq!(preview[0].action, "pick");
        assert_eq!(preview[0].commit, first);
        assert_eq!(preview[0].message, "Feature one");
        assert_eq!(preview[1].commit, second);
        assert_eq!(preview[1].message, "Feature two");
        assert_eq!(git(&temp.path, &["branch", "--show-current"]), "main");
    }

    #[test]
    fn rejects_unsafe_rebase_refs() {
        assert_eq!(
            required_git_arg("origin/main", "upstream").unwrap(),
            "origin/main"
        );
        assert!(required_git_arg("--exec=rm", "upstream").is_err());
        assert!(required_git_arg("  ", "upstream").is_err());
    }

    #[test]
    fn reads_and_sets_rerere_config() {
        let temp = TestDir::new("rerere-config");
        GitCli::run(&temp.path, &["init", "-b", "main"]).expect("init repo");

        set_rerere_enabled(&temp.path, true).expect("enable rerere");
        assert!(get_rerere_config(&temp.path).expect("read enabled rerere config"));

        let status = get_rerere_status(&temp.path).expect("read rerere status");
        assert!(status.enabled);
        assert!(status.paths.is_empty());

        set_rerere_enabled(&temp.path, false).expect("disable rerere");
        assert!(!get_rerere_config(&temp.path).expect("read disabled rerere config"));
    }

    #[test]
    fn native_operations_expose_semantic_sides_and_guarded_actions() {
        for operation in ["merge", "cherryPick", "revert"] {
            let temp = TestDir::new(operation);
            init_repo(&temp.path);
            git(&temp.path, &["config", "rerere.enabled", "false"]);
            commit_file(&temp.path, "file.txt", "base\n", "Base");
            git(&temp.path, &["switch", "-c", "incoming"]);
            let incoming = commit_file(&temp.path, "file.txt", "incoming\n", "Incoming");
            if operation == "revert" {
                commit_file(&temp.path, "file.txt", "later\n", "Later");
            } else {
                git(&temp.path, &["switch", "main"]);
                commit_file(&temp.path, "file.txt", "current\n", "Current");
            }
            let args = match operation {
                "merge" => vec!["merge", "--no-edit", "incoming"],
                "cherryPick" => vec!["cherry-pick", incoming.as_str()],
                _ => vec!["revert", "--no-edit", incoming.as_str()],
            };
            assert_ne!(
                GitCli::run_with_status(&temp.path, &args)
                    .unwrap()
                    .status_code,
                0
            );
            let snapshot = super::get_operation_summary(&temp.path).unwrap();
            assert_eq!(snapshot.operation.as_deref(), Some(operation));
            let id = snapshot.id.as_deref().unwrap();
            assert_eq!(id.len(), 64);
            assert!(id
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)));
            assert_eq!(snapshot.phase, "conflicted");
            assert_eq!(snapshot.source.as_ref().unwrap().hash, incoming);
            assert!(super::preflight_operation_action(
                &temp.path,
                snapshot.id.as_deref().unwrap(),
                super::OperationAction::Continue
            )
            .is_err());
            assert!(super::preflight_operation_action(
                &temp.path,
                "stale",
                super::OperationAction::Abort
            )
            .is_err());
            if operation == "revert" {
                assert!(snapshot.incoming_label.contains("Parent"));
            }
            fs::write(temp.path.join("file.txt"), "resolved\n").unwrap();
            git(&temp.path, &["add", "file.txt"]);
            let ready = super::preflight_operation_action(
                &temp.path,
                snapshot.id.as_deref().unwrap(),
                super::OperationAction::Continue,
            )
            .unwrap();
            assert_eq!(ready.phase, "ready");
            assert!(!ready
                .allowed_actions
                .contains(&super::OperationAction::Skip));
            let command = if operation == "cherryPick" {
                "cherry-pick"
            } else {
                operation
            };
            git(&temp.path, &[command, "--abort"]);
            assert!(super::preflight_operation_action(
                &temp.path,
                snapshot.id.as_deref().unwrap(),
                super::OperationAction::Abort
            )
            .is_err());
        }
    }

    #[test]
    fn rebase_identity_survives_resolution_and_next_conflicting_commit() {
        let temp = TestDir::new("rebase-identity");
        init_repo(&temp.path);
        git(&temp.path, &["config", "rerere.enabled", "false"]);
        commit_file(&temp.path, "one.txt", "base\n", "Base one");
        commit_file(&temp.path, "two.txt", "base\n", "Base two");
        git(&temp.path, &["switch", "-c", "feature"]);
        let first = commit_file(&temp.path, "one.txt", "feature one\n", "Feature one");
        let original = commit_file(&temp.path, "two.txt", "feature two\n", "Feature two");
        git(&temp.path, &["switch", "main"]);
        commit_file(&temp.path, "one.txt", "target one\n", "Target one");
        let target = commit_file(&temp.path, "two.txt", "target two\n", "Target two");
        git(&temp.path, &["switch", "feature"]);
        assert_ne!(
            GitCli::run_with_status(&temp.path, &["rebase", "main"])
                .unwrap()
                .status_code,
            0
        );
        let start = super::get_operation_summary(&temp.path).unwrap();
        assert_eq!(start.source.as_ref().unwrap().hash, original);
        assert_eq!(start.target.as_ref().unwrap().hash, target);
        assert_eq!(start.current.as_ref().unwrap().hash, first);
        assert!(start.current_label.contains("Updated target"));
        assert!(start.incoming_label.contains("replayed"));
        assert!(start
            .allowed_actions
            .contains(&super::OperationAction::Skip));
        fs::write(temp.path.join("one.txt"), "merged one\n").unwrap();
        git(&temp.path, &["add", "one.txt"]);
        let ready = super::get_operation_summary(&temp.path).unwrap();
        assert_eq!(ready.id, start.id);
        let result = GitCli::command()
            .current_dir(&temp.path)
            .env("GIT_EDITOR", "true")
            .args(["rebase", "--continue"])
            .output()
            .unwrap();
        assert!(!result.status.success());
        let next = super::get_operation_summary(&temp.path).unwrap();
        assert_eq!(next.id, start.id);
        assert_eq!(next.current.as_ref().unwrap().hash, original);
        assert_eq!(next.phase, "conflicted");
    }

    #[test]
    fn squash_conflict_never_claims_native_continue_or_abort() {
        let temp = TestDir::new("squash");
        init_repo(&temp.path);
        git(&temp.path, &["config", "rerere.enabled", "false"]);
        commit_file(&temp.path, "file.txt", "base\n", "Base");
        git(&temp.path, &["switch", "-c", "feature"]);
        commit_file(&temp.path, "file.txt", "feature\n", "Feature");
        git(&temp.path, &["switch", "main"]);
        commit_file(&temp.path, "file.txt", "current\n", "Current");
        assert_ne!(
            GitCli::run_with_status(&temp.path, &["merge", "--squash", "feature"])
                .unwrap()
                .status_code,
            0
        );
        let snapshot = super::get_operation_summary(&temp.path).unwrap();
        assert_eq!(snapshot.operation.as_deref(), Some("conflict"));
        assert!(snapshot.allowed_actions.is_empty());
    }
}
