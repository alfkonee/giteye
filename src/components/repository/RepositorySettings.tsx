import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, GitBranch, Settings2, Trash2 } from "lucide-react";
import { cn } from "../../lib/cn";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { useAppStore } from "../../stores/app-store";
import { CollaborationConnect } from "../collaboration/CollaborationConnect";
import { appDialog } from "../common/AppDialogProvider";
import { Button } from "../ui";
import { RemotesView } from "./LocalGitViews";

const tabs = [
  { id: "general", label: "General" },
  { id: "remotes", label: "Remotes" },
  { id: "hooks", label: "Git Hooks" },
  { id: "security", label: "Security" },
  { id: "integrations", label: "Integrations" },
] as const;

type RepoSettingsTab = (typeof tabs)[number]["id"];
type RepositoryPrefs = { linearHistory: boolean; deleteHeadBranches: boolean };

const rowClass = "flex min-w-0 flex-wrap items-center justify-between gap-x-[var(--space-3)] gap-y-1 px-[var(--space-3)] py-[var(--space-form-row)]";
const detailClass = "text-[length:var(--font-size-caption)] leading-relaxed text-[var(--color-text-muted)]";
const labelClass = "text-xs font-medium text-[var(--color-text-primary)]";

function prefsKey(repoPath: string) {
  return `giteye.repo-prefs:${repoPath}`;
}

function loadPrefs(repoPath: string): RepositoryPrefs {
  try {
    const raw = localStorage.getItem(prefsKey(repoPath));
    if (raw) {
      const prefs = JSON.parse(raw) as Partial<RepositoryPrefs> | null;
      return {
        linearHistory: prefs?.linearHistory === true,
        deleteHeadBranches: prefs?.deleteHeadBranches === true,
      };
    }
  } catch {
    // Use defaults if the stored preferences cannot be read.
  }
  return { linearHistory: false, deleteHeadBranches: false };
}

function SettingsSection({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--color-border-muted)]">
      <header className="bg-[var(--color-bg-secondary)] px-[var(--space-3)] py-[var(--space-2)]">
        <h2 className="text-[13px] font-semibold text-[var(--color-text-primary)]">{title}</h2>
        {detail && <p className={detailClass}>{detail}</p>}
      </header>
      <div className="divide-y divide-[var(--color-border-muted)] border-t border-[var(--color-border-muted)]">
        {children}
      </div>
    </section>
  );
}

function SettingsRow({ label, detail, children }: { label: string; detail?: string; children?: ReactNode }) {
  return (
    <div className={rowClass}>
      <div className="min-w-0">
        <div className={labelClass}>{label}</div>
        {detail && <p className={detailClass}>{detail}</p>}
      </div>
      {children}
    </div>
  );
}

function PreferenceRow({ label, detail, checked, onChange }: {
  label: string;
  detail: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label className={cn(rowClass, "cursor-pointer flex-nowrap")}>
      <span className="min-w-0">
        <span className={cn(labelClass, "block")} id={`${id}-label`}>{label}</span>
        <span className={cn(detailClass, "block")} id={`${id}-detail`}>{detail}</span>
      </span>
      <input
        type="checkbox"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-detail`}
        className="size-4 shrink-0 accent-[var(--color-accent)]"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  );
}

function helperCount(count: number) {
  return count === 0 ? "None configured" : `${count} configured`;
}

export function RepositorySettings() {
  const repoPath = useAppStore((state) => state.activeRepoPath);
  return repoPath ? <RepositorySettingsForPath key={repoPath} repoPath={repoPath} /> : null;
}

function RepositorySettingsForPath({ repoPath }: { repoPath: string }) {
  const id = useId();
  const queryClient = useQueryClient();
  const setActiveView = useAppStore((state) => state.setActiveView);
  const closeRepoPath = useAppStore((state) => state.closeRepoPath);
  const openGlobalSecuritySettings = useAppStore((state) => state.openGlobalSecuritySettings);
  const [tab, setTab] = useState<RepoSettingsTab>("general");
  const [prefs, setPrefs] = useState(() => loadPrefs(repoPath));
  const { data: repoInfo } = useQuery(gitQueries.repositoryInfo(repoPath));
  const remotes = useQuery(gitQueries.remotes(repoPath, tab === "general" || tab === "remotes"));
  const lfs = useQuery(gitQueries.lfsStatus(repoPath, tab === "hooks"));
  const credentials = useQuery(gitQueries.gitCredentialConfig(repoPath, tab === "security"));
  const removeRecent = useMutation(gitMutations.removeRecentRepository(queryClient));

  const name = repoInfo?.name ?? (repoPath.split(/[\\/]/).filter(Boolean).pop() ?? repoPath);
  const remoteCount = remotes.data?.length;
  const remoteSummary = remoteCount === undefined
    ? (remotes.isError ? "Remote configuration unavailable" : "Checking remotes…")
    : remoteCount === 0 ? "No remotes configured" : `${remoteCount} configured`;
  const lfsStatus = lfs.data
    ? !lfs.data.available ? "Git LFS unavailable" : lfs.data.hooksInstalled ? "Configured" : "Not configured"
    : lfs.isError ? "Status unavailable" : "Checking…";
  const credentialStatus = credentials.isError ? "Status unavailable" : "Checking…";
  const tabId = (value: RepoSettingsTab) => `${id}-tab-${value}`;

  const activateTab = (value: RepoSettingsTab) => {
    setTab(value);
    document.getElementById(tabId(value))?.focus();
  };

  const handleTabKey = (event: KeyboardEvent, index: number) => {
    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight": nextIndex = (index + 1) % tabs.length; break;
      case "ArrowLeft": nextIndex = (index + tabs.length - 1) % tabs.length; break;
      case "Home": nextIndex = 0; break;
      case "End": nextIndex = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    activateTab(tabs[nextIndex].id);
  };

  const persistPrefs = (key: keyof RepositoryPrefs, checked: boolean) => {
    const next = { ...prefs, [key]: checked };
    try {
      localStorage.setItem(prefsKey(repoPath), JSON.stringify(next));
    } catch {
      void appDialog.alert("GitEye could not save this preference on this device.", "Repository preferences not saved");
      return;
    }
    setPrefs(next);
  };

  const closeWorkspace = async (forgetRecent = false) => {
    const confirmed = await appDialog.confirm(
      forgetRecent
        ? `Remove "${name}" from GitEye recents and close it?\n\n${repoPath}\n\nFiles on disk are not deleted.`
        : `Close "${name}" in GitEye?\n\n${repoPath}\n\nFiles on disk are not changed.`,
      forgetRecent ? "Remove repository from GitEye?" : "Close workspace?",
      forgetRecent ? "danger" : "default",
    );
    if (!confirmed) return;
    if (forgetRecent) {
      try {
        await removeRecent.mutateAsync(repoPath);
      } catch {
        // The mutation reports the error; keep the workspace open.
        return;
      }
    }
    closeRepoPath(repoPath);
  };

  return (
    <div data-testid="repository-settings" className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--color-bg-primary)]">
      <header className="shrink-0 border-b border-[var(--color-border-muted)] px-[var(--space-page)] pt-[var(--space-3)]">
        <div className="flex min-w-0 items-start gap-[var(--space-2)]">
          <Settings2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--color-accent)]" />
          <div className="min-w-0 flex-1">
            <h1 className="text-[length:var(--font-size-title)] font-semibold text-[var(--color-text-primary)]">Repository settings</h1>
            <p className={cn(detailClass, "flex min-w-0 items-baseline gap-2")}>
              <span className="min-w-0 shrink-0 truncate font-medium text-[var(--color-text-secondary)] [max-width:50%]" title={name}>{name}</span>
              <span className="giteye-mono min-w-0 truncate" title={repoPath}>{repoPath}</span>
            </p>
          </div>
        </div>
        <div className="giteye-secondary-nav mt-[var(--space-2)] flex gap-1 overflow-x-auto pb-[var(--space-1)]" role="tablist" aria-label="Repository settings">
          {tabs.map(({ id: value, label }, index) => (
            <button
              key={value}
              id={tabId(value)}
              type="button"
              role="tab"
              aria-controls={`${id}-panel`}
              aria-selected={tab === value}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
              onKeyDown={(event) => handleTabKey(event, index)}
              className="shrink-0 whitespace-nowrap px-[var(--space-2)]"
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={tabId(tab)} tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-auto px-[var(--space-page)] py-[var(--space-3)]">
        <div className="mx-auto max-w-4xl space-y-[var(--space-section)]">
          {tab === "general" && (
            <>
              <SettingsSection title="Working copy">
                <SettingsRow label="Current branch" detail="The branch checked out in this working copy.">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="giteye-chip giteye-mono min-w-0">
                      <GitBranch aria-hidden="true" className="size-3 shrink-0" />
                      <span className="truncate" title={repoInfo?.currentBranch}>{repoInfo?.currentBranch || (repoInfo ? "Detached HEAD" : "Unavailable")}</span>
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => setActiveView("branches")}>View branches</Button>
                  </div>
                </SettingsRow>
                <SettingsRow label="Git remotes" detail={remoteSummary}>
                  <Button variant="secondary" size="sm" onClick={() => activateTab("remotes")}>Manage remotes</Button>
                </SettingsRow>
              </SettingsSection>

              <SettingsSection title="Workflow preferences" detail="Saved on this device for this repository only.">
                <PreferenceRow
                  label="Linear History Requirement"
                  detail="Preference for rebasing before merges. Does not enforce a merge rule in Git."
                  checked={prefs.linearHistory}
                  onChange={(checked) => persistPrefs("linearHistory", checked)}
                />
                <PreferenceRow
                  label="Delete Head Branches"
                  detail="Preference for deleting merged feature branches. Does not delete branches automatically."
                  checked={prefs.deleteHeadBranches}
                  onChange={(checked) => persistPrefs("deleteHeadBranches", checked)}
                />
              </SettingsSection>

              <SettingsSection title="Workspace" detail="These actions affect GitEye only. Files on disk are not changed.">
                <SettingsRow label="Open session" detail="Close this workspace and keep it in Recent Repositories.">
                  <Button variant="secondary" size="sm" disabled={removeRecent.isPending} onClick={() => void closeWorkspace()}>
                    <Archive aria-hidden="true" className="size-3.5" />
                    Close workspace
                  </Button>
                </SettingsRow>
                <SettingsRow label="Recent Repositories" detail="Remove the recent entry and close this workspace. Favorites are kept.">
                  <Button variant="danger" size="sm" disabled={removeRecent.isPending} onClick={() => void closeWorkspace(true)}>
                    <Trash2 aria-hidden="true" className="size-3.5" />
                    Remove from GitEye
                  </Button>
                </SettingsRow>
              </SettingsSection>
            </>
          )}

          {tab === "remotes" && <RemotesView embedded />}

          {tab === "hooks" && (
            <SettingsSection title="Git Hooks" detail="GitEye does not edit this repository’s hook scripts.">
              <SettingsRow label="Git LFS hooks" detail={`Repository-local LFS filter: ${lfsStatus}`}>
                <Button variant="secondary" size="sm" onClick={() => setActiveView("lfs")}>Open Git LFS</Button>
              </SettingsRow>
            </SettingsSection>
          )}

          {tab === "security" && (
            <SettingsSection title="Git authentication" detail="Credential helpers can be set per repository or shared across repositories.">
              <SettingsRow label="Repository credential helpers" detail="Read from this repository’s local Git config (git config --local).">
                <span className={detailClass}>{credentials.data ? helperCount(credentials.data.localHelpers.length) : credentialStatus}</span>
              </SettingsRow>
              <SettingsRow label="Global credential helpers and SSH keys" detail="Global helpers come from your user’s Git config. View SSH keys and agent status in global Settings.">
                <Button variant="secondary" size="sm" onClick={openGlobalSecuritySettings}>Open Security settings</Button>
              </SettingsRow>
            </SettingsSection>
          )}

          {tab === "integrations" && (
            <SettingsSection title="Provider connection" detail="Uses this repository’s remote and your GitHub CLI account.">
              <div className="px-[var(--space-3)] py-[var(--space-form-row)]">
                <CollaborationConnect embedded />
              </div>
            </SettingsSection>
          )}
        </div>
      </div>
    </div>
  );
}
