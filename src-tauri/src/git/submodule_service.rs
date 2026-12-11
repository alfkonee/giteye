use crate::errors::AppError;
use crate::git::cli::GitCli;
use crate::git::worktree_service::{checkout_status, CheckoutStatus};
use crate::models::submodule::{Submodule, SubmoduleForeachStatus, SubmoduleStatus};
use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};

#[derive(Clone, Debug, Default)]
struct SubmoduleConfig {
    name: String,
    path: String,
    url: Option<String>,
    branch: Option<String>,
}

#[derive(Clone, Debug)]
struct SubmoduleStatusLine {
    marker: char,
    commit: Option<String>,
    path: String,
}

pub fn list_submodules(repo_path: &Path) -> Result<Vec<Submodule>, AppError> {
    let gitmodules_path = repo_path.join(".gitmodules");
    if !gitmodules_path.is_file() {
        return Ok(Vec::new());
    }

    let configs = read_gitmodules(repo_path)?;
    if configs.is_empty() {
        return Ok(Vec::new());
    }

    let status_lines = read_submodule_status(repo_path)?;
    let status_by_path: HashMap<&str, &SubmoduleStatusLine> = status_lines
        .iter()
        .map(|status| (status.path.as_str(), status))
        .collect();
    let mut parent = parent_states(repo_path, &configs)?;

    configs
        .into_iter()
        .map(|config| {
            let status_line = status_by_path.get(config.path.as_str()).copied();
            let parent = parent.remove(&config.path).unwrap_or_default();
            let pinned_commit = parent.pinned.or_else(|| status_line.and_then(|s| s.commit.clone()));
            let is_initialized = status_line
                .map(|status| status.marker != '-')
                .unwrap_or_else(|| repo_path.join(&config.path).join(".git").exists());
            let checkout = checkout_details(
                repo_path,
                config.path.clone(),
                status_line.map(|line| line.marker).unwrap_or(if is_initialized { ' ' } else { '-' }),
            )?;
            let behind = checkout.behind;
            let ahead = checkout.ahead;
            let nested_prefix = format!("{}/", config.path);
            let is_recursive = status_lines
                .iter()
                .any(|status| status.path.starts_with(&nested_prefix));
            let has_changes = parent.changed || checkout.modified_files != 0 || checkout.staged_files != 0;
            let status = classify_status(
                status_line.map(|status| status.marker),
                pinned_commit.as_deref(),
                checkout.head.as_deref(),
                behind,
                has_changes,
                parent.conflict,
            );

            Ok(Submodule {
                path: config.path,
                name: config.name,
                url: config.url,
                branch: config.branch,
                pinned_commit,
                current_commit: checkout.head.clone(),
                status,
                is_initialized,
                is_recursive,
                behind,
                ahead,
                has_changes,
                checkout,
            })
        })
        .collect()
}

pub fn submodule_count_and_behind(repo_path: &Path) -> Result<(u32, u32), AppError> {
    let gitmodules_path = repo_path.join(".gitmodules");
    if !gitmodules_path.is_file() {
        return Ok((0, 0));
    }

    let configs = read_gitmodules(repo_path)?;
    let status_lines = read_submodule_status(repo_path).unwrap_or_default();
    let behind_count = status_lines
        .iter()
        .filter(|line| matches!(line.marker, '+' | 'U'))
        .count() as u32;

    Ok((configs.len() as u32, behind_count))
}

pub fn add_submodule(
    repo_path: &Path,
    url: &str,
    path: &str,
    branch: Option<&str>,
    name: Option<&str>,
) -> Result<(), AppError> {
    let url = validate_git_arg("submodule URL", url)?;
    validate_relative_path(path)?;
    let branch = branch
        .map(|branch| validate_git_arg("submodule branch", branch))
        .transpose()?;
    let name = name
        .map(|name| validate_git_arg("submodule name", name))
        .transpose()?;

    let mut args = vec!["submodule", "add"];
    if let Some(branch) = branch.as_deref() {
        args.extend(["--branch", branch]);
    }
    if let Some(name) = name.as_deref() {
        args.extend(["--name", name]);
    }
    args.push("--");
    args.push(&url);
    args.push(path);

    GitCli::run(repo_path, &args)?;
    Ok(())
}

pub fn submodule_set_branch(repo_path: &Path, path: &str, branch: &str) -> Result<(), AppError> {
    validate_relative_path(path)?;
    let branch = validate_git_arg("branch", branch)?;
    GitCli::run(
        repo_path,
        &["submodule", "set-branch", "--branch", &branch, "--", path],
    )?;
    GitCli::run(repo_path, &["submodule", "sync", "--", path])?;
    Ok(())
}

pub fn submodule_foreach_status(
    repo_path: &Path,
    recursive: bool,
) -> Result<Vec<SubmoduleForeachStatus>, AppError> {
    let status_lines = read_submodule_status_for(repo_path, recursive)?;

    status_lines
        .into_iter()
        .map(|line| checkout_details(repo_path, line.path, line.marker))
        .collect()
}

pub fn open_submodule(repo_path: &Path, path: &str) -> Result<String, AppError> {
    let submodule_path = checked_submodule_path(repo_path, path)?;
    Ok(submodule_path.to_string_lossy().to_string())
}

pub fn bump_submodule(repo_path: &Path, path: &str) -> Result<(), AppError> {
    validate_relative_path(path)?;
    GitCli::run(repo_path, &["add", "--", path])?;
    Ok(())
}

fn read_gitmodules(repo_path: &Path) -> Result<Vec<SubmoduleConfig>, AppError> {
    let output = GitCli::run(
        repo_path,
        &[
            "config",
            "-f",
            ".gitmodules",
            "--null",
            "--get-regexp",
            r#"^submodule\..*\.(path|url|branch)$"#,
        ],
    )?;
    let mut by_name: HashMap<String, SubmoduleConfig> = HashMap::new();

    for record in output.split_terminator('\0') {
        let Some((key, value)) = record.split_once('\n') else {
            continue;
        };
        let Some(rest) = key.strip_prefix("submodule.") else {
            continue;
        };
        let Some((name, field)) = rest.rsplit_once('.') else {
            continue;
        };
        let entry = by_name
            .entry(name.to_string())
            .or_insert_with(|| SubmoduleConfig {
                name: name.to_string(),
                ..SubmoduleConfig::default()
            });
        match field {
            "path" => entry.path = value.to_string(),
            "url" => entry.url = Some(value.to_string()),
            "branch" => entry.branch = Some(value.to_string()),
            _ => {}
        }
    }

    let mut configs: Vec<SubmoduleConfig> = by_name
        .into_values()
        .filter(|config| !config.path.is_empty())
        .collect();
    configs.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(configs)
}

fn read_submodule_status(repo_path: &Path) -> Result<Vec<SubmoduleStatusLine>, AppError> {
    read_submodule_status_for(repo_path, true)
}

fn read_submodule_status_for(
    repo_path: &Path,
    recursive: bool,
) -> Result<Vec<SubmoduleStatusLine>, AppError> {
    let mut args = vec!["submodule", "status"];
    if recursive {
        args.push("--recursive");
    }
    match GitCli::run(repo_path, &args) {
        Ok(output) => Ok(output.lines().filter_map(parse_status_line).collect()),
        Err(AppError::GitError(message)) if message.contains("no submodule mapping found") => {
            Ok(Vec::new())
        }
        Err(error) => Err(error),
    }
}

fn parse_status_line(line: &str) -> Option<SubmoduleStatusLine> {
    let mut chars = line.chars();
    let marker = chars.next()?;
    let rest = chars.as_str().trim_start();
    let (commit, path_and_description) = rest.split_once(' ')?;
    let path = if matches!(marker, ' ' | '+') && path_and_description.ends_with(')') {
        path_and_description.rsplit_once(" (").map_or(path_and_description, |(path, _)| path)
    } else {
        path_and_description
    };
    Some(SubmoduleStatusLine {
        marker,
        commit: Some(commit.to_string()),
        path: path.to_string(),
    })
}

fn checkout_details(repo_path: &Path, path: String, marker: char) -> Result<SubmoduleForeachStatus, AppError> {
    validate_relative_path(&path)?;
    let initialized = marker != '-';
    let checkout = if initialized {
        match checkout_status(repo_path, &path) {
            Ok(status) => status,
            Err(AppError::GitError(_)) => CheckoutStatus::default(),
            Err(error) => return Err(error),
        }
    } else {
        CheckoutStatus::default()
    };
    let status = match marker {
        'U' => "Conflict",
        '-' => "Uninitialized",
        '+' => "Modified",
        _ if checkout.modified != 0 || checkout.staged != 0 => "Modified",
        _ => "Clean",
    };
    Ok(SubmoduleForeachStatus {
        path,
        initialized,
        detached: checkout.head.is_some() && checkout.branch.is_none(),
        head: checkout.head,
        branch: checkout.branch,
        ahead: checkout.ahead,
        behind: checkout.behind,
        modified_files: checkout.modified,
        staged_files: checkout.staged,
        status: status.to_string(),
    })
}

#[derive(Default)]
struct ParentState {
    pinned: Option<String>,
    changed: bool,
    conflict: bool,
}

fn parent_states(repo_path: &Path, configs: &[SubmoduleConfig]) -> Result<HashMap<String, ParentState>, AppError> {
    let mut states = HashMap::new();
    let mut remaining = configs;
    while !remaining.is_empty() {
        // Use literal paths; bound argv even on Windows, without walking the
        // entire superproject tree just to read a handful of nested gitlinks.
        let mut size = 0;
        let count = remaining.iter().take_while(|config| {
            size += config.path.len() * 2 + 3;
            size <= 24_000
        }).count().max(1);
        let (batch, rest) = remaining.split_at(count);
        remaining = rest;
        let mut args = vec!["--literal-pathspecs", "ls-tree", "-z", "HEAD", "--"];
        args.extend(batch.iter().map(|config| config.path.as_str()));
        let output = GitCli::run(repo_path, &args)?;
        for record in output.split_terminator('\0') {
            if let Some((metadata, path)) = record.split_once('\t') {
                let state: &mut ParentState = states.entry(path.to_string()).or_default();
                state.pinned = metadata.split_whitespace().nth(2).map(str::to_owned);
            }
        }
        args.clear();
        args.extend(["--literal-pathspecs", "--no-optional-locks", "status", "--porcelain=v1", "-z",
            "--ignore-submodules=none", "--no-renames", "--"]);
        for config in batch {
            args.push(&config.path);
            if !states.contains_key(&config.path) {
                states.insert(config.path.clone(), ParentState::default());
            }
        }
        let output = GitCli::run(repo_path, &args)?;
        for record in output.split_terminator('\0') {
            let Some(path) = record.get(3..) else { continue };
            // A stale .gitmodules entry may now refer to a regular directory.
            let mut path = path.trim_end_matches('/');
            loop {
                if let Some(state) = states.get_mut(path) {
                    state.changed = true;
                    state.conflict |= matches!(&record.as_bytes()[..2], b"DD" | b"AU" | b"UD" | b"UA" | b"DU" | b"AA" | b"UU");
                    break;
                }
                let Some((prefix, _)) = path.rsplit_once('/') else { break };
                path = prefix;
            }
        }
    }
    Ok(states)
}

fn classify_status(
    marker: Option<char>,
    pinned_commit: Option<&str>,
    current_commit: Option<&str>,
    behind: u32,
    has_changes: bool,
    parent_has_conflict: bool,
) -> SubmoduleStatus {
    match marker {
        _ if parent_has_conflict => SubmoduleStatus::Conflict,
        Some('U') => SubmoduleStatus::Conflict,
        Some('-') => SubmoduleStatus::Uninitialized,
        _ if has_changes => SubmoduleStatus::Modified,
        Some('+') => SubmoduleStatus::Modified,
        _ if pinned_commit.is_some()
            && current_commit.is_some()
            && pinned_commit != current_commit =>
        {
            SubmoduleStatus::Modified
        }
        _ if behind > 0 => SubmoduleStatus::UpdatesAvailable,
        _ => SubmoduleStatus::UpToDate,
    }
}

fn checked_submodule_path(repo_path: &Path, path: &str) -> Result<PathBuf, AppError> {
    validate_relative_path(path)?;
    let full_path = repo_path.join(path);
    if !full_path.exists() {
        return Err(AppError::InvalidPath(path.to_string()));
    }
    full_path
        .canonicalize()
        .map_err(|error| AppError::IoError(error.to_string()))
}

pub(crate) fn validate_relative_path(path: &str) -> Result<(), AppError> {
    let candidate = Path::new(path);
    if path.is_empty()
        || candidate.is_absolute()
        || candidate.components().any(|component| {
            matches!(
                component,
                Component::ParentDir
                    | Component::RootDir
                    | Component::Prefix(_)
                    | Component::CurDir
            )
        })
    {
        return Err(AppError::InvalidPath(path.to_string()));
    }
    Ok(())
}

fn validate_git_arg(label: &str, value: &str) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.chars().any(|character| character.is_control()) {
        return Err(AppError::GitError(format!("Invalid {label}: {value}")));
    }
    Ok(trimmed.to_string())
}

#[cfg(test)]
mod tests {
    use super::{classify_status, parse_status_line, validate_git_arg, validate_relative_path};
    use crate::models::submodule::SubmoduleStatus;

    #[test]
    fn parses_submodule_status_lines() {
        let initialized = parse_status_line(" a1b2c3d libs/ui-kit (v1.0.0)").unwrap();
        assert_eq!(initialized.marker, ' ');
        assert_eq!(initialized.commit.as_deref(), Some("a1b2c3d"));
        assert_eq!(initialized.path, "libs/ui-kit");

        let uninitialized = parse_status_line("-d4e5f6a libs/payments").unwrap();
        assert_eq!(uninitialized.marker, '-');
        assert_eq!(uninitialized.commit.as_deref(), Some("d4e5f6a"));
        assert_eq!(uninitialized.path, "libs/payments");

        let spaced = parse_status_line("+123 lib/one (debug) build (tags/v1)").unwrap();
        assert_eq!(spaced.path, "lib/one (debug) build");
        let uninitialized = parse_status_line("-123 lib/two (test)").unwrap();
        assert_eq!(uninitialized.path, "lib/two (test)");
    }

    #[test]
    fn classifies_submodule_states() {
        assert_eq!(
            classify_status(Some('-'), None, None, 0, false, false),
            SubmoduleStatus::Uninitialized
        );
        assert_eq!(
            classify_status(Some('U'), None, None, 0, false, false),
            SubmoduleStatus::Conflict
        );
        assert_eq!(
            classify_status(Some(' '), Some("a"), Some("b"), 0, false, false),
            SubmoduleStatus::Modified
        );
        assert_eq!(
            classify_status(Some(' '), Some("a"), Some("a"), 2, false, false),
            SubmoduleStatus::UpdatesAvailable
        );
        assert_eq!(
            classify_status(Some(' '), Some("a"), Some("a"), 0, false, false),
            SubmoduleStatus::UpToDate
        );
    }

    #[test]
    fn rejects_unsafe_submodule_paths() {
        assert!(validate_relative_path("libs/ui-kit").is_ok());
        assert!(validate_relative_path("../outside").is_err());
        assert!(validate_relative_path("/absolute").is_err());
        assert!(validate_relative_path("./relative").is_err());
    }

    #[test]
    fn rejects_empty_or_control_branch_names() {
        assert_eq!(validate_git_arg("branch", " main ").unwrap(), "main");
        assert!(validate_git_arg("branch", "").is_err());
        assert!(validate_git_arg("branch", "feature\nbad").is_err());
    }
}
