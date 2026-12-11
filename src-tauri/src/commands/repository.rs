use crate::errors::AppError;
use crate::git::cli::GitCli;
use crate::git::job_runner::{GitJobRequest, GitJobRunnerState};
use crate::git::repository_service;
use crate::models::{
    BranchSummary, GitJobSummary, RepositoryInfo, RepositorySnapshot, WorkspaceSummary,
};
use crate::storage;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn open_repository(
    path: String,
    app_handle: AppHandle,
) -> Result<RepositorySnapshot, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let snapshot = repository_service::open_repository_snapshot(Path::new(&path))?;
        storage::save_recent_repository(
            &app_handle,
            &snapshot.repository_info.path,
            &snapshot.repository_info.name,
        )?;
        Ok(snapshot)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn init_repository(
    path: String,
    app_handle: AppHandle,
) -> Result<RepositorySnapshot, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let snapshot = repository_service::init_repository(Path::new(&path))?;
        storage::save_recent_repository(&app_handle, &path, &snapshot.repository_info.name)?;
        Ok(snapshot)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub fn clone_repository(
    app_handle: AppHandle,
    jobs: State<'_, GitJobRunnerState>,
    url: String,
    destination: String,
) -> Result<GitJobSummary, AppError> {
    let destination_path = PathBuf::from(&destination);
    let parent = destination_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .to_path_buf();
    let Some(name) = destination_path
        .file_name()
        .and_then(|value| value.to_str())
    else {
        return Err(AppError::InvalidPath(destination));
    };
    let args = vec!["clone".to_string(), url, name.to_string()];
    let hook_destination = destination.clone();
    let hook_app = app_handle.clone();
    let request = GitJobRequest::new(destination, "clone", "Clone repository", args)
        .with_working_dir(parent)
        .with_invalidation_reasons(vec!["worktree", "refs", "remote"])
        .on_success(Box::new(move || {
            let name = GitCli::repo_name_from_path(Path::new(&hook_destination));
            let _ = storage::save_recent_repository(&hook_app, &hook_destination, &name);
        }));
    jobs.start_job(app_handle, request)
}

#[tauri::command]
pub async fn get_repository_info(path: String) -> Result<RepositoryInfo, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        repository_service::get_repository_info(Path::new(&path))
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn get_repository_snapshot(path: String) -> Result<RepositorySnapshot, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        repository_service::refresh_repository_snapshot(Path::new(&path))
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn get_branch_summary(path: String) -> Result<BranchSummary, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        repository_service::get_branch_summary(Path::new(&path))
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn get_workspace_summary(path: String) -> Result<WorkspaceSummary, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        repository_service::get_workspace_summary(Path::new(&path))
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn list_recent_repositories(
    app_handle: AppHandle,
) -> Result<Vec<storage::RecentRepo>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repositories = storage::load_recent_repositories(&app_handle)?;
        enrich_recent_relationships(&mut repositories);
        Ok(repositories)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn list_favorite_repositories(
    app_handle: AppHandle,
) -> Result<Vec<storage::FavoriteRepo>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repositories = storage::load_favorite_repositories(&app_handle)?;
        enrich_favorite_relationships(&mut repositories);
        Ok(repositories)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn set_repository_favorite(
    app_handle: AppHandle,
    repo_path: String,
    name: String,
    favorite: bool,
) -> Result<Vec<storage::FavoriteRepo>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repositories =
            storage::set_repository_favorite(&app_handle, &repo_path, &name, favorite)?;
        enrich_favorite_relationships(&mut repositories);
        Ok(repositories)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

#[tauri::command]
pub async fn remove_recent_repository(
    app_handle: AppHandle,
    repo_path: String,
) -> Result<Vec<storage::RecentRepo>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut repositories = storage::remove_recent_repository(&app_handle, &repo_path)?;
        enrich_recent_relationships(&mut repositories);
        Ok(repositories)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}

const ACTIVITY_BATCH_SIZE: usize = 4;

fn enrich_recent_relationships(repositories: &mut [storage::RecentRepo]) {
    for repository in repositories {
        let path = Path::new(&repository.path);
        repository.is_stale = !path.exists();
        if !repository.is_stale {
            let (branch, parent) = repository_service::repository_list_metadata(path);
            repository.current_branch = branch;
            (
                repository.parent_path,
                repository.parent_name,
                repository.relationship_kind,
            ) = parent_fields(parent);
        }
    }
}

fn enrich_favorite_relationships(repositories: &mut [storage::FavoriteRepo]) {
    for repository in repositories {
        let (branch, parent) =
            repository_service::repository_list_metadata(Path::new(&repository.path));
        repository.current_branch = branch;
        (
            repository.parent_path,
            repository.parent_name,
            repository.relationship_kind,
        ) = parent_fields(parent);
    }
}

fn parent_fields(
    parent: Option<crate::models::RepositoryParent>,
) -> (Option<String>, Option<String>, Option<String>) {
    match parent {
        Some(parent) => (
            Some(parent.path),
            Some(parent.name),
            Some(parent.relationship_kind),
        ),
        None => (None, None, None),
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HubCommitActivity {
    pub path: String,
    pub commits_this_week: u32,
}

#[tauri::command]
pub async fn hub_commit_activity(
    repo_paths: Vec<String>,
) -> Result<Vec<HubCommitActivity>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut results = Vec::with_capacity(repo_paths.len());
        for chunk in repo_paths.chunks(ACTIVITY_BATCH_SIZE) {
            let mut partial: Vec<HubCommitActivity> = chunk
                .iter()
                .map(|path| HubCommitActivity {
                    path: path.clone(),
                    commits_this_week: 0,
                })
                .collect();
            std::thread::scope(|scope| {
                for entry in partial.iter_mut() {
                    scope.spawn(move || {
                        entry.commits_this_week = GitCli::run(
                            Path::new(&entry.path),
                            &["rev-list", "--count", "--since=7 days ago", "HEAD"],
                        )
                        .ok()
                        .and_then(|value| value.trim().parse::<u32>().ok())
                        .unwrap_or(0);
                    });
                }
            });
            results.extend(partial);
        }
        Ok(results)
    })
    .await
    .map_err(|error| AppError::IoError(error.to_string()))?
}
