use crate::errors::AppError;
use crate::git::cli::GitCli;
use crate::models::worktree::Worktree;
use chrono::{DateTime, Utc};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Default)]
struct WorktreeRecord {
    path: String,
    branch: Option<String>,
    head: Option<String>,
    is_bare: bool,
    is_detached: bool,
    is_locked: bool,
    lock_reason: Option<String>,
    prunable: bool,
}

pub fn list_worktrees(repo_path: &Path) -> Result<Vec<Worktree>, AppError> {
    let output = GitCli::run(repo_path, &["worktree", "list", "--porcelain"])?;
    let current_path = current_worktree_path(repo_path);

    Ok(parse_worktree_records(&output)
        .into_iter()
        .map(|record| build_worktree(record, current_path.as_deref()))
        .collect())
}

pub fn worktree_count(repo_path: &Path) -> Result<u32, AppError> {
    let output = GitCli::run(repo_path, &["worktree", "list", "--porcelain"])?;
    Ok(parse_worktree_records(&output).len() as u32)
}

pub fn create_worktree(
    repo_path: &Path,
    path: &Path,
    branch: Option<&str>,
    create_branch: bool,
) -> Result<(), AppError> {
    let path_arg = path
        .to_str()
        .ok_or_else(|| AppError::InvalidPath(path.to_string_lossy().to_string()))?;

    let mut args = Vec::with_capacity(5);
    args.push("worktree");
    args.push("add");

    if create_branch {
        if let Some(branch_name) = branch.filter(|b| !b.trim().is_empty()) {
            args.push("-b");
            args.push(branch_name);
        }
    }

    args.push(path_arg);

    if !create_branch {
        if let Some(branch_name) = branch.filter(|b| !b.trim().is_empty()) {
            args.push(branch_name);
        }
    }

    GitCli::run(repo_path, &args)?;
    Ok(())
}

pub fn remove_worktree(repo_path: &Path, path: &Path, force: bool) -> Result<(), AppError> {
    let path_arg = path
        .to_str()
        .ok_or_else(|| AppError::InvalidPath(path.to_string_lossy().to_string()))?;

    if force {
        GitCli::run(repo_path, &["worktree", "remove", "--force", path_arg])?;
    } else {
        GitCli::run(repo_path, &["worktree", "remove", path_arg])?;
    }

    Ok(())
}

pub fn remove_worktree_dry_run(
    repo_path: &Path,
    path: &Path,
    force: bool,
) -> Result<Vec<String>, AppError> {
    let path_arg = worktree_path_arg(path)?;
    let output = GitCli::run(repo_path, &["worktree", "list", "--porcelain"])?;
    let record = parse_worktree_records(&output)
        .into_iter()
        .find(|record| record.path == path_arg || same_path(Path::new(&record.path), path))
        .ok_or_else(|| AppError::GitError(format!("Worktree is not registered: {path_arg}")))?;
    let current_path = current_worktree_path(repo_path);
    let worktree = build_worktree(record, current_path.as_deref());
    Ok(remove_dry_run_summary(path_arg, &worktree, force))
}

pub fn move_worktree(repo_path: &Path, path: &Path, new_path: &Path) -> Result<(), AppError> {
    let path_arg = worktree_path_arg(path)?;
    let new_path_arg = worktree_path_arg(new_path)?;
    GitCli::run(repo_path, &["worktree", "move", path_arg, new_path_arg])?;
    Ok(())
}

pub fn lock_worktree(repo_path: &Path, path: &Path, reason: Option<&str>) -> Result<(), AppError> {
    let path_arg = worktree_path_arg(path)?;
    let trimmed_reason = reason.map(str::trim).filter(|value| !value.is_empty());
    if let Some(reason) = trimmed_reason {
        GitCli::run(
            repo_path,
            &["worktree", "lock", "--reason", reason, path_arg],
        )?;
    } else {
        GitCli::run(repo_path, &["worktree", "lock", path_arg])?;
    }
    Ok(())
}

pub fn unlock_worktree(repo_path: &Path, path: &Path) -> Result<(), AppError> {
    let path_arg = worktree_path_arg(path)?;
    GitCli::run(repo_path, &["worktree", "unlock", path_arg])?;
    Ok(())
}

pub fn repair_worktree_dry_run(repo_path: &Path, path: &Path) -> Result<Vec<String>, AppError> {
    let path_arg = worktree_path_arg(path)?;
    let output = GitCli::run(repo_path, &["worktree", "list", "--porcelain"])?;
    Ok(repair_dry_run_summary(
        path_arg,
        path,
        &parse_worktree_records(&output),
    ))
}

pub fn prune_worktrees_dry_run(repo_path: &Path) -> Result<Vec<String>, AppError> {
    let output = GitCli::run(repo_path, &["worktree", "prune", "--dry-run", "--verbose"])?;
    let lines = non_empty_lines(&output);
    if !lines.is_empty() {
        return Ok(lines);
    }

    let list_output = GitCli::run(repo_path, &["worktree", "list", "--porcelain"])?;
    Ok(prune_dry_run_summary(&parse_worktree_records(&list_output)))
}

fn parse_worktree_records(output: &str) -> Vec<WorktreeRecord> {
    let mut records = Vec::new();
    let mut current = WorktreeRecord::default();
    let mut has_record = false;

    for line in output.lines() {
        if line.is_empty() {
            if has_record {
                records.push(current);
                current = WorktreeRecord::default();
                has_record = false;
            }
            continue;
        }

        has_record = true;

        if let Some(path) = line.strip_prefix("worktree ") {
            current.path = path.to_string();
        } else if let Some(head) = line.strip_prefix("HEAD ") {
            current.head = Some(head.to_string());
        } else if let Some(branch) = line.strip_prefix("branch ") {
            current.branch = Some(short_branch_name(branch));
        } else if line == "bare" {
            current.is_bare = true;
        } else if line == "detached" {
            current.is_detached = true;
        } else if let Some(reason) = line.strip_prefix("locked") {
            current.is_locked = true;
            let reason = reason.trim_start();
            if !reason.is_empty() {
                current.lock_reason = Some(reason.to_string());
            }
        } else if line.starts_with("prunable") {
            current.prunable = true;
        }
    }

    if has_record {
        records.push(current);
    }

    records
}

fn build_worktree(record: WorktreeRecord, current_path: Option<&Path>) -> Worktree {
    let worktree_path = Path::new(&record.path);
    let is_current = current_path.map_or(false, |current| same_path(current, worktree_path));
    let updated_at = updated_at(worktree_path);

    let (status, details) = if record.is_bare {
        ("Bare", CheckoutStatus::default())
    } else if record.is_locked {
        ("Unavailable", CheckoutStatus::default())
    } else {
        match checkout_status(worktree_path, ".") {
            Ok(details) if details.modified == 0 && details.staged == 0 => ("Clean", details),
            Ok(details) => ("Modified", details),
            Err(_) => ("Unavailable", CheckoutStatus::default()),
        }
    };

    Worktree {
        path: record.path,
        branch: record.branch,
        head: record.head,
        is_current,
        is_bare: record.is_bare,
        is_detached: record.is_detached,
        is_locked: record.is_locked,
        lock_reason: record.lock_reason,
        prunable: record.prunable,
        status: status.to_string(),
        modified_files: details.modified,
        staged_files: details.staged,
        ahead: details.ahead,
        behind: details.behind,
        updated_at,
    }
}

#[derive(Default)]
pub(super) struct CheckoutStatus {
    pub(super) head: Option<String>,
    pub(super) branch: Option<String>,
    pub(super) modified: u32,
    pub(super) staged: u32,
    pub(super) ahead: u32,
    pub(super) behind: u32,
}

/// One index/worktree scan supplies both file counts and upstream divergence.
pub(super) fn checkout_status(repo_path: &Path, checkout: &str) -> Result<CheckoutStatus, AppError> {
    let output = GitCli::run(
        repo_path,
        &[
            "--no-optional-locks", "-C", checkout, "status", "--porcelain=v2",
            "--branch", "--ahead-behind", "-z",
        ],
    )?;
    Ok(parse_checkout_status(&output))
}

fn parse_checkout_status(output: &str) -> CheckoutStatus {
    let mut status = CheckoutStatus::default();
    let mut records = output.split_terminator('\0');
    while let Some(record) = records.next() {
        if let Some(head) = record.strip_prefix("# branch.oid ") {
            status.head = (head != "(initial)").then(|| head.to_owned());
        } else if let Some(branch) = record.strip_prefix("# branch.head ") {
            status.branch = (branch != "(detached)").then(|| branch.to_owned());
        } else if let Some(ab) = record.strip_prefix("# branch.ab ") {
            if let Some((ahead, behind)) = ab.split_once(' ') {
                status.ahead = ahead.trim_start_matches('+').parse().unwrap_or(0);
                status.behind = behind.trim_start_matches('-').parse().unwrap_or(0);
            }
        } else if record.starts_with("? ") {
            status.modified += 1;
        } else if let [kind @ (b'1' | b'2' | b'u'), b' ', x, y, b' ', ..] = record.as_bytes() {
            status.staged += u32::from(*x != b'.');
            status.modified += u32::from(*y != b'.');
            if *kind == b'2' {
                records.next(); // A rename's original path is a separate NUL record.
            }
        }
    }
    status
}

fn worktree_path_arg(path: &Path) -> Result<&str, AppError> {
    let path_arg = path
        .to_str()
        .ok_or_else(|| AppError::InvalidPath(path.to_string_lossy().to_string()))?;
    if path_arg.trim().is_empty() || path_arg.starts_with('-') {
        return Err(AppError::InvalidPath(path.to_string_lossy().to_string()));
    }
    Ok(path_arg)
}

fn non_empty_lines(output: &str) -> Vec<String> {
    output
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(ToString::to_string)
        .collect()
}

fn remove_dry_run_summary(path_arg: &str, worktree: &Worktree, force: bool) -> Vec<String> {
    let mut lines = vec![format!("Target: {path_arg}")];
    lines.push(format!(
        "Branch: {}",
        worktree.branch.as_deref().unwrap_or("detached")
    ));
    lines.push(format!("Status: {}", worktree.status));
    lines.push(format!(
        "Changes: {} modified, {} staged",
        worktree.modified_files, worktree.staged_files
    ));
    if worktree.is_current {
        lines.push("Safety: current worktree cannot be removed".to_string());
    }
    if worktree.is_locked {
        let reason = worktree.lock_reason.as_deref().unwrap_or("no reason");
        if force {
            lines.push(format!(
                "Safety: --force would remove a locked worktree ({reason})"
            ));
        } else {
            lines.push(format!(
                "Safety: locked worktree requires --force ({reason})"
            ));
        }
    }
    if worktree.modified_files > 0 || worktree.staged_files > 0 {
        if force {
            lines.push("Safety: --force would discard worktree changes".to_string());
        } else {
            lines.push("Safety: dirty worktree should fail without --force".to_string());
        }
    }
    lines.push("Dry run only: no worktree was removed".to_string());
    lines
}
fn prune_dry_run_summary(records: &[WorktreeRecord]) -> Vec<String> {
    let prunable_count = records.iter().filter(|record| record.prunable).count();
    if prunable_count == 0 {
        return vec![format!(
            "No prunable worktrees found ({} registered)",
            records.len()
        )];
    }

    let mut lines = vec![format!("{prunable_count} prunable worktree(s) reported")];
    lines.extend(
        records
            .iter()
            .filter(|record| record.prunable)
            .map(|record| format!("Prunable: {}", record.path)),
    );
    lines
}

fn repair_dry_run_summary(path_arg: &str, path: &Path, records: &[WorktreeRecord]) -> Vec<String> {
    let record = records
        .iter()
        .find(|record| record.path == path_arg || same_path(Path::new(&record.path), path));
    let mut lines = vec![format!("Target: {path_arg}")];
    lines.push(format!(
        "Registered worktree: {}",
        if record.is_some() { "yes" } else { "no" }
    ));
    lines.push(format!(
        "Path exists: {}",
        if path.exists() { "yes" } else { "no" }
    ));
    lines.push(format!(
        "Git metadata exists: {}",
        if path.join(".git").exists() {
            "yes"
        } else {
            "no"
        }
    ));

    if let Some(record) = record {
        if let Some(branch) = &record.branch {
            lines.push(format!("Branch: {branch}"));
        }
        if let Some(head) = &record.head {
            lines.push(format!("Head: {head}"));
        }
        if record.is_bare {
            lines.push("State: bare".to_string());
        }
        if record.is_detached {
            lines.push("State: detached".to_string());
        }
        if record.is_locked {
            lines.push(format!(
                "State: locked{}",
                record
                    .lock_reason
                    .as_ref()
                    .map(|reason| format!(" ({reason})"))
                    .unwrap_or_default()
            ));
        }
        if record.prunable {
            lines.push("Prune candidate: yes".to_string());
        }
    }

    lines.push("Dry run only: no repair was performed".to_string());
    lines
}

fn current_worktree_path(repo_path: &Path) -> Option<PathBuf> {
    let output = GitCli::run(repo_path, &["rev-parse", "--show-toplevel"]).ok()?;
    canonical_or_original(Path::new(output.trim()))
}

fn same_path(a: &Path, b: &Path) -> bool {
    let a = canonical_or_original(a);
    let b = canonical_or_original(b);
    match (a, b) {
        (Some(left), Some(right)) => left == right,
        _ => false,
    }
}

fn canonical_or_original(path: &Path) -> Option<PathBuf> {
    fs::canonicalize(path)
        .ok()
        .or_else(|| Some(path.to_path_buf()))
}

fn updated_at(path: &Path) -> Option<String> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    let date_time: DateTime<Utc> = modified.into();
    Some(date_time.to_rfc3339())
}

fn short_branch_name(branch: &str) -> String {
    branch
        .strip_prefix("refs/heads/")
        .or_else(|| branch.strip_prefix("refs/remotes/"))
        .unwrap_or(branch)
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::{
        build_worktree, non_empty_lines, parse_worktree_records, prune_dry_run_summary,
        remove_dry_run_summary, repair_dry_run_summary, worktree_path_arg,
    };

    #[test]
    fn parses_porcelain_worktrees() {
        let records = parse_worktree_records(
            "worktree /repo\nHEAD abc123\nbranch refs/heads/main\n\nworktree /repo-linked\nHEAD def456\ndetached\nlocked maintenance\nprunable stale\n",
        );

        assert_eq!(records.len(), 2);
        assert_eq!(records[0].path, "/repo");
        assert_eq!(records[0].branch.as_deref(), Some("main"));
        assert!(!records[0].is_detached);
        assert!(records[1].is_detached);
        assert!(records[1].is_locked);
        assert_eq!(records[1].lock_reason.as_deref(), Some("maintenance"));
        assert!(records[1].prunable);
    }

    #[test]
    fn status_counts_renames_conflicts_and_divergence_in_one_scan() {
        let status = super::parse_checkout_status(concat!(
            "# branch.oid abc\0# branch.head topic\0# branch.ab +2 -4\0",
            "2 R. N... 100644 100644 100644 a b R100 new\0? old\nname\0",
            "u UU N... 100644 100644 100644 100644 a b c conflict\0",
            "1 .M N... 100644 100644 100644 a a tracked\0? untracked\0"
        ));
        assert_eq!(status.head.as_deref(), Some("abc"));
        assert_eq!(status.branch.as_deref(), Some("topic"));
        assert_eq!((status.ahead, status.behind), (2, 4));
        assert_eq!((status.staged, status.modified), (2, 3));
    }

    #[test]
    fn trims_dry_run_summary_lines() {
        assert_eq!(
            non_empty_lines("\n  prune stale worktree  \n\nrepair missing gitdir\n"),
            vec!["prune stale worktree", "repair missing gitdir"]
        );
    }

    #[test]
    fn describes_empty_prune_dry_run() {
        let records =
            parse_worktree_records("worktree /repo\nHEAD abc123\nbranch refs/heads/main\n");
        assert_eq!(
            prune_dry_run_summary(&records),
            vec!["No prunable worktrees found (1 registered)"]
        );
    }

    #[test]
    fn rejects_option_like_worktree_paths() {
        assert!(worktree_path_arg(std::path::Path::new("linked")).is_ok());
        assert!(worktree_path_arg(std::path::Path::new("-bad")).is_err());
    }

    #[test]
    fn describes_repair_dry_run_without_mutating() {
        let records = parse_worktree_records(
            "worktree /repo-linked\nHEAD def456\ndetached\nlocked maintenance\nprunable stale\n",
        );
        let lines = repair_dry_run_summary(
            "/repo-linked",
            std::path::Path::new("/repo-linked"),
            &records,
        );

        assert!(lines.contains(&"Registered worktree: yes".to_string()));
        assert!(lines.contains(&"State: detached".to_string()));
        assert!(lines.contains(&"State: locked (maintenance)".to_string()));
        assert!(lines.contains(&"Prune candidate: yes".to_string()));
        assert!(lines.contains(&"Dry run only: no repair was performed".to_string()));
    }

    #[test]
    fn describes_remove_dry_run_without_mutating() {
        let mut records = parse_worktree_records(
            "worktree /repo-linked\nHEAD def456\nbranch refs/heads/feature\nlocked maintenance\n",
        );
        let worktree = build_worktree(records.pop().expect("record"), None);
        let lines = remove_dry_run_summary("/repo-linked", &worktree, false);

        assert!(lines.contains(&"Target: /repo-linked".to_string()));
        assert!(lines.contains(&"Branch: feature".to_string()));
        assert!(
            lines.contains(&"Safety: locked worktree requires --force (maintenance)".to_string())
        );
        assert!(lines.contains(&"Dry run only: no worktree was removed".to_string()));
    }
}
