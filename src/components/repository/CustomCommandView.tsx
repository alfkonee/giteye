import { useState } from "react";
import { Terminal, Play, RotateCcw } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { useAppStore } from "../../stores/app-store";
import { gitApi } from "../../lib/tauri-api";
import { LoadingSpinner } from "../common/LoadingSpinner";

import { appDialog } from "../common/AppDialogProvider";
import { Button } from "../ui";
import "./RepositoryInvestigation.css";
const DESTRUCTIVE_COMMANDS = [
  "push --force", "push -f", "push --force-with-lease",
  "reset --hard", "clean -f", "clean -fd",
  "branch -D", "branch --delete --force",
  "gc --prune", "reflog expire", "reflog delete",
];

function isDestructive(command: string): boolean {
  const lower = command.toLowerCase();
  return DESTRUCTIVE_COMMANDS.some((pattern) => lower.includes(pattern));
}

export function CustomCommandView() {
  const activeRepoPath = useAppStore((s) => s.activeRepoPath);
  return <RepositoryCommand key={activeRepoPath} activeRepoPath={activeRepoPath} />;
}

function RepositoryCommand({ activeRepoPath }: { activeRepoPath: string | null }) {
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState<Array<{ command: string; output: string; success: boolean }>>([]);

  const runMutation = useMutation({
    mutationFn: ({ repoPath, command: submittedCommand }: { repoPath: string; command: string }) =>
      gitApi.runCustomGitCommand(repoPath, submittedCommand.split(/\s+/)),
    onSuccess: (result, request) => {
      const output = [
        result.stdout ? `[stdout]\n${result.stdout}` : "",
        result.stderr ? `[stderr]\n${result.stderr}` : "",
      ].filter(Boolean).join("\n");
      setHistory((prev) => [{ command: request.command, output: output || "(no output)", success: result.success }, ...prev].slice(0, 100));
      setCommand("");
    },
    onError: (error, request) => {
      setHistory((prev) => [{ command: request.command, output: `Error: ${error}`, success: false }, ...prev].slice(0, 100));
      setCommand("");
    },
  });
  const handleRun = async () => {
    const trimmed = command.trim().replace(/^git(?:\s+|$)/, "");
    if (!activeRepoPath || !trimmed || runMutation.isPending) return;

    if (isDestructive(trimmed)) {
      if (!(await appDialog.confirm(
        `This is a destructive command that can permanently delete data.\n\nRepository: ${activeRepoPath}\n\n  git ${trimmed}\n\nRun anyway?`,
        "Run destructive Git command?",
        "danger",
      ))) {
        return;
      }
    }

    if (useAppStore.getState().activeRepoPath !== activeRepoPath) return;
    runMutation.mutate({ repoPath: activeRepoPath, command: trimmed });
  };

  if (!activeRepoPath) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--color-bg-primary)]">
        <div className="text-center">
          <Terminal className="mx-auto h-8 w-8 text-[var(--color-text-muted)]" />
          <p className="mt-3 text-sm text-[var(--color-text-secondary)]">Open a repository to run git commands.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="repository-investigation flex h-full min-h-0 flex-col bg-[var(--color-bg-primary)]">
      <header className="investigation-header">
        <h2 className="text-[14px] font-semibold text-[var(--color-text-primary)]">Custom Command</h2>
        <p className="text-[12px] text-[var(--color-text-muted)]">Run repository-scoped Git commands. Recognized destructive commands require confirmation.</p>
        <p className="investigation-scope">Repository: <span>{activeRepoPath}</span></p>
      </header>

      <div className="investigation-command-bar">
        <Terminal className="h-4 w-4 shrink-0 text-[var(--color-accent)]" />
        <label htmlFor="repository-git-command" className="shrink-0 font-mono text-[13px] text-[var(--color-text-muted)]">git</label>
        <input
          id="repository-git-command"
          aria-label="Git command arguments"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleRun()}
          placeholder="log --oneline -5"
          disabled={runMutation.isPending}
          className="investigation-input min-w-0 flex-1 font-mono text-[13px]"
          autoFocus
        />
        <Button
          variant="ghost"
          size="sm"
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          iconOnly
          onClick={() => setCommand("")}
          disabled={!command || runMutation.isPending}
          title="Clear command"
        />
        <Button
          variant="primary"
          size="sm"
          onClick={handleRun}
          disabled={!command.trim().replace(/^git(?:\s+|$)/, "") || runMutation.isPending}
        >
          {runMutation.isPending ? <LoadingSpinner size="sm" /> : <Play className="h-3 w-3" />}
          Run
        </Button>
      </div>

      <div className="investigation-content min-h-0 flex-1 overflow-y-auto font-mono text-[13px]" aria-busy={runMutation.isPending}>
        {history.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[var(--color-text-muted)]">
            <div className="text-center">
              <Terminal className="mx-auto h-6 w-6" />
              <p className="mt-2 text-xs">Enter a git command above and press Enter to run it.</p>
              <p className="mt-1 text-[12px]">Examples: log --oneline -10, status --short, branch -a, diff HEAD~1</p>
            </div>
          </div>
        ) : (
          <div className="investigation-command-history">
            <h3 className="font-sans text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">Command history · newest first</h3>
            {history.map((entry, i) => (
              <article key={i}>
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className={entry.success ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}>
                    {entry.success ? "Success" : "Failed"}
                  </span>
                  <span className="text-[var(--color-text-muted)]">git</span>
                  <span className="break-all text-[var(--color-text-primary)]">{entry.command}</span>
                </div>
                <pre className={entry.success
                  ? "investigation-command-output mt-1 rounded-md border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] text-[var(--color-text-secondary)]"
                  : "investigation-command-output mt-1 rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-bg)] text-[var(--color-danger)]"
                }>
                  {entry.output}
                </pre>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
