use crate::errors::AppError;
use crate::git::{
    cli::GitCli,
    state_graph::{mark_node_fresh, mark_repository_change, RepoStateNode, RepoStateReason},
    submodule_service, worktree_service,
};
use crate::models::{
    BranchSummary, GitStatusFile, GitStatusSummary, RepositoryInfo, RepositoryParent,
    RepositorySnapshot, WorkspaceSummary,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
#[cfg(test)]
use std::process::Command;
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Instant, UNIX_EPOCH};

#[derive(Clone, Debug, PartialEq, Eq)]
struct SnapshotFingerprint {
    head_contents: Option<String>,
    head_mtime: Option<u128>,
    current_ref: Option<String>,
    current_ref_mtime: Option<u128>,
    index_mtime: Option<u128>,
    fetch_head_mtime: Option<u128>,
    packed_refs_mtime: Option<u128>,
    worktree_sequence: u64,
}

struct SnapshotCacheEntry {
    fingerprint: SnapshotFingerprint,
    started_at: Instant,
    snapshot: RepositorySnapshot,
}

#[derive(Clone)]
struct BranchSummaryCacheEntry {
    fingerprint: SnapshotFingerprint,
    summary: BranchSummary,
}

#[derive(Clone)]
struct WorkspaceSummaryCacheEntry {
    fingerprint: SnapshotFingerprint,
    summary: WorkspaceSummary,
}

type SnapshotSlot = Arc<Mutex<Option<SnapshotCacheEntry>>>;
static SNAPSHOT_CACHE: LazyLock<Mutex<HashMap<String, SnapshotSlot>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static WORKTREE_SEQUENCES: LazyLock<Mutex<HashMap<String, u64>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static BRANCH_SUMMARY_CACHE: LazyLock<Mutex<HashMap<String, BranchSummaryCacheEntry>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static WORKSPACE_SUMMARY_CACHE: LazyLock<Mutex<HashMap<String, WorkspaceSummaryCacheEntry>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// No watcher covered an inactive repository. In particular, unstaged and
/// untracked changes made while it was closed need not change any Git metadata.
pub fn open_repository_snapshot(path: &Path) -> Result<RepositorySnapshot, AppError> {
    let path = path
        .canonicalize()
        .map_err(|error| AppError::InvalidPath(format!("{}: {error}", path.display())))?;
    if !path.is_dir() {
        return Err(AppError::InvalidPath(format!(
            "{}: expected a repository directory",
            path.display()
        )));
    }
    let root = GitCli::run(&path, &["rev-parse", "--show-toplevel"])?;
    let root = Path::new(root.trim_end_matches(['\r', '\n']))
        .canonicalize()
        .map_err(|error| AppError::InvalidPath(error.to_string()))?;
    note_repository_change(&root, RepoStateReason::Worktree);
    get_repository_snapshot(&root)
}

pub fn get_repository_snapshot(path: &Path) -> Result<RepositorySnapshot, AppError> {
    read_repository_snapshot(path, None)
}

/// An explicit refresh can observe ordinary file edits that do not touch the
/// index, refs, or any watched path. Concurrent requests share a completed
/// read, but a later explicit request must run status again.
pub fn refresh_repository_snapshot(path: &Path) -> Result<RepositorySnapshot, AppError> {
    read_repository_snapshot(path, Some(Instant::now()))
}

fn read_repository_snapshot(
    path: &Path,
    refresh_after: Option<Instant>,
) -> Result<RepositorySnapshot, AppError> {
    // A dirty file inside a submodule does not update the parent repository's
    // refs or index, so the cheap fingerprint below can look unchanged while
    // `git status` would now report the submodule path as modified. Avoid stale
    // clean snapshots for repos that have submodules.
    if path.join(".gitmodules").is_file() {
        return build_repository_snapshot(path);
    }
    let repo_key = canonical_repo_key(path);
    // Serialize cache misses for this repository only. Invalidation removes
    // the slot, so an old in-flight read cannot repopulate a newer generation.
    let slot = {
        let mut slots = SNAPSHOT_CACHE
            .lock()
            .map_err(|error| AppError::IoError(error.to_string()))?;
        slots.get(&repo_key).cloned().unwrap_or_else(|| {
            let slot = SnapshotSlot::default();
            slots.insert(repo_key.clone(), Arc::clone(&slot));
            slot
        })
    };
    let mut cached = slot
        .lock()
        .map_err(|error| AppError::IoError(error.to_string()))?;
    let fingerprint = snapshot_fingerprint(path, &repo_key)?;
    if let Some(entry) = cached.as_ref().filter(|entry| {
        entry.fingerprint == fingerprint
            && refresh_after.is_none_or(|time| entry.started_at >= time)
    }) {
        return Ok(entry.snapshot.clone());
    }
    let started_at = Instant::now();
    let snapshot = build_repository_snapshot(path)?;
    mark_node_fresh(&repo_key, RepoStateNode::Snapshot, format!("{fingerprint:?}"));
    *cached = Some(SnapshotCacheEntry {
        fingerprint,
        started_at,
        snapshot: snapshot.clone(),
    });
    Ok(snapshot)
}
fn build_repository_snapshot(path: &Path) -> Result<RepositorySnapshot, AppError> {
    let name = GitCli::repo_name_from_path(path);
    let output = GitCli::run(
        path,
        &[
            "--no-optional-locks",
            "status",
            "--porcelain=v2",
            "--branch",
            "--untracked-files=all",
            "--ignore-submodules=none",
            "-z",
        ],
    )?;
    let entries: Vec<&str> = output
        .split('\0')
        .filter(|entry| !entry.is_empty())
        .collect();

    let mut current_branch = "unknown".to_string();
    let mut head_commit = None;
    let mut ahead = 0;
    let mut behind = 0;
    let submodule_parent = detect_submodule_parent(path);
    let mut files = Vec::new();
    let mut summary = GitStatusSummary::default();

    let mut index = 0;
    while index < entries.len() {
        let entry = entries[index];

        if let Some(value) = entry.strip_prefix("# branch.head ") {
            current_branch = value.to_string();
            index += 1;
            continue;
        }

        if let Some(value) = entry.strip_prefix("# branch.oid ") {
            if value != "(initial)" {
                head_commit = Some(value.to_string());
            }
            index += 1;
            continue;
        }

        if let Some(value) = entry.strip_prefix("# branch.ab ") {
            let mut parts = value.split_whitespace();
            ahead = parts
                .next()
                .and_then(|part| part.strip_prefix('+'))
                .and_then(|part| part.parse::<u32>().ok())
                .unwrap_or(0);
            behind = parts
                .next()
                .and_then(|part| part.strip_prefix('-'))
                .and_then(|part| part.parse::<u32>().ok())
                .unwrap_or(0);
            index += 1;
            continue;
        }

        match parse_status_entry(&entries, index) {
            Some((file, consumed)) => {
                update_summary(&mut summary, &file);
                files.push(file);
                index += consumed;
            }
            None => {
                index += 1;
            }
        }
    }

    let repository_info = RepositoryInfo {
        path: path.to_string_lossy().to_string(),
        name,
        current_branch,
        is_clean: summary.total_count == 0,
        head_commit,
        ahead,
        behind,
        submodule_parent,
    };

    Ok(RepositorySnapshot {
        repository_info,
        files,
        summary,
    })
}

fn detect_submodule_parent(path: &Path) -> Option<RepositoryParent> {
    // Ask Git (its index is authoritative) only if a containing worktree
    // could own this path. This includes old-form submodules with a .git dir.
    let root = path.canonicalize().ok()?;
    if !git_layout_overridden()
        && !root
            .ancestors()
            .skip(1)
            .any(|dir| dir.join(".git").exists())
    {
        return None;
    }
    let parent_output =
        GitCli::run(path, &["rev-parse", "--show-superproject-working-tree"]).ok()?;
    let parent_path = PathBuf::from(parent_output.trim_end_matches(['\r', '\n']));
    if parent_path.as_os_str().is_empty() {
        return None;
    }

    let parent_path = parent_path.canonicalize().ok().unwrap_or(parent_path);
    let submodule_path = root
        .strip_prefix(&parent_path)
        .ok()
        .filter(|relative| !relative.as_os_str().is_empty())
        .map(|relative| {
            relative
                .components()
                .map(|component| component.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/")
        })
        .unwrap_or_else(|| GitCli::repo_name_from_path(path));

    Some(RepositoryParent {
        name: GitCli::repo_name_from_path(&parent_path),
        path: parent_path.to_string_lossy().to_string(),
        submodule_path,
        relationship_kind: "submodule".to_string(),
    })
}

/// Metadata displayed in the repository picker. Read conventional and linked
/// worktrees directly; keep Git discovery for legacy nested paths and unusual
/// layouts. Never run status or enumerate a worktree to render a picker row.
pub fn repository_list_metadata(path: &Path) -> (Option<String>, Option<RepositoryParent>) {
    if !path.is_dir() {
        return (None, None);
    }
    let Ok((git_dir, common_dir)) = repository_git_dirs(path) else {
        return (None, None);
    };
    let head_path = git_dir.join("HEAD");
    let head = if head_path.is_symlink() || common_dir.join("reftable").exists() {
        None
    } else {
        fs::read_to_string(head_path).ok()
    };
    let branch = match head.as_deref().map(str::trim_end) {
        Some(reference)
            if reference.starts_with("ref: refs/heads/")
                && !reference.split(['/', '\\']).any(|part| part == "..") =>
        {
            let reference = &reference["ref: ".len()..];
            // A branch can itself be symbolic. Git follows the whole chain.
            if fs::read_to_string(common_dir.join(reference))
                .is_ok_and(|target| target.starts_with("ref: "))
            {
                symbolic_branch(path)
            } else {
                Some(reference["refs/heads/".len()..].to_string())
            }
        }
        Some(oid)
            if matches!(oid.len(), 40 | 64) && oid.bytes().all(|b| b.is_ascii_hexdigit()) =>
        {
            None
        }
        _ => symbolic_branch(path),
    };
    let parent = detect_submodule_parent(path).or_else(|| {
        // A linked worktree has a per-worktree Git directory and a separate
        // common directory. A standalone --separate-git-dir is not a worktree.
        if git_dir == common_dir {
            return None;
        }
        let parent_path = common_dir.parent()?;
        Some(RepositoryParent {
            name: GitCli::repo_name_from_path(parent_path),
            path: parent_path.to_string_lossy().into_owned(),
            submodule_path: GitCli::repo_name_from_path(path),
            relationship_kind: "worktree".to_string(),
        })
    });
    (branch, parent)
}

fn symbolic_branch(path: &Path) -> Option<String> {
    GitCli::run(path, &["symbolic-ref", "--short", "HEAD"])
        .ok()
        .map(|value| value.trim_end().to_string())
        .filter(|value| !value.is_empty())
}

pub fn get_repository_info(path: &Path) -> Result<RepositoryInfo, AppError> {
    Ok(get_repository_snapshot(path)?.repository_info)
}

pub fn get_branch_summary(path: &Path) -> Result<BranchSummary, AppError> {
    let repo_key = canonical_repo_key(path);
    let fingerprint = snapshot_fingerprint(path, &repo_key)?;

    if let Some(summary) = cached_branch_summary(&repo_key, &fingerprint)? {
        return Ok(summary);
    }

    let snapshot = get_repository_snapshot(path)?;
    // Counts need ref names and symbolic targets, not commit data, tracking
    // walks, or the reflog of every local branch.
    let refs = GitCli::run(
        path,
        &[
            "for-each-ref",
            "--format=%(refname)%00%(symref)",
            "refs/heads",
            "refs/remotes",
        ],
    )?;
    let mut local_count = 0;
    let mut remote_count = 0;
    for (name, target) in refs.lines().filter_map(|line| line.split_once('\0')) {
        if name.starts_with("refs/heads/") {
            local_count += 1;
        } else if !(name.ends_with("/HEAD") && !target.is_empty()) {
            remote_count += 1;
        }
    }

    let summary = BranchSummary {
        current_branch: snapshot.repository_info.current_branch,
        local_count,
        remote_count,
        ahead: snapshot.repository_info.ahead,
        behind: snapshot.repository_info.behind,
    };
    store_branch_summary(repo_key, fingerprint, summary.clone())?;
    Ok(summary)
}

pub fn get_workspace_summary(path: &Path) -> Result<WorkspaceSummary, AppError> {
    let repo_key = canonical_repo_key(path);
    let fingerprint = snapshot_fingerprint(path, &repo_key)?;

    if let Some(summary) = cached_workspace_summary(&repo_key, &fingerprint)? {
        return Ok(summary);
    }

    let worktree_count = worktree_service::worktree_count(path)?;
    let (submodule_count, behind_submodule_count) =
        submodule_service::submodule_count_and_behind(path)?;

    let summary = WorkspaceSummary {
        worktree_count,
        submodule_count,
        behind_submodule_count,
    };
    store_workspace_summary(repo_key, fingerprint, summary.clone())?;
    Ok(summary)
}

pub fn init_repository(path: &Path) -> Result<RepositorySnapshot, AppError> {
    std::fs::create_dir_all(path).map_err(|e| AppError::IoError(e.to_string()))?;
    let output = GitCli::command()
        .args(["init", "-b", "main"])
        .current_dir(path)
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                AppError::GitNotFound
            } else {
                AppError::IoError(e.to_string())
            }
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::GitError(stderr.trim().to_string()));
    }

    note_repository_change(path, RepoStateReason::Worktree);
    get_repository_snapshot(path)
}

#[allow(dead_code)]
pub fn clone_repository(url: &str, destination: &Path) -> Result<RepositoryInfo, AppError> {
    let parent = destination.parent().unwrap_or_else(|| Path::new("."));
    let Some(name) = destination.file_name().and_then(|value| value.to_str()) else {
        return Err(AppError::InvalidPath(
            destination.to_string_lossy().to_string(),
        ));
    };

    let output = GitCli::command()
        .args(["clone", url, name])
        .current_dir(parent)
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                AppError::GitNotFound
            } else {
                AppError::IoError(e.to_string())
            }
        })?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::GitError(stderr.trim().to_string()));
    }

    get_repository_info(destination)
}

pub fn note_repository_change(path: &Path, reason: RepoStateReason) {
    let repo_key = canonical_repo_key(path);
    let plan = mark_repository_change(&repo_key, reason);

    if matches!(reason, RepoStateReason::Worktree | RepoStateReason::Remote) {
        if let Ok(mut sequences) = worktree_sequences().lock() {
            let entry = sequences.entry(repo_key.clone()).or_insert(0);
            *entry += 1;
        }
    }

    if plan.affects(RepoStateNode::Snapshot) {
        if let Ok(mut cache) = SNAPSHOT_CACHE.lock() {
            cache.remove(&repo_key);
        }
    }
    if plan.affects(RepoStateNode::BranchSummary) {
        if let Ok(mut cache) = branch_summary_cache().lock() {
            cache.remove(&repo_key);
        }
    }
    if plan.affects(RepoStateNode::WorkspaceSummary) {
        if let Ok(mut cache) = workspace_summary_cache().lock() {
            cache.remove(&repo_key);
        }
    }
}

fn cached_branch_summary(
    repo_key: &str,
    fingerprint: &SnapshotFingerprint,
) -> Result<Option<BranchSummary>, AppError> {
    let cache = branch_summary_cache()
        .lock()
        .map_err(|error| AppError::IoError(error.to_string()))?;
    Ok(cache
        .get(repo_key)
        .filter(|entry| entry.fingerprint == *fingerprint)
        .map(|entry| entry.summary.clone()))
}

fn store_branch_summary(
    repo_key: String,
    fingerprint: SnapshotFingerprint,
    summary: BranchSummary,
) -> Result<(), AppError> {
    let mut cache = branch_summary_cache()
        .lock()
        .map_err(|error| AppError::IoError(error.to_string()))?;
    let graph_fingerprint = format!("{fingerprint:?}");
    cache.insert(
        repo_key.clone(),
        BranchSummaryCacheEntry {
            fingerprint,
            summary,
        },
    );
    mark_node_fresh(&repo_key, RepoStateNode::BranchSummary, graph_fingerprint);
    Ok(())
}

fn cached_workspace_summary(
    repo_key: &str,
    fingerprint: &SnapshotFingerprint,
) -> Result<Option<WorkspaceSummary>, AppError> {
    let cache = workspace_summary_cache()
        .lock()
        .map_err(|error| AppError::IoError(error.to_string()))?;
    Ok(cache
        .get(repo_key)
        .filter(|entry| entry.fingerprint == *fingerprint)
        .map(|entry| entry.summary.clone()))
}

fn store_workspace_summary(
    repo_key: String,
    fingerprint: SnapshotFingerprint,
    summary: WorkspaceSummary,
) -> Result<(), AppError> {
    let mut cache = workspace_summary_cache()
        .lock()
        .map_err(|error| AppError::IoError(error.to_string()))?;
    let graph_fingerprint = format!("{fingerprint:?}");
    cache.insert(
        repo_key.clone(),
        WorkspaceSummaryCacheEntry {
            fingerprint,
            summary,
        },
    );
    mark_node_fresh(
        &repo_key,
        RepoStateNode::WorkspaceSummary,
        graph_fingerprint,
    );
    Ok(())
}

fn branch_summary_cache() -> &'static Mutex<HashMap<String, BranchSummaryCacheEntry>> {
    &BRANCH_SUMMARY_CACHE
}

fn workspace_summary_cache() -> &'static Mutex<HashMap<String, WorkspaceSummaryCacheEntry>> {
    &WORKSPACE_SUMMARY_CACHE
}

fn worktree_sequences() -> &'static Mutex<HashMap<String, u64>> {
    &WORKTREE_SEQUENCES
}

fn snapshot_fingerprint(path: &Path, repo_key: &str) -> Result<SnapshotFingerprint, AppError> {
    let (git_dir, common_dir) = repository_git_dirs(path)?;
    let head_path = git_dir.join("HEAD");
    let head_contents = fs::read_to_string(&head_path)
        .ok()
        .map(|content| content.trim().to_string());
    let current_ref = head_contents
        .as_deref()
        .and_then(|head| head.strip_prefix("ref: "))
        .map(str::to_string);
    let current_ref_mtime = current_ref
        .as_ref()
        .and_then(|reference| file_mtime(&common_dir.join(reference)));

    Ok(SnapshotFingerprint {
        head_contents,
        head_mtime: file_mtime(&head_path),
        current_ref,
        current_ref_mtime,
        index_mtime: file_mtime(&git_dir.join("index")),
        fetch_head_mtime: file_mtime(&git_dir.join("FETCH_HEAD")),
        packed_refs_mtime: file_mtime(&common_dir.join("packed-refs")),
        worktree_sequence: repo_worktree_sequence(repo_key),
    })
}

fn repo_worktree_sequence(repo_key: &str) -> u64 {
    worktree_sequences()
        .lock()
        .ok()
        .and_then(|sequences| sequences.get(repo_key).copied())
        .unwrap_or(0)
}

fn git_layout_overridden() -> bool {
    ["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE"]
        .iter()
        .any(|name| std::env::var_os(name).is_some())
}

pub(crate) fn repository_git_dirs(path: &Path) -> Result<(PathBuf, PathBuf), AppError> {
    if !git_layout_overridden() {
        let dot_git = path.join(".git");
        let git_dir = if dot_git.is_dir() {
            dot_git.canonicalize().ok()
        } else {
            fs::read_to_string(&dot_git).ok().and_then(|file| {
                let target = file
                    .trim_end_matches(['\r', '\n'])
                    .strip_prefix("gitdir: ")?;
                path.join(target).canonicalize().ok()
            })
        };
        if let Some(git_dir) = git_dir {
            match fs::read_to_string(git_dir.join("commondir")) {
                Ok(file) => {
                    let common_dir = git_dir.join(file.trim_end_matches(['\r', '\n']));
                    if let Ok(common_dir) = common_dir.canonicalize() {
                        return Ok((git_dir, common_dir));
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                    return Ok((git_dir.clone(), git_dir));
                }
                Err(_) => {}
            }
        }
    }
    // Let the configured Git resolve bare repositories, paths inside a
    // worktree, environment overrides, and nonstandard layouts.
    let output = GitCli::run(
        path,
        &["rev-parse", "--path-format=absolute", "--absolute-git-dir", "--git-common-dir"],
    )?;
    let mut paths = output.lines();
    if let (Some(git_dir), Some(common_dir), None) = (paths.next(), paths.next(), paths.next()) {
        return Ok((PathBuf::from(git_dir), PathBuf::from(common_dir)));
    }
    // Git paths can contain newlines; don't guess at their boundary.
    let resolve = |flag| {
        GitCli::run(path, &["rev-parse", "--path-format=absolute", flag])
            .map(|out| PathBuf::from(out.trim_end_matches(['\r', '\n'])))
    };
    Ok((
        resolve("--absolute-git-dir")?,
        resolve("--git-common-dir")?,
    ))
}

fn canonical_repo_key(path: &Path) -> String {
    path.canonicalize()
        .unwrap_or_else(|_| path.to_path_buf())
        .to_string_lossy()
        .to_string()
}

fn file_mtime(path: &Path) -> Option<u128> {
    fs::metadata(path)
        .ok()
        .and_then(|metadata| metadata.modified().ok())
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos())
}

fn parse_status_entry(entries: &[&str], index: usize) -> Option<(GitStatusFile, usize)> {
    let entry = entries.get(index)?;

    if let Some(path) = entry.strip_prefix("? ") {
        return Some((
            GitStatusFile {
                path: path.to_string(),
                status: "??".to_string(),
                staged: false,
                unstaged: true,
                old_path: None,
            },
            1,
        ));
    }

    if let Some(path) = entry.strip_prefix("! ") {
        return Some((
            GitStatusFile {
                path: path.to_string(),
                status: "!!".to_string(),
                staged: false,
                unstaged: false,
                old_path: None,
            },
            1,
        ));
    }

    if entry.starts_with("1 ") {
        let parts: Vec<&str> = entry.splitn(9, ' ').collect();
        if parts.len() < 9 {
            return None;
        }

        let status = parts[1].to_string();
        let (staged, unstaged) = status_flags(&status);
        return Some((
            GitStatusFile {
                path: parts[8].to_string(),
                status,
                staged,
                unstaged,
                old_path: None,
            },
            1,
        ));
    }

    if entry.starts_with("2 ") {
        let parts: Vec<&str> = entry.splitn(10, ' ').collect();
        if parts.len() < 10 {
            return None;
        }

        let status = parts[1].to_string();
        let (staged, unstaged) = status_flags(&status);
        let old_path = entries.get(index + 1).map(|value| (*value).to_string());
        return Some((
            GitStatusFile {
                path: parts[9].to_string(),
                status,
                staged,
                unstaged,
                old_path,
            },
            if entries.get(index + 1).is_some() {
                2
            } else {
                1
            },
        ));
    }

    if entry.starts_with("u ") {
        let parts: Vec<&str> = entry.splitn(11, ' ').collect();
        if parts.len() < 11 {
            return None;
        }

        let status = parts[1].to_string();
        let (staged, unstaged) = status_flags(&status);
        return Some((
            GitStatusFile {
                path: parts[10].to_string(),
                status,
                staged,
                unstaged,
                old_path: None,
            },
            1,
        ));
    }

    None
}

fn status_flags(status: &str) -> (bool, bool) {
    let mut chars = status.chars();
    let index_status = chars.next().unwrap_or(' ');
    let worktree_status = chars.next().unwrap_or(' ');

    (
        is_changed_status(index_status),
        status == "??" || is_changed_status(worktree_status),
    )
}

fn is_changed_status(status: char) -> bool {
    !matches!(status, ' ' | '.' | '?' | '!')
}

fn update_summary(summary: &mut GitStatusSummary, file: &GitStatusFile) {
    summary.total_count += 1;

    if file.status == "??" {
        summary.untracked_count += 1;
    }
    if file.status == "!!" {
        summary.ignored_count += 1;
    }
    if file.staged {
        summary.staged_count += 1;
    }
    if file.unstaged {
        summary.unstaged_count += 1;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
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
            let path = std::env::temp_dir().join(format!("giteye-{name}-{nonce}"));
            fs::create_dir_all(&path).expect("create test dir");
            Self { path }
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn git(cwd: &Path, args: &[&str]) {
        let output = Command::new("git")
            .args(args)
            .current_dir(cwd)
            .output()
            .expect("run git");
        assert!(
            output.status.success(),
            "git {:?} failed: {}",
            args,
            String::from_utf8_lossy(&output.stderr)
        );
    }

    fn create_source_repo(path: &Path) {
        git(path, &["init", "-b", "main"]);
        git(path, &["config", "user.name", "GitEye Test"]);
        git(path, &["config", "user.email", "test@giteye.local"]);
        git(path, &["config", "core.autocrlf", "false"]);
        git(path, &["config", "core.eol", "lf"]);
        fs::write(path.join("README.md"), "# source\n").expect("write source file");
        git(path, &["add", "README.md"]);
        git(path, &["commit", "-m", "Initial commit"]);
    }

    #[test]
    fn init_repository_creates_git_repo_and_returns_info() {
        let temp = TestDir::new("init");
        let repo_path = temp.path.join("new-repo");

        let info = init_repository(&repo_path)
            .expect("init repository")
            .repository_info;

        assert_eq!(info.name, "new-repo");
        assert_eq!(info.path, repo_path.to_string_lossy());
        assert!(repo_path.join(".git").is_dir());
        assert_eq!(info.current_branch, "main");
        assert!(info.is_clean);
        assert!(info.head_commit.is_none());
        assert_eq!(info.ahead, 0);
        assert_eq!(info.behind, 0);
    }

    #[test]
    fn repository_snapshot_reports_submodule_parent() {
        let temp = TestDir::new("submodule-parent");
        let source = temp.path.join("source");
        let parent = temp.path.join("parent");
        fs::create_dir_all(&source).expect("create source");
        fs::create_dir_all(&parent).expect("create parent");
        create_source_repo(&source);
        create_source_repo(&parent);

        git(
            &parent,
            &[
                "-c",
                "protocol.file.allow=always",
                "submodule",
                "add",
                source.to_str().expect("source path"),
                "modules/source",
            ],
        );
        git(&parent, &["commit", "-am", "Add source submodule"]);

        let submodule_path = parent.join("modules/source");
        let snapshot = get_repository_snapshot(&submodule_path).expect("snapshot");
        let parent_info = snapshot
            .repository_info
            .submodule_parent
            .expect("submodule parent");

        assert_eq!(parent_info.name, "parent");
        assert_eq!(
            parent_info.path,
            parent
                .canonicalize()
                .expect("canonical parent")
                .to_string_lossy()
        );
        assert_eq!(parent_info.submodule_path, "modules/source");
    }

    #[test]
    fn repository_snapshot_reports_dirty_submodule_after_clean_snapshot() {
        let temp = TestDir::new("dirty-submodule-status");
        let source = temp.path.join("source");
        let parent = temp.path.join("parent");
        fs::create_dir_all(&source).expect("create source");
        fs::create_dir_all(&parent).expect("create parent");
        create_source_repo(&source);
        create_source_repo(&parent);
        git(
            &parent,
            &[
                "-c",
                "protocol.file.allow=always",
                "submodule",
                "add",
                source.to_str().expect("source path"),
                "modules/source",
            ],
        );
        git(&parent, &["commit", "-am", "Add source submodule"]);
        git(
            &parent,
            &["config", "submodule.modules/source.ignore", "all"],
        );

        let clean = get_repository_snapshot(&parent).expect("clean snapshot");
        assert!(clean.repository_info.is_clean);

        fs::write(parent.join("modules/source/README.md"), "# source\ndirty\n")
            .expect("dirty submodule file");

        let dirty = get_repository_snapshot(&parent).expect("dirty snapshot");
        let submodule = dirty
            .files
            .iter()
            .find(|file| file.path == "modules/source")
            .expect("dirty submodule entry");
        assert_eq!(submodule.status, ".M");
        assert!(!submodule.staged);
        assert!(submodule.unstaged);
    }

    #[test]
    fn clone_repository_clones_source_and_returns_info() {
        let temp = TestDir::new("clone");
        let source = temp.path.join("source");
        let destination = temp.path.join("destination");
        fs::create_dir_all(&source).expect("create source");
        create_source_repo(&source);

        let info = clone_repository(source.to_str().expect("source path"), &destination)
            .expect("clone repository");

        assert_eq!(info.name, "destination");
        assert_eq!(info.path, destination.to_string_lossy());
        assert!(destination.join(".git").is_dir());
        assert_eq!(info.current_branch, "main");
        assert!(info.is_clean);
        assert!(info.head_commit.is_some());
        assert_eq!(info.ahead, 0);
        assert_eq!(info.behind, 0);
    }

    #[test]
    fn repository_snapshot_parses_status_summary_and_rename() {
        let temp = TestDir::new("snapshot");
        create_source_repo(&temp.path);
        fs::rename(temp.path.join("README.md"), temp.path.join("RENAMED.md")).expect("rename file");
        git(&temp.path, &["add", "-A"]);
        fs::write(temp.path.join("untracked.txt"), "hello\n").expect("write untracked");

        let snapshot = get_repository_snapshot(&temp.path).expect("snapshot");

        assert_eq!(snapshot.repository_info.current_branch, "main");
        assert!(!snapshot.repository_info.is_clean);
        assert_eq!(snapshot.summary.total_count, 2);
        assert_eq!(snapshot.summary.staged_count, 1);
        assert_eq!(snapshot.summary.untracked_count, 1);
        assert!(
            snapshot
                .files
                .iter()
                .any(|file| file.path == "RENAMED.md"
                    && file.old_path.as_deref() == Some("README.md"))
        );
        assert!(snapshot
            .files
            .iter()
            .any(|file| file.path == "untracked.txt" && file.status == "??"));
    }

    #[test]
    fn repository_snapshot_lists_files_inside_untracked_directories() {
        let temp = TestDir::new("snapshot-untracked-directory");
        create_source_repo(&temp.path);
        fs::create_dir_all(temp.path.join(".agents/skills")).expect("create nested directory");
        fs::write(temp.path.join(".agents/config.json"), "{}\n").expect("write config");
        fs::write(temp.path.join(".agents/skills/review.md"), "review\n")
            .expect("write nested file");

        let snapshot = get_repository_snapshot(&temp.path).expect("snapshot");

        let paths: Vec<&str> = snapshot
            .files
            .iter()
            .map(|file| file.path.as_str())
            .collect();
        assert_eq!(
            paths,
            vec![".agents/config.json", ".agents/skills/review.md"]
        );
        assert_eq!(snapshot.summary.total_count, 2);
        assert_eq!(snapshot.summary.untracked_count, 2);
    }

    #[test]
    fn repository_snapshot_separates_index_and_worktree_statuses() {
        let temp = TestDir::new("status-split");
        create_source_repo(&temp.path);

        fs::write(temp.path.join("README.md"), "# source\nunstaged\n")
            .expect("modify unstaged file");
        fs::write(temp.path.join("staged.txt"), "staged\n").expect("write staged file");
        git(&temp.path, &["add", "staged.txt"]);
        fs::write(temp.path.join("partial.txt"), "base\n").expect("write partial base");
        git(&temp.path, &["add", "partial.txt"]);
        fs::write(temp.path.join("partial.txt"), "base\nunstaged\n")
            .expect("add unstaged partial change");

        let snapshot = get_repository_snapshot(&temp.path).expect("snapshot");
        let readme = snapshot
            .files
            .iter()
            .find(|file| file.path == "README.md")
            .expect("unstaged file");
        let staged = snapshot
            .files
            .iter()
            .find(|file| file.path == "staged.txt")
            .expect("staged file");
        let partial = snapshot
            .files
            .iter()
            .find(|file| file.path == "partial.txt")
            .expect("partial file");

        assert_eq!((readme.staged, readme.unstaged), (false, true));
        assert_eq!((staged.staged, staged.unstaged), (true, false));
        assert_eq!((partial.staged, partial.unstaged), (true, true));
        assert_eq!(snapshot.summary.staged_count, 2);
        assert_eq!(snapshot.summary.unstaged_count, 2);
    }

    #[test]
    fn reopen_reads_changes_missed_while_closed_with_two_git_commands() {
        let temp = TestDir::new("reopen-snapshot");
        create_source_repo(&temp.path);
        let nested = temp.path.join("nested");
        fs::create_dir(&nested).expect("create nested directory");
        let before = GitCli::command_count();
        let first = open_repository_snapshot(&nested).expect("open nested directory");
        assert!(first.repository_info.is_clean);
        assert_eq!(first.repository_info.path, canonical_repo_key(&temp.path));
        assert_eq!(GitCli::command_count() - before, 2); // resolve root + status
        let _ = get_repository_snapshot(&temp.path).expect("cached snapshot");
        assert_eq!(GitCli::command_count() - before, 2);

        fs::write(temp.path.join("README.md"), "edited while closed\n").expect("edit file");
        let reopened = open_repository_snapshot(&temp.path).expect("reopen");
        assert_eq!(reopened.summary.unstaged_count, 1);
        assert_eq!(GitCli::command_count() - before, 4);
    }

    #[test]
    fn picker_tracks_branch_changes_and_linked_worktrees_without_processes() {
        let temp = TestDir::new("picker-metadata");
        let main = temp.path.join("main");
        let linked = temp.path.join("linked");
        fs::create_dir(&main).expect("create main directory");
        create_source_repo(&main);
        git(
            &main,
            &[
                "worktree", "add", "-b", "topic/nested",
                linked.to_str().expect("linked worktree path"),
            ],
        );
        let before = GitCli::command_count();
        let (branch, parent) = repository_list_metadata(&main);
        assert_eq!(branch.as_deref(), Some("main"));
        assert!(parent.is_none());
        let (branch, parent) = repository_list_metadata(&linked);
        assert_eq!(branch.as_deref(), Some("topic/nested"));
        assert_eq!(
            parent.expect("worktree parent").path,
            canonical_repo_key(&main)
        );
        git(&linked, &["checkout", "--detach"]);
        assert!(repository_list_metadata(&linked).0.is_none());
        assert_eq!(GitCli::command_count(), before);
    }

    #[test]
    fn explicit_refresh_reads_unwatched_edits_once_and_updates_cached_status() {
        let temp = TestDir::new("explicit-refresh");
        create_source_repo(&temp.path);
        let _ = open_repository_snapshot(&temp.path).expect("open");
        fs::write(temp.path.join("README.md"), "external edit\n").expect("edit file");
        let before = GitCli::command_count();
        let fresh = refresh_repository_snapshot(&temp.path).expect("refresh");
        assert_eq!(fresh.summary.unstaged_count, 1);
        let cached = get_repository_snapshot(&temp.path).expect("cached status");
        assert_eq!(cached.summary.unstaged_count, 1);
        assert_eq!(GitCli::command_count() - before, 1);
    }

    #[test]
    fn concurrent_snapshot_queries_share_one_status_after_invalidation() {
        let temp = TestDir::new("snapshot-concurrent");
        create_source_repo(&temp.path);
        assert!(get_repository_snapshot(&temp.path).unwrap().repository_info.is_clean);
        fs::write(temp.path.join("new.txt"), "new\n").expect("write file");
        note_repository_change(&temp.path, RepoStateReason::Worktree);
        let ready = std::sync::Barrier::new(4);
        std::thread::scope(|scope| {
            let requests: Vec<_> = (0..4)
                .map(|_| scope.spawn(|| {
                    ready.wait();
                    let before = GitCli::command_count();
                    let snapshot = get_repository_snapshot(&temp.path).expect("snapshot");
                    assert_eq!(snapshot.summary.untracked_count, 1);
                    GitCli::command_count() - before
                }))
                .collect();
            let commands: usize = requests.into_iter().map(|r| r.join().unwrap()).sum();
            assert_eq!(commands, 1);
        });
    }

    #[test]
    fn branch_summary_counts_real_remote_head_branches_without_enriching_refs() {
        let temp = TestDir::new("summary-count");
        create_source_repo(&temp.path);
        git(&temp.path, &["update-ref", "refs/remotes/origin/main", "HEAD"]);
        git(
            &temp.path,
            &["symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main"],
        );
        git(&temp.path, &["update-ref", "refs/remotes/mirror/HEAD", "HEAD"]);
        let _ = get_repository_snapshot(&temp.path).expect("snapshot");
        let before = GitCli::command_count();
        let summary = get_branch_summary(&temp.path).expect("summary");
        assert_eq!((summary.local_count, summary.remote_count), (1, 2));
        assert_eq!(GitCli::command_count() - before, 1);
    }

    #[test]
    fn repository_snapshot_cache_refreshes_after_worktree_change_event() {
        let temp = TestDir::new("snapshot-cache");
        create_source_repo(&temp.path);

        let clean_snapshot = get_repository_snapshot(&temp.path).expect("clean snapshot");
        assert_eq!(clean_snapshot.summary.total_count, 0);

        fs::write(temp.path.join("new-file.txt"), "new\n").expect("write untracked");
        note_repository_change(&temp.path, RepoStateReason::Worktree);

        let changed_snapshot = get_repository_snapshot(&temp.path).expect("changed snapshot");
        assert_eq!(changed_snapshot.summary.total_count, 1);
        assert_eq!(changed_snapshot.summary.untracked_count, 1);
        assert!(changed_snapshot
            .files
            .iter()
            .any(|file| file.path == "new-file.txt" && file.status == "??"));
    }
}
