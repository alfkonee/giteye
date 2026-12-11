use crate::errors::AppError;
use crate::git::{repository_service, state_graph::RepoStateReason};
use notify::{
    event::{AccessKind, AccessMode, MetadataKind, ModifyKind},
    recommended_watcher, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher,
};
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

const WATCH_DEBOUNCE: Duration = Duration::from_millis(350);

#[derive(Default)]
pub struct RepositoryWatcherState {
    service: Mutex<Option<Arc<Mutex<WatchService>>>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct GitStateChangedPayload<'a, S> {
    repo_path: &'a str,
    reasons: S,
}

pub(crate) fn emit_repository_changes(app: &AppHandle, repo_path: &str, reasons: &[String]) {
    if !reasons.is_empty() {
        let _ = app.emit("git-state-changed", [GitStateChangedPayload { repo_path, reasons }]);
    }
}

struct WatchRoots {
    repo: PathBuf,
    git_dirs: Vec<PathBuf>,
}

impl WatchRoots {
    fn resolve(repo_path: &str) -> Result<Self, AppError> {
        let repo = canonical_or_original(Path::new(repo_path));
        let (private, common) = repository_service::repository_git_dirs(&repo)?;
        let mut git_dirs = vec![canonical_or_original(&private)];
        if private != common {
            let common = canonical_or_original(&common);
            if common != git_dirs[0] {
                git_dirs.push(common);
            }
        }
        Ok(Self { repo, git_dirs })
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Directory {
    Worktree,
    Git,
    Registry,
    Namespace,
    Recursive,
}

struct WatchService {
    watcher: RecommendedWatcher,
    repositories: HashMap<String, WatchRoots>,
    directories: HashMap<PathBuf, Directory>,
}

#[tauri::command]
pub fn start_repository_watch(
    app: AppHandle,
    state: State<'_, RepositoryWatcherState>,
    repo_path: String,
) -> Result<(), AppError> {
    let mut slot = state.service.lock().map_err(|e| AppError::IoError(e.to_string()))?;
    if slot.is_none() {
        *slot = Some(WatchService::start(app)?);
    }
    let service = slot.as_ref().unwrap();
    let mut service = service.lock().map_err(|e| AppError::IoError(e.to_string()))?;
    if service.repositories.contains_key(&repo_path) {
        return Ok(());
    }
    let result = WatchRoots::resolve(&repo_path).and_then(|roots| {
        service.watch_directory(&roots.repo, Directory::Worktree)?;
        for path in &roots.git_dirs {
            service.watch_directory(path, Directory::Git)?;
        }
        service.repositories.insert(repo_path, roots);
        Ok(())
    });
    if result.is_err() {
        service.release_unused();
        let empty = service.repositories.is_empty();
        drop(service);
        if empty {
            *slot = None;
        }
    }
    result
}

#[tauri::command]
pub fn stop_repository_watch(
    state: State<'_, RepositoryWatcherState>,
    repo_path: String,
) -> Result<(), AppError> {
    let mut slot = state.service.lock().map_err(|e| AppError::IoError(e.to_string()))?;
    if let Some(service) = slot.as_ref() {
        let mut service = service.lock().map_err(|e| AppError::IoError(e.to_string()))?;
        service.repositories.remove(&repo_path);
        if service.repositories.is_empty() {
            drop(service);
            *slot = None;
        } else {
            service.release_unused();
        }
    }
    Ok(())
}

impl WatchService {
    fn start(app: AppHandle) -> Result<Arc<Mutex<Self>>, AppError> {
        let (sender, receiver) = mpsc::channel();
        let watcher = recommended_watcher(move |event: notify::Result<Event>| {
            if let Ok(event) = event {
                if is_write(event.kind) {
                    let _ = sender.send(event);
                }
            }
        }).map_err(|e| AppError::IoError(e.to_string()))?;
        let service = Arc::new(Mutex::new(Self {
            watcher,
            repositories: HashMap::new(),
            directories: HashMap::new(),
        }));
        let weak = Arc::downgrade(&service);
        thread::spawn(move || {
            let mut paths = HashMap::new();
            while let Ok(mut event) = receiver.recv() {
                let deadline = Instant::now() + WATCH_DEBOUNCE;
                loop {
                    let structural = matches!(
                        event.kind,
                        EventKind::Create(_) | EventKind::Remove(_) | EventKind::Modify(ModifyKind::Name(_))
                    );
                    for path in event.paths {
                        *paths.entry(path).or_insert(false) |= structural;
                    }
                    let remaining = deadline.saturating_duration_since(Instant::now());
                    if remaining.is_zero() {
                        break;
                    }
                    match receiver.recv_timeout(remaining) {
                        Ok(next) => event = next,
                        Err(mpsc::RecvTimeoutError::Timeout) => break,
                        Err(mpsc::RecvTimeoutError::Disconnected) => return,
                    }
                }
                let Some(service) = weak.upgrade() else { return };
                let Ok(mut service) = service.lock() else { return };
                service.flush(&app, &paths);
                paths.clear();
            }
        });
        Ok(service)
    }

    fn flush(&mut self, app: &AppHandle, paths: &HashMap<PathBuf, bool>) {
        let mut changes = Vec::new();
        for (repo_path, roots) in &self.repositories {
            let mut reasons = Vec::new();
            for (path, structural) in paths {
                if let Some(reason) = classify_path(path, *structural, roots, &self.directories) {
                    if !reasons.contains(&reason) {
                        reasons.push(reason);
                    }
                }
            }
            if !reasons.is_empty() {
                for &reason in &reasons {
                    repository_service::note_repository_change(&roots.repo, reason);
                }
                changes.push(GitStateChangedPayload {
                    repo_path,
                    reasons: reasons.into_iter().map(reason_label).collect::<Vec<_>>(),
                });
            }
        }
        if !changes.is_empty() {
            let _ = app.emit("git-state-changed", changes);
        }
        for (path, structural) in paths {
            if *structural {
                let _ = self.refresh_directory(path);
            }
        }
    }

    fn release_unused(&mut self) {
        self.directories.retain(|path, _| {
            if self.repositories.values().any(|roots| {
                path == &roots.repo || roots.git_dirs.iter().any(|root| path.starts_with(root))
            }) {
                true
            } else {
                let _ = self.watcher.unwatch(path);
                false
            }
        });
    }

    fn watch_directory(&mut self, path: &Path, kind: Directory) -> Result<(), AppError> {
        if self.directories.contains_key(path) || !path.is_dir() {
            return Ok(());
        }
        let mode = if kind == Directory::Recursive {
            RecursiveMode::Recursive
        } else {
            RecursiveMode::NonRecursive
        };
        self.watcher
            .watch(path, mode)
            .map_err(|e| AppError::IoError(e.to_string()))?;
        self.directories.insert(path.to_path_buf(), kind);
        match kind {
            Directory::Git => {
                for (name, kind) in GIT_CHILDREN {
                    self.watch_directory(&path.join(name), kind)?;
                }
            }
            Directory::Registry | Directory::Namespace => {
                if let Ok(entries) = std::fs::read_dir(path) {
                    for entry in entries.flatten() {
                        if entry.file_type().is_ok_and(|ty| ty.is_dir()) {
                            let child = entry.path();
                            self.watch_directory(&child, registry_entry(&child))?;
                        }
                    }
                }
            }
            _ => {}
        }
        Ok(())
    }

    fn forget_subtree(&mut self, root: &Path) {
        self.directories.retain(|path, _| {
            if !path.starts_with(root) {
                return true;
            }
            let _ = self.watcher.unwatch(path);
            false
        });
    }

    // Only changes to registration boundaries need work. Creating a branch in
    // a recursive refs watch or a directory of source files does not rescan Git.
    fn refresh_directory(&mut self, path: &Path) -> Result<(), AppError> {
        let Some(parent) = path.parent() else { return Ok(()) };
        let name = path.file_name().and_then(|name| name.to_str());
        let parent_kind = self.directories.get(parent).copied();
        if parent_kind == Some(Directory::Namespace)
            && matches!(name, Some("HEAD" | "config" | "objects"))
            && registry_entry(parent) == Directory::Git
        {
            // A newly created module is a namespace until its Git metadata exists.
            self.forget_subtree(parent);
            return self.watch_directory(parent, Directory::Git);
        }
        let kind = if let Some(kind) = self.directories.get(path).copied() {
            // Remove/recreate within one window can leave an OS watch on the old inode.
            self.forget_subtree(path);
            kind
        } else {
            match parent_kind {
                Some(Directory::Git) => match GIT_CHILDREN
                    .into_iter()
                    .find_map(|(child, kind)| (Some(child) == name).then_some(kind))
                {
                    Some(kind) => kind,
                    None => return Ok(()),
                },
                Some(Directory::Registry | Directory::Namespace)
                    if path.symlink_metadata().is_ok_and(|m| m.is_dir()) =>
                {
                    registry_entry(path)
                }
                Some(Directory::Worktree) if name == Some(".git") => Directory::Git,
                _ => return Ok(()),
            }
        };
        self.watch_directory(path, kind)
    }
}

const GIT_CHILDREN: [(&str, Directory); 6] = [
    ("refs", Directory::Recursive),
    ("rebase-apply", Directory::Recursive),
    ("rebase-merge", Directory::Recursive),
    ("sequencer", Directory::Recursive),
    ("worktrees", Directory::Registry),
    ("modules", Directory::Registry),
];

fn registry_entry(path: &Path) -> Directory {
    if path.join("HEAD").is_file() || path.join("config").is_file() || path.join("objects").is_dir() {
        Directory::Git
    } else {
        Directory::Namespace
    }
}

fn canonical_or_original(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

fn is_write(kind: EventKind) -> bool {
    match kind {
        EventKind::Access(access) => matches!(access, AccessKind::Close(AccessMode::Write)),
        EventKind::Modify(ModifyKind::Metadata(MetadataKind::AccessTime)) => false,
        _ => true,
    }
}

fn classify_path(
    path: &Path,
    structural: bool,
    roots: &WatchRoots,
    dirs: &HashMap<PathBuf, Directory>,
) -> Option<RepoStateReason> {
    if path.parent() == Some(roots.repo.as_path()) && path.file_name()? == ".gitmodules" {
        return Some(RepoStateReason::Worktree);
    }
    if path.file_name()?.as_encoded_bytes().ends_with(b".lock") {
        return None;
    }
    // Private directory first: a linked worktree's HEAD is its own ref, not
    // just a change in the common worktree registry.
    let root = roots.git_dirs.iter().find(|dir| path.starts_with(dir))?;
    let relative = path.strip_prefix(root).ok()?;
    let first = relative.components().next()?.as_os_str().to_str()?;
    if matches!(first, "modules" | "worktrees") {
        if structural
            && (relative.parent() == Some(Path::new(""))
                || matches!(dirs.get(path.parent()?), Some(Directory::Registry | Directory::Namespace)))
        {
            return Some(RepoStateReason::Worktree);
        }
        let nested = path.ancestors().skip(1)
            .take_while(|p| *p != root)
            .find(|p| dirs.get(*p) == Some(&Directory::Git))?;
        let inner = path.strip_prefix(nested).ok()?
            .components().next()?.as_os_str().to_str()?;
        if git_metadata_reason(inner).is_some() || (structural && matches!(inner, "worktrees" | "modules")) {
            return Some(RepoStateReason::Worktree);
        }
        return None;
    }
    git_metadata_reason(first)
}

fn reason_label(reason: RepoStateReason) -> &'static str {
    match reason {
        RepoStateReason::Worktree => "worktree",
        RepoStateReason::Refs => "refs",
        RepoStateReason::Remote => "remote",
        RepoStateReason::Rebase => "rebase",
    }
}

fn git_metadata_reason(first: &str) -> Option<RepoStateReason> {
    match first {
        "index" | "locked" | "gitdir" | "commondir" => Some(RepoStateReason::Worktree),
        "FETCH_HEAD" | "config" | "config.worktree" => Some(RepoStateReason::Remote),
        "rebase-apply" | "rebase-merge" | "sequencer" => Some(RepoStateReason::Rebase),
        "HEAD" | "ORIG_HEAD" | "MERGE_HEAD" | "REBASE_HEAD" | "CHERRY_PICK_HEAD"
        | "REVERT_HEAD" | "packed-refs" | "refs" => Some(RepoStateReason::Refs),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reason(path: &str, structural: bool) -> Option<RepoStateReason> {
        let roots = WatchRoots {
            repo: PathBuf::from("/linked"),
            git_dirs: vec![PathBuf::from("/repo/.git/worktrees/linked"), PathBuf::from("/repo/.git")],
        };
        let dirs = [
            ("/repo/.git/worktrees", Directory::Registry),
            ("/repo/.git/modules/ui", Directory::Git),
        ].into_iter().map(|(path, kind)| (PathBuf::from(path), kind)).collect();
        classify_path(Path::new(path), structural, &roots, &dirs)
    }

    #[test]
    fn metadata_reads_do_not_invalidate_repository_queries() {
        assert!(!is_write(EventKind::Access(AccessKind::Read)));
        assert!(!is_write(EventKind::Modify(ModifyKind::Metadata(MetadataKind::AccessTime))));
        assert!(is_write(EventKind::Access(AccessKind::Close(AccessMode::Write))));
    }

    #[test]
    fn linked_worktree_observes_common_refs_and_its_own_head() {
        for path in ["/repo/.git/refs/heads/main", "/repo/.git/worktrees/linked/HEAD"] {
            assert_eq!(reason(path, false), Some(RepoStateReason::Refs));
        }
    }

    #[test]
    fn workspace_metadata_changes_refresh_linked_and_submodule_lists() {
        for path in ["/repo/.git/worktrees/other", "/repo/.git/modules/ui/HEAD", "/repo/.git/modules/ui/refs/heads/main", "/linked/.gitmodules"] {
            assert_eq!(reason(path, true), Some(RepoStateReason::Worktree));
        }
    }

    #[test]
    fn locks_and_incidental_nested_metadata_do_not_refresh_repo_lists() {
        for path in ["/linked/main.rs", "/repo/.git/index.lock", "/repo/.git/objects/pack/data.pack", "/repo/.git/modules/ui/index.lock", "/repo/.git/modules/ui/objects", "/repo/.git/modules/ui/logs", "/repo/.git/modules/ui"] {
            assert_eq!(reason(path, false), None);
        }
    }
}
