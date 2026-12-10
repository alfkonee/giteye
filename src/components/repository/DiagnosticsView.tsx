import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  GitCommitHorizontal,
  Play,
  RotateCcw,
  SearchCheck,
  ShieldCheck,
  ShieldQuestion,
  SkipForward,
  Wrench,
  XCircle,
} from "lucide-react";
import { gitMutations, gitQueries } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { useAppStore } from "../../stores/app-store";
import type {
  BisectState,
  GitFsckSummary,
  GitMaintenanceMode,
  GitMaintenanceSummary,
  GitSignatureSummary,
} from "../../types/git";
import { appDialog } from "../common/AppDialogProvider";
import { Button, Select } from "../ui";
import "./RepositoryInvestigation.css";

function splitInput(value: string) {
  return value
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function optionalInput(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function DiagnosticsView() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  if (!activeRepoPath) {
    return <section className="flex h-full items-center justify-center text-[var(--color-text-muted)]">Open a repository to run diagnostics.</section>;
  }
  return <RepositoryDiagnostics key={activeRepoPath} activeRepoPath={activeRepoPath} />;
}

function RepositoryDiagnostics({ activeRepoPath }: { activeRepoPath: string | null }) {
  const [section, setSection] = useState<"bisect" | "health">("bisect");
  const queryClient = useQueryClient();
  const bisectQuery = useQuery(gitQueries.bisectState(activeRepoPath));
  const [badRevision, setBadRevision] = useState("HEAD");
  const [goodRevisions, setGoodRevisions] = useState("");
  const [pathspecs, setPathspecs] = useState("");
  const [markRevision, setMarkRevision] = useState("");
  const [resetRevision, setResetRevision] = useState("");
  const [fsckFull, setFsckFull] = useState(true);
  const [fsckStrict, setFsckStrict] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState<GitMaintenanceMode>("maintenance");
  const [signatureTarget, setSignatureTarget] = useState("HEAD");

  const bisectStart = useMutation(gitMutations.bisectStart(queryClient, activeRepoPath));
  const bisectGood = useMutation(gitMutations.bisectGood(queryClient, activeRepoPath));
  const bisectBad = useMutation(gitMutations.bisectBad(queryClient, activeRepoPath));
  const bisectSkip = useMutation(gitMutations.bisectSkip(queryClient, activeRepoPath));
  const bisectReset = useMutation(gitMutations.bisectReset(queryClient, activeRepoPath));
  const fsckMutation = useMutation(gitMutations.runGitFsck(queryClient, activeRepoPath));
  const maintenanceMutation = useMutation(gitMutations.runGitMaintenance(queryClient, activeRepoPath));
  const signatureMutation = useMutation(gitMutations.verifyGitSignature(queryClient, activeRepoPath));

  const bisectState = bisectQuery.data;
  const isBisectPending =
    bisectStart.isPending ||
    bisectGood.isPending ||
    bisectBad.isPending ||
    bisectSkip.isPending ||
    bisectReset.isPending;
  const bisectFailure =
    bisectQuery.error ??
    bisectStart.error ??
    bisectGood.error ??
    bisectBad.error ??
    bisectSkip.error ??
    bisectReset.error;
  const bisectError = bisectFailure ? formatAppError(bisectFailure) : null;
  const latestBisectState =
    bisectReset.data?.state ?? bisectSkip.data?.state ?? bisectBad.data?.state ?? bisectGood.data?.state ?? bisectStart.data?.state ?? bisectState;

  const diagnosticsFailure = fsckMutation.error ?? maintenanceMutation.error ?? signatureMutation.error;
  const diagnosticsError = diagnosticsFailure ? formatAppError(diagnosticsFailure) : null;

  const startBisect = async () => {
    if (!activeRepoPath || isBisectPending) return;
    const bad = badRevision.trim();
    const good = splitInput(goodRevisions);
    const paths = splitInput(pathspecs);
    if (!bad || good.length === 0) return;
    const warning = [
      `Repository: ${activeRepoPath}`,
      `Start git bisect with bad revision "${bad}" and ${good.length} good revision${good.length === 1 ? "" : "s"}?`,
      paths.length > 0 ? `Path limit: ${paths.join(", ")}` : "No path limit.",
      "Bisect checks out commits and moves HEAD until you reset the bisect. Your working tree must be clean.",
      "Recovery: use Reset bisect below (git bisect reset) to return to the original branch/commit.",
    ].join("\n\n");
    if (!(await appDialog.confirm(warning, "Start git bisect?", "warning"))) return;
    if (useAppStore.getState().activeRepoPath !== activeRepoPath) return;
    bisectStart.mutate({ badRevision: bad, goodRevisions: good, paths });
  };

  const markCurrent = (kind: "good" | "bad" | "skip") => {
    if (!activeRepoPath || isBisectPending) return;
    const revision = optionalInput(markRevision);
    const request = { revision };
    if (kind === "good") bisectGood.mutate(request);
    if (kind === "bad") bisectBad.mutate(request);
    if (kind === "skip") bisectSkip.mutate(request);
  };

  const resetBisect = async () => {
    if (!activeRepoPath || isBisectPending) return;
    const revision = resetRevision.trim() || null;
    const target = revision || "the original branch";
    if (!(await appDialog.confirm(
      `Repository: ${activeRepoPath}\n\nReset git bisect and return to ${target}?`,
      "Reset git bisect?",
    ))) return;
    if (useAppStore.getState().activeRepoPath !== activeRepoPath) return;
    bisectReset.mutate({ revision });
  };

  const runFsck = () => {
    if (!activeRepoPath || fsckMutation.isPending) return;
    fsckMutation.mutate({ full: fsckFull, strict: fsckStrict });
  };

  const runMaintenance = async () => {
    if (!activeRepoPath || maintenanceMutation.isPending) return;
    const label = maintenanceMode === "gc" ? "git gc" : "git maintenance run";
    if (
      !(await appDialog.confirm(
        `Repository: ${activeRepoPath}\n\nRun ${label}?\n\nThis can take a while and rewrites Git's internal object storage/pack files. Do not close the app while it is running.\n\nRecovery: rely on current refs/reflog promptly; unreachable objects may expire after cleanup.`,
        `Run ${label}?`,
        "danger",
      ))
    ) {
      return;
    }
    if (useAppStore.getState().activeRepoPath !== activeRepoPath) return;
    maintenanceMutation.mutate({ mode: maintenanceMode });
  };

  const verifySignature = () => {
    const target = signatureTarget.trim();
    if (!activeRepoPath || !target || signatureMutation.isPending) return;
    signatureMutation.mutate({ target });
  };

  return (
    <section className="repository-investigation flex h-full min-h-0 flex-col bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]">
      <Header
        icon={<SearchCheck className="h-5 w-5" />}
        title="Diagnostics & Bisect"
        detail="Inspect repository health, run maintenance deliberately, verify signatures, and guide git bisect sessions."
      />
      <nav className="investigation-tabs" aria-label="Diagnostics tools">
        <button type="button" aria-controls="diagnostics-bisect" aria-pressed={section === "bisect"} onClick={() => setSection("bisect")}>Guided bisect</button>
        <button type="button" aria-controls="diagnostics-health" aria-pressed={section === "health"} onClick={() => setSection("health")}>Repository health</button>
      </nav>
      <main className="investigation-content min-h-0 flex-1 overflow-y-auto">
        <p className="investigation-scope">Repository: <span>{activeRepoPath ?? "No repository open"}</span></p>
        <div id="diagnostics-bisect" hidden={section !== "bisect"}>
          <BisectPanel
            state={latestBisectState}
            isLoading={bisectQuery.isLoading}
            isPending={isBisectPending}
            error={bisectError}
            badRevision={badRevision}
            goodRevisions={goodRevisions}
            pathspecs={pathspecs}
            markRevision={markRevision}
            resetRevision={resetRevision}
            onBadRevisionChange={setBadRevision}
            onGoodRevisionsChange={setGoodRevisions}
            onPathspecsChange={setPathspecs}
            onMarkRevisionChange={setMarkRevision}
            onResetRevisionChange={setResetRevision}
            onStart={startBisect}
            onGood={() => markCurrent("good")}
            onBad={() => markCurrent("bad")}
            onSkip={() => markCurrent("skip")}
            onReset={resetBisect}
          />
        </div>
        <div id="diagnostics-health" hidden={section !== "health"}>
          <div className="investigation-health-results">
            <DiagnosticsPanel
              fsckFull={fsckFull}
              fsckStrict={fsckStrict}
              maintenanceMode={maintenanceMode}
              signatureTarget={signatureTarget}
              isFsckPending={fsckMutation.isPending}
              isMaintenancePending={maintenanceMutation.isPending}
              isSignaturePending={signatureMutation.isPending}
              onFsckFullChange={setFsckFull}
              onFsckStrictChange={setFsckStrict}
              onMaintenanceModeChange={setMaintenanceMode}
              onSignatureTargetChange={setSignatureTarget}
              onRunFsck={runFsck}
              onRunMaintenance={runMaintenance}
              onVerifySignature={verifySignature}
            />
            {diagnosticsError ? <ErrorBanner message={diagnosticsError} /> : null}
            <ResultPanel
              title="fsck result"
              result={fsckMutation.data}
              isPending={fsckMutation.isPending}
              pendingText="Checking repository objects…"
            />
            <ResultPanel
              title="maintenance result"
              result={maintenanceMutation.data}
              isPending={maintenanceMutation.isPending}
              pendingText="Running repository maintenance…"
            />
            <ResultPanel
              title="signature result"
              result={signatureMutation.data}
              isPending={signatureMutation.isPending}
              pendingText="Verifying signature…"
            />
          </div>
        </div>
      </main>
    </section>
  );
}

function Header({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return (
    <header className="investigation-header">
      <div className="flex min-w-0 items-center gap-3">
        <div className="investigation-icon">
          {icon}
        </div>
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold text-[var(--color-text-primary)]">{title}</h1>
          <p className="text-[12px] text-[var(--color-text-secondary)]">{detail}</p>
        </div>
      </div>
    </header>
  );
}

function BisectPanel({
  state,
  isLoading,
  isPending,
  error,
  badRevision,
  goodRevisions,
  pathspecs,
  markRevision,
  resetRevision,
  onBadRevisionChange,
  onGoodRevisionsChange,
  onPathspecsChange,
  onMarkRevisionChange,
  onResetRevisionChange,
  onStart,
  onGood,
  onBad,
  onSkip,
  onReset,
}: {
  state?: BisectState;
  isLoading: boolean;
  isPending: boolean;
  error: string | null;
  badRevision: string;
  goodRevisions: string;
  pathspecs: string;
  markRevision: string;
  resetRevision: string;
  onBadRevisionChange: (value: string) => void;
  onGoodRevisionsChange: (value: string) => void;
  onPathspecsChange: (value: string) => void;
  onMarkRevisionChange: (value: string) => void;
  onResetRevisionChange: (value: string) => void;
  onStart: () => void;
  onGood: () => void;
  onBad: () => void;
  onSkip: () => void;
  onReset: () => void;
}) {
  const isActive = Boolean(state?.inProgress);

  return (
    <Card
      title="Guided bisect"
      icon={<GitCommitHorizontal className="h-4 w-4" />}
      detail="Use native git bisect to narrow a regression without leaving the app."
      aside={<StatusPill tone={isActive ? "warning" : "neutral"}>{isActive ? "Bisect active" : "No bisect"}</StatusPill>}
    >
      {error ? <ErrorBanner message={error} /> : null}
      <div className="investigation-state grid gap-3 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] text-[13px]">
        {isLoading ? (
          <p className="text-[var(--color-text-muted)]">Loading bisect state…</p>
        ) : (
          <BisectStateSummary state={state} />
        )}
      </div>

      <div className="investigation-group">
        <div>
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Start a bisect</h3>
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            Starting checks out commits. Keep local work saved or stashed before continuing.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Known bad revision">
            <TextInput value={badRevision} onChange={onBadRevisionChange} placeholder="HEAD" disabled={isPending || isActive} />
          </Field>
          <Field label="Known good revisions · comma or newline separated">
            <TextArea value={goodRevisions} onChange={onGoodRevisionsChange} placeholder="v1.2.0, main~20" disabled={isPending || isActive} rows={2} />
          </Field>
        </div>
        <Field label="Optional pathspecs · comma or newline separated">
          <TextInput value={pathspecs} onChange={onPathspecsChange} placeholder="src/, tests/" disabled={isPending || isActive} />
        </Field>
        <div>
          <Button variant="primary" size="sm" disabled={isPending || isActive || !badRevision.trim() || splitInput(goodRevisions).length === 0} onClick={onStart}>
            <Play className="h-3.5 w-3.5" /> Start bisect
          </Button>
        </div>
      </div>

      <div className="investigation-group">
        <div>
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Mark current revision</h3>
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            Leave the revision blank to mark the currently checked-out commit.
          </p>
        </div>
        <Field label="Revision override">
          <TextInput value={markRevision} onChange={onMarkRevisionChange} placeholder="Blank means current checkout" disabled={isPending || !isActive} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="success" size="sm" disabled={isPending || !isActive} onClick={onGood}>
            <CheckCircle2 className="h-3.5 w-3.5" /> Good
          </Button>
          <Button variant="danger" size="sm" disabled={isPending || !isActive} onClick={onBad}>
            <XCircle className="h-3.5 w-3.5" /> Bad
          </Button>
          <Button variant="secondary" size="sm" disabled={isPending || !isActive} onClick={onSkip}>
            <SkipForward className="h-3.5 w-3.5" /> Skip
          </Button>
        </div>
      </div>

      <div className="investigation-group border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)]">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-warning)]" />
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">Reset bisect</h3>
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">
              Ends the bisect and checks out the original branch, or a revision you provide.
            </p>
          </div>
        </div>
        <Field label="Optional reset target">
          <TextInput value={resetRevision} onChange={onResetRevisionChange} placeholder="Blank returns to original branch" disabled={isPending || !isActive} />
        </Field>
        <div>
          <Button variant="danger" size="sm" disabled={isPending || !isActive} onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset bisect
          </Button>
        </div>
      </div>
    </Card>
  );
}

function BisectStateSummary({ state }: { state?: BisectState }) {
  if (!state) {
    return <p className="text-[var(--color-text-muted)]">Bisect state unavailable.</p>;
  }

  if (!state.inProgress) {
    return <p className="text-[var(--color-text-muted)]">No bisect session is active for this repository.</p>;
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 md:grid-cols-2">
        <KeyValue label="Current" value={state.currentCommit ? `${state.currentCommit.name} · ${state.currentCommit.summary}` : "Unknown"} />
        <KeyValue label={`Known ${state.terms.bad}`} value={state.knownBad.length > 0 ? state.knownBad.map((revision) => revision.name).join(", ") : "Not recorded"} />
        <KeyValue label={`Known ${state.terms.good}`} value={state.knownGood.length > 0 ? state.knownGood.map((revision) => revision.name).join(", ") : "Not recorded"} />
        <KeyValue label="Pathspecs" value={state.paths.length > 0 ? state.paths.join(", ") : "Whole repository"} />
      </div>
      {state.startRevision ? <p className="text-sm text-[var(--color-text-secondary)]">Started from {state.startRevision}</p> : null}
      {state.skipped.length > 0 ? (
        <p className="text-xs text-[var(--color-text-muted)]">Skipped: {state.skipped.map((revision) => revision.name).join(", ")}</p>
      ) : null}
      {state.log.length > 0 ? (
        <details className="rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] p-3">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">Bisect log</summary>
          <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap font-mono text-xs text-[var(--color-text-secondary)]">
            {state.log.map((entry) => entry.raw).join("\n")}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

function DiagnosticsPanel({
  fsckFull,
  fsckStrict,
  maintenanceMode,
  signatureTarget,
  isFsckPending,
  isMaintenancePending,
  isSignaturePending,
  onFsckFullChange,
  onFsckStrictChange,
  onMaintenanceModeChange,
  onSignatureTargetChange,
  onRunFsck,
  onRunMaintenance,
  onVerifySignature,
}: {
  fsckFull: boolean;
  fsckStrict: boolean;
  maintenanceMode: GitMaintenanceMode;
  signatureTarget: string;
  isFsckPending: boolean;
  isMaintenancePending: boolean;
  isSignaturePending: boolean;
  onFsckFullChange: (value: boolean) => void;
  onFsckStrictChange: (value: boolean) => void;
  onMaintenanceModeChange: (value: GitMaintenanceMode) => void;
  onSignatureTargetChange: (value: string) => void;
  onRunFsck: () => void;
  onRunMaintenance: () => void;
  onVerifySignature: () => void;
}) {
  return (
    <Card
      title="Repository diagnostics"
      icon={<Wrench className="h-4 w-4" />}
      detail="Run read-only checks, explicit maintenance, and signature verification."
    >
      <div className="investigation-health-grid">
        <section className="investigation-health-check">
          <div className="mb-3 flex items-start gap-2">
            <SearchCheck className="mt-0.5 h-4 w-4 text-[var(--color-accent)]" />
            <div>
              <h3 className="text-sm font-semibold">Object database check</h3>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">Runs git fsck and reports unreachable or corrupt objects.</p>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-3 text-sm text-[var(--color-text-secondary)]">
            <Checkbox checked={fsckFull} onChange={onFsckFullChange} label="Full object check" />
            <Checkbox checked={fsckStrict} onChange={onFsckStrictChange} label="Strict mode" />
          </div>
          <Button variant="primary" size="sm" disabled={isFsckPending} onClick={onRunFsck}>
            <SearchCheck className="h-3.5 w-3.5" /> Run fsck
          </Button>
        </section>

        <section className="investigation-health-check border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)]">
          <div className="mb-3 flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 text-[var(--color-warning)]" />
            <div>
              <h3 className="text-sm font-semibold">Maintenance / GC</h3>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                Long-running action. It rewrites Git object packs; confirmation is required before execution.
              </p>
            </div>
          </div>
          <div className="mb-3 grid gap-2">
            <label className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]" htmlFor="maintenance-mode">Mode</label>
            <Select
              id="maintenance-mode"
              value={maintenanceMode}
              onValueChange={(mode) => onMaintenanceModeChange(mode as GitMaintenanceMode)}
              options={[{ value: "maintenance", label: "git maintenance run" }, { value: "gc", label: "git gc" }]}
              disabled={isMaintenancePending}
              className="w-full"
            />
          </div>
          <Button variant="danger" size="sm" disabled={isMaintenancePending} onClick={onRunMaintenance}>
            <Wrench className="h-3.5 w-3.5" /> Run selected maintenance
          </Button>
        </section>

        <section className="investigation-health-check">
          <div className="mb-3 flex items-start gap-2">
            <ShieldQuestion className="mt-0.5 h-4 w-4 text-[var(--color-accent)]" />
            <div>
              <h3 className="text-sm font-semibold">Signature verification</h3>
              <p className="mt-1 text-xs text-[var(--color-text-muted)]">Verify a signed commit or tag using native Git signature checks.</p>
            </div>
          </div>
          <div className="mb-3">
            <Field label="Commit or tag">
              <TextInput value={signatureTarget} onChange={onSignatureTargetChange} placeholder="HEAD, tag name, or commit hash" disabled={isSignaturePending} />
            </Field>
          </div>
          <Button variant="primary" size="sm" disabled={isSignaturePending || !signatureTarget.trim()} onClick={onVerifySignature}>
            <ShieldCheck className="h-3.5 w-3.5" /> Verify signature
          </Button>
        </section>
      </div>
    </Card>
  );
}

type DiagnosticResult = GitFsckSummary | GitMaintenanceSummary | GitSignatureSummary;

function ResultPanel({
  title,
  result,
  isPending,
  pendingText,
}: {
  title: string;
  result?: DiagnosticResult;
  isPending: boolean;
  pendingText: string;
}) {
  const commandText = useMemo(() => (result ? result.command.join(" ") : ""), [result]);

  if (!isPending && !result) return null;

  const isSignature = Boolean(result && "status" in result);
  const isFsck = Boolean(result && "ok" in result);
  const succeeded = result ? ("ok" in result ? result.ok : "status" in result ? result.status === "valid" : result.exitCode === 0) : false;
  const detail = isPending
    ? pendingText
    : result && "issueCount" in result
      ? `${result.issueCount} issue${result.issueCount === 1 ? "" : "s"} found.`
      : result && "status" in result
        ? `Signature status: ${result.status}.`
        : result && "mode" in result
          ? `${result.mode} completed with exit ${result.exitCode}.`
          : "Command completed.";
  const output = result
    ? "rawOutput" in result
      ? result.rawOutput
      : result.output
    : "";

  return (
    <Card title={title} icon={succeeded ? <CheckCircle2 className="h-4 w-4" /> : <ShieldQuestion className="h-4 w-4" />} detail={detail}>
      {isPending ? (
        <p className="text-sm text-[var(--color-text-muted)]">{pendingText}</p>
      ) : result ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={succeeded ? "success" : "warning"}>{succeeded ? "Success" : "Needs attention"}</StatusPill>
            <StatusPill tone="neutral">exit {result.exitCode}</StatusPill>
          </div>
          {isSignature && "status" in result ? <SignatureSummary result={result} /> : null}
          {isFsck && "issues" in result && result.issues.length > 0 ? <FsckIssues issues={result.issues} /> : null}
          <pre className="overflow-auto rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-3 font-mono text-xs text-[var(--color-text-secondary)]">{commandText}</pre>
          {output ? <OutputBlock label="output" value={output} tone={succeeded ? "default" : "warning"} /> : <p className="text-sm text-[var(--color-text-muted)]">No command output.</p>}
        </div>
      ) : null}
    </Card>
  );
}

function SignatureSummary({ result }: { result: GitSignatureSummary }) {
  return (
    <div className="grid gap-2 text-sm">
      <KeyValue label="Target" value={`${result.target} (${result.objectType})`} />
      <KeyValue label="Signer" value={result.signer ?? "Unavailable"} />
      <KeyValue label="Key" value={result.keyId ?? result.fingerprint ?? "Unavailable"} />
      <KeyValue label="Trust" value={result.trust ?? "Unavailable"} />
    </div>
  );
}

function FsckIssues({ issues }: { issues: GitFsckSummary["issues"] }) {
  return (
    <div className="grid gap-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">Issues</div>
      <div className="max-h-44 overflow-auto rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)]">
        {issues.map((issue, index) => (
          <div key={`${issue.severity}-${issue.objectId ?? index}`} className="border-b border-[var(--color-border-muted)] px-3 py-2 last:border-b-0">
            <div className="flex items-center gap-2 text-xs">
              <StatusPill tone={issue.severity === "error" ? "warning" : "neutral"}>{issue.severity}</StatusPill>
              {issue.objectType ? <span className="font-mono text-[var(--color-text-muted)]">{issue.objectType}</span> : null}
              {issue.objectId ? <span className="truncate font-mono text-[var(--color-text-muted)]">{issue.objectId}</span> : null}
            </div>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{issue.message}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function OutputBlock({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "warning" }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{label}</div>
      <pre className={tone === "warning" ? "max-h-64 overflow-auto rounded-md border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 whitespace-pre-wrap font-mono text-xs text-[var(--color-text-secondary)]" : "max-h-64 overflow-auto rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] p-3 whitespace-pre-wrap font-mono text-xs text-[var(--color-text-secondary)]"}>{value}</pre>
    </div>
  );
}

function Card({ title, detail, icon, aside, children }: { title: string; detail: string; icon: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <article className="investigation-card">
      <div className="investigation-card-heading flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="investigation-icon">
            {icon}
          </div>
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold text-[var(--color-text-primary)]">{title}</h2>
            <p className="mt-1 text-[12px] text-[var(--color-text-muted)]">{detail}</p>
          </div>
        </div>
        {aside}
      </div>
      {children}
    </article>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{label}</span>
      {children}
    </label>
  );
}

function TextInput({ value, onChange, placeholder, disabled }: { value: string; onChange: (value: string) => void; placeholder: string; disabled?: boolean }) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className="investigation-input w-full disabled:cursor-not-allowed disabled:opacity-60"
    />
  );
}

function TextArea({ value, onChange, placeholder, disabled, rows }: { value: string; onChange: (value: string) => void; placeholder: string; disabled?: boolean; rows: number }) {
  return (
    <textarea
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      rows={rows}
      className="investigation-input investigation-textarea w-full resize-y disabled:cursor-not-allowed disabled:opacity-60"
    />
  );
}

function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <label className="inline-flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}


function StatusPill({ children, tone }: { children: ReactNode; tone: "neutral" | "success" | "warning" }) {
  const className =
    tone === "success"
      ? "border-[color:rgba(63,185,80,0.35)] bg-[color:rgba(63,185,80,0.1)] text-[var(--color-success)]"
      : tone === "warning"
        ? "border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] text-[var(--color-warning)]"
        : "border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] text-[var(--color-text-muted)]";
  return <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-secondary)] px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">{label}</div>
      <div className="mt-1 truncate font-mono text-xs text-[var(--color-text-secondary)]" title={value}>{value}</div>
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mb-3 rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] px-3 py-2 text-sm text-[var(--color-danger)]">
      {message}
    </div>
  );
}

