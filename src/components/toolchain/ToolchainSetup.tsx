import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, FolderOpen, GitBranch, HardDrive, RefreshCw, ShieldCheck } from "lucide-react";
import { gitApi } from "../../lib/tauri-api";
import { formatAppError } from "../../lib/app-error";
import type { ToolchainStatus } from "../../types/app";
import { AppChrome } from "../layout/AppChrome";

export const TOOLCHAIN_QUERY_KEY = ["toolchain-status"] as const;
const LFS_DISMISS_KEY = "giteye:lfs-onboarding-dismissed";

export function ToolchainGate({ children }: { children: React.ReactNode }) {
  const [lfsDismissed, setLfsDismissed] = useState(
    () => window.localStorage.getItem(LFS_DISMISS_KEY) === "true",
  );
  const statusQuery = useQuery({
    queryKey: TOOLCHAIN_QUERY_KEY,
    queryFn: gitApi.getToolchainStatus,
    retry: false,
    staleTime: 30_000,
  });

  if (statusQuery.isLoading) {
    return <ToolchainLoading />;
  }
  if (statusQuery.error) {
    return (
      <ToolchainShell>
        <div data-testid="toolchain-detection-error" className="mx-auto max-w-lg rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-[var(--space-page)]">
          <p className="text-[11px] font-medium text-[var(--color-accent)]">Toolchain · Detection</p>
          <h1 className="mt-2 text-xl font-semibold text-[var(--color-text-primary)]">We couldn't check your Git tools</h1>
          <p role="alert" className="mt-2 break-words text-sm text-[var(--color-text-muted)]">{formatAppError(statusQuery.error)}</p>
          <button type="button" disabled={statusQuery.isFetching} onClick={() => void statusQuery.refetch()} className="giteye-btn giteye-btn-primary mt-5"><RefreshCw className={`h-3.5 w-3.5 ${statusQuery.isFetching ? "animate-spin" : ""}`} />{statusQuery.isFetching ? "Checking tools…" : "Retry detection"}</button>
        </div>
      </ToolchainShell>
    );
  }

  const status = statusQuery.data;
  const needsGit = !status?.git.installed;
  const needsLfs = Boolean(status?.git.installed && (!status.lfs.installed || !status.lfsEnabled));
  if (status && (needsGit || (needsLfs && !lfsDismissed))) {
    return (
      <ToolchainShell>
        <ToolchainSetup
          status={status}
          onboarding
          onDeferLfs={needsGit ? undefined : () => {
            window.localStorage.setItem(LFS_DISMISS_KEY, "true");
            setLfsDismissed(true);
          }}
        />
      </ToolchainShell>
    );
  }
  return children;
}

export function ToolchainSettings() {
  const statusQuery = useQuery({
    queryKey: TOOLCHAIN_QUERY_KEY,
    queryFn: gitApi.getToolchainStatus,
    retry: false,
  });
  if (statusQuery.isLoading) return <div role="status" className="flex items-center gap-2 p-[var(--space-page)] text-xs text-[var(--color-text-muted)]"><RefreshCw className="h-3.5 w-3.5 animate-spin" />Checking Git tools…</div>;
  if (!statusQuery.data) return (
    <div data-testid="toolchain-settings-error" className="space-y-3 p-[var(--space-page)]">
      <p role="alert" className="text-xs text-[var(--color-danger)]">{statusQuery.error ? formatAppError(statusQuery.error) : "Tool detection returned no status."}</p>
      <button type="button" disabled={statusQuery.isFetching} onClick={() => void statusQuery.refetch()} className="giteye-btn">Retry detection</button>
    </div>
  );
  return <div><div className="flex items-center justify-between gap-3 border-b border-[var(--color-border-muted)] px-[var(--space-page)] py-[var(--space-form-row)]"><span className="text-xs text-[var(--color-text-muted)]">Tools available to GitEye</span><button type="button" disabled={statusQuery.isFetching} onClick={() => void statusQuery.refetch()} className="giteye-btn"><RefreshCw className={`h-3.5 w-3.5 ${statusQuery.isFetching ? "animate-spin" : ""}`} />Check again</button></div>{statusQuery.error ? <p role="alert" className="px-[var(--space-page)] pt-3 text-xs text-[var(--color-danger)]">{formatAppError(statusQuery.error)}</p> : null}<ToolchainSetup status={statusQuery.data} /></div>;
}

function ToolchainSetup({ status, onboarding = false, onDeferLfs }: { status: ToolchainStatus; onboarding?: boolean; onDeferLfs?: () => void }) {
  const queryClient = useQueryClient();
  const [version, setVersion] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const updateStatus = (nextStatus: ToolchainStatus, nextMessage?: string) => {
    queryClient.setQueryData(TOOLCHAIN_QUERY_KEY, nextStatus);
    setMessage(nextMessage ?? null);
  };
  const cancelInstall = useMutation({
    mutationFn: gitApi.cancelToolchainInstall,
  });
  const installGit = useMutation({
    mutationFn: () => gitApi.installGitToolchain(version.trim() || null),
    onMutate: () => {
      cancelInstall.reset();
      setMessage(null);
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["app-settings"] });
      updateStatus(result.status, result.message);
    },
  });
  const installLfs = useMutation({
    mutationFn: gitApi.installAndEnableLfs,
    onMutate: () => {
      cancelInstall.reset();
      setMessage(null);
    },
    onSuccess: (result) => {
      window.localStorage.removeItem(LFS_DISMISS_KEY);
      updateStatus(result.status, result.message);
    },
  });
  const selectGit = useMutation({
    mutationFn: gitApi.selectGitExecutable,
    onSuccess: (nextStatus) => {
      void queryClient.invalidateQueries({ queryKey: ["app-settings"] });
      updateStatus(nextStatus, "Git executable selection updated.");
    },
  });
  const pending = installGit.isPending || installLfs.isPending || selectGit.isPending;
  const error = installGit.error ?? installLfs.error ?? selectGit.error ?? cancelInstall.error;

  const chooseGit = async () => {
    const selected = await open({
      title: "Choose a Git executable",
      directory: false,
      multiple: false,
    });
    if (typeof selected === "string") selectGit.mutate(selected);
  };

  return (
    <div data-testid={onboarding ? "toolchain-onboarding" : "toolchain-settings"} aria-busy={pending} className={onboarding ? "giteye-setup mx-auto w-full max-w-3xl" : "giteye-setup p-[var(--space-page)]"}>
      {onboarding ? (
        <div className="mb-8">
          <div className="mb-4 flex items-center gap-2 text-xs font-medium text-[var(--color-accent)]"><GitBranch className="h-4 w-4" />GitEye · Getting started</div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">A little setup. Then you're in.</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--color-text-muted)]">Connect Git to work with your repositories. Git LFS is optional for repositories that store large files.</p>
          <p className="mt-3 flex items-center gap-2 text-xs text-[var(--color-text-muted)]"><ShieldCheck className="h-3.5 w-3.5 shrink-0" />Managed tools stay in your user profile. No administrator access.</p>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <ToolCard
          icon={<GitBranch className="h-5 w-5" />}
          title="Git"
          ready={status.git.installed}
          detail={status.git.version ?? "Required for repository operations"}
        >
          <div className="space-y-3">
            <label className="block space-y-1"><span className="text-[11px] font-medium text-[var(--color-text-secondary)]">Git version <span className="text-[var(--color-text-muted)]">(optional)</span></span><input data-testid="toolchain-git-version" value={version} onChange={(event) => setVersion(event.target.value)} disabled={pending || !status.canInstallGit} placeholder="Latest available" className="giteye-input w-full text-xs" /></label>
            <p className="break-words text-[11px] leading-relaxed text-[var(--color-text-muted)]">{status.canInstallGit ? <>Install with {status.installProvider ?? "the portable installer"} in <span className="font-mono">{status.userToolsDirectory}</span>.</> : "Automatic Git installation is unavailable on this platform. Choose an existing Git executable."}</p>
            {status.git.executablePath ? <p className="break-all text-[11px] text-[var(--color-text-muted)]"><span className="font-medium">Executable · </span><span className="font-mono">{status.git.executablePath}</span></p> : null}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={pending || !status.canInstallGit} onClick={() => installGit.mutate()} className="giteye-btn giteye-btn-primary"><Download className="h-3.5 w-3.5" />{status.git.installed ? "Install another version" : "Install Git"}</button>
              <button type="button" disabled={pending} onClick={chooseGit} className="giteye-btn"><FolderOpen className="h-3.5 w-3.5" />Choose portable Git</button>
              {status.git.executablePath ? <button type="button" disabled={pending} onClick={() => selectGit.mutate(null)} className="giteye-btn">Use system Git</button> : null}
            </div>
          </div>
        </ToolCard>

        <ToolCard
          icon={<HardDrive className="h-5 w-5" />}
          title="Git LFS"
          ready={status.lfs.installed && status.lfsEnabled}
          detail={status.lfs.version ?? "Optional large-file support"}
        >
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[var(--color-text-muted)]">{status.lfs.installed && status.lfsEnabled ? "Large-file support is ready for your repositories." : <>Use the official Git LFS archive for {platformLabel(status.platform)} in your user tools directory, then enable it with <span className="font-mono">git lfs install</span>.</>}</p>
            {!status.git.installed ? <p className="text-[11px] text-[var(--color-text-muted)]">Connect Git first to enable LFS.</p> : null}
            <button type="button" disabled={pending || !status.git.installed} onClick={() => installLfs.mutate()} className="giteye-btn giteye-btn-primary"><ShieldCheck className="h-3.5 w-3.5" />{status.lfs.installed ? "Enable Git LFS" : "Install and enable LFS"}</button>
          </div>
        </ToolCard>
      </div>

      {(message || error) ? <div role={error ? "alert" : "status"} data-testid="toolchain-result" className={`mt-4 rounded-lg border px-4 py-3 text-xs ${error ? "border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 text-[var(--color-danger)]" : "border-[var(--color-border)] bg-[var(--color-bg-secondary)] text-[var(--color-text-primary)]"}`}>{error ? formatAppError(error) : message}</div> : null}
      {pending ? <div data-testid="toolchain-progress" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] px-4 py-3"><div role="status" className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]"><RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" /><span>{selectGit.isPending ? "Checking the selected Git executable…" : cancelInstall.isPending || cancelInstall.isSuccess ? "Cancellation requested. Waiting for the installer to stop…" : `Installing ${installGit.isPending ? "Git" : "Git LFS"} in your user profile. This may take several minutes.`}</span></div>{installGit.isPending || installLfs.isPending ? <button type="button" disabled={cancelInstall.isPending || cancelInstall.isSuccess} onClick={() => cancelInstall.mutate()} className="giteye-btn">Cancel installation</button> : null}</div> : null}
      {onDeferLfs ? <div className="mt-6 text-center"><button type="button" disabled={pending} onClick={onDeferLfs} className="text-xs text-[var(--color-text-muted)] underline-offset-4 hover:text-[var(--color-text-primary)] hover:underline">Continue without Git LFS</button></div> : null}
    </div>
  );
}

function ToolCard({ icon, title, ready, detail, children }: { icon: React.ReactNode; title: string; ready: boolean; detail: string; children: React.ReactNode }) {
  return (
    <section data-testid={title === "Git" ? "toolchain-git" : "toolchain-lfs"} className="overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-secondary)]">
      <header className="flex items-center gap-3 border-b border-[var(--color-border-muted)] px-4 py-3">
        <div className="text-[var(--color-accent)]">{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">{title}</h2>
            <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${ready ? "text-[var(--color-success)]" : "text-[var(--color-text-muted)]"}`}>{ready ? <Check className="h-3 w-3" /> : null}{ready ? "Ready" : title === "Git LFS" ? "Not enabled" : "Required"}</span>
          </div>
          <p className="truncate text-[11px] text-[var(--color-text-muted)]" title={detail}>{detail}</p>
        </div>
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

function ToolchainShell({ children }: { children: React.ReactNode }) {
  return (
    <AppChrome title="GitEye · Setup">
      <main className="giteye-setup-main flex h-full flex-col overflow-y-auto bg-[var(--color-bg-primary)] px-[var(--space-page)] py-10 text-[var(--color-text-primary)]"><div className="my-auto w-full shrink-0">{children}</div></main>
    </AppChrome>
  );
}

function ToolchainLoading() {
  return <ToolchainShell><div role="status" data-testid="toolchain-detecting" className="flex items-center justify-center gap-3 text-sm text-[var(--color-text-muted)]"><RefreshCw className="h-4 w-4 animate-spin text-[var(--color-accent)]" />Checking Git and Git LFS…</div></ToolchainShell>;
}

function platformLabel(platform: string) {
  if (platform === "windows") return "Windows";
  if (platform === "macos") return "macOS";
  if (platform === "linux") return "Linux";
  return platform;
}
