import { useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { gitApi } from "../../lib/tauri-api";
import { gitQueries, invalidateGitState } from "../../lib/git-data";
import { formatAppError } from "../../lib/app-error";
import { todoEqual, useConflictStore } from "../../stores/conflict-store";
import type { RebaseTodoItem } from "../../types/git";
import { Button, Select } from "../ui";
import { appDialog, useAppDialog } from "../common/AppDialogProvider";

const shortHash = (commit: string | null | undefined) =>
  commit ? commit.slice(0, 7) : "—";

const REBASE_ACTIONS = [
  "pick",
  "reword",
  "edit",
  "squash",
  "fixup",
  "drop",
];

const REBASE_COMMIT_ACTION =
  /^(pick|p|revert|reword|r|edit|e|squash|s|fixup|f|drop|d)$/;
const REBASE_PICK_ACTION = /^(pick|p)$/;
const AUTOSQUASH_TARGET_ACTION = /^(pick|p|reword|r|edit|e)$/;

function autosquashTodo(items: RebaseTodoItem[]) {
  type Entry = { item: RebaseTodoItem; followups?: RebaseTodoItem[] };
  const targets = new Map<string, Entry>();
  const entries: Entry[] = [];
  let changed = false;

  for (const item of items) {
    if (REBASE_PICK_ACTION.test(item.action)) {
      const match = /^(fixup|squash|amend)! (.+)$/.exec(item.message);
      const target = match && targets.get(match[2].trimStart());
      if (target) {
        const action = match[1] === "squash" ? "squash" : "fixup";
        const raw =
          match[1] === "amend"
            ? item.raw.replace(/^([ \t]*)(?:pick|p)([ \t]+)/, "$1fixup -C$2")
            : item.raw;
        (target.followups ??= []).push({ ...item, action, raw });
        changed = true;
        continue;
      }
    }

    const entry = { item };
    entries.push(entry);
    if (AUTOSQUASH_TARGET_ACTION.test(item.action)) {
      if (!targets.has(item.message)) targets.set(item.message, entry);
    } else {
      // Leave other Git directives in place rather than moving commits across them.
      targets.clear();
    }
  }

  if (!changed) return null;
  const result: RebaseTodoItem[] = [];
  for (const { item, followups } of entries) {
    result.push(item);
    if (followups) result.push(...followups);
  }
  return result;
}

function updateTodoItem(
  items: RebaseTodoItem[],
  index: number,
  patch: Partial<Pick<RebaseTodoItem, "action" | "message">>,
) {
  return items.map((item, itemIndex) =>
    itemIndex === index ? { ...item, ...patch } : item,
  );
}

function moveTodoItem(
  items: RebaseTodoItem[],
  index: number,
  direction: -1 | 1,
) {
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= items.length) {
    return items;
  }

  const next = [...items];
  [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
  return next;
}

function formatTodoDraftSummary(
  saved: RebaseTodoItem[],
  draft: RebaseTodoItem[],
) {
  const maxLength = Math.max(saved.length, draft.length);
  const allChangedLines = Array.from({ length: maxLength }, (_, index) => {
    const previous = saved[index] ?? null;
    const item = draft[index] ?? null;
    if (
      previous &&
      item &&
      previous.action === item.action &&
      previous.commit === item.commit &&
      previous.message === item.message
    ) {
      return null;
    }

    const before = previous
      ? `${index + 1}. ${previous.action} ${shortHash(previous.commit)} ${previous.message}`
      : `${index + 1}. <new>`;
    const after = item
      ? `${index + 1}. ${item.action} ${shortHash(item.commit)} ${item.message}`
      : `${index + 1}. <removed>`;
    return `${before}\n→ ${after}`;
  }).filter(Boolean);
  const changedLines = allChangedLines.slice(0, 8);

  if (changedLines.length === 0) {
    return "No todo changes detected.";
  }

  const overflow =
    allChangedLines.length > 8
      ? `\n…plus ${allChangedLines.length - 8} more row(s).`
      : "";
  return `${changedLines.join("\n\n")}${overflow}`;
}

function TodoRow({
  item,
  index,
  disabled,
  canMoveUp,
  canMoveDown,
  onActionChange,
  onMove,
  onEditExec,
  onRemove,
}: {
  item: RebaseTodoItem;
  index: number;
  disabled?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onActionChange?: (action: string) => void;
  onMove?: (direction: -1 | 1) => void;
  onEditExec?: () => void;
  onRemove?: () => void;
}) {
  const canChangeAction = !item.completed && REBASE_COMMIT_ACTION.test(item.action);
  const isExec = /^(exec|x)$/.test(item.action);
  const canRemove = !item.completed && /^(exec|x|break|b)$/.test(item.action);
  const actions = REBASE_ACTIONS.includes(item.action)
    ? REBASE_ACTIONS
    : [item.action, ...REBASE_ACTIONS];
  return (
    <div
      data-rebase-row={index + 1}
      data-rebase-completed={item.completed ? "true" : "false"}
      className={`border-t border-[var(--color-border-muted)] px-[var(--space-3)] py-[var(--space-2)] text-xs ${!item.completed ? "bg-[var(--color-bg-selected-muted)]" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-[var(--space-1)]">
        <span className="w-4 shrink-0 text-right font-mono text-[var(--color-text-muted)]">
          {index + 1}
        </span>
        {!canChangeAction ? (
          <span className="rounded border border-[var(--color-border-muted)] bg-[var(--color-bg-tertiary)] px-2 py-0.5 text-[var(--color-text-muted)]">
            {item.action}
          </span>
        ) : (
          <Select
            value={item.action}
            disabled={disabled}
            onValueChange={(action) => onActionChange?.(action)}
            options={actions.map((action) => ({
              value: action,
              label: action,
            }))}
            size="sm"
            className="w-[80px] shrink-0"
            ariaLabel={`Action for ${item.message}`}
          />
        )}
        <span className="ml-auto font-mono text-[var(--color-text-muted)]">
          {shortHash(item.commit)}
        </span>
        <span className="flex shrink-0 gap-0.5">
          {!item.completed && isExec && (
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onEditExec}
              aria-label={`Edit exec step ${index + 1}`}
            >
              Edit
            </Button>
          )}
          {canRemove && (
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onRemove}
              aria-label={`Remove ${isExec ? "exec" : "break"} step ${index + 1}`}
            >
              Remove
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || !canMoveUp || item.completed}
            onClick={() => onMove?.(-1)}
            aria-label={`Move ${item.message} up`}
          >
            ↑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={disabled || !canMoveDown || item.completed}
            onClick={() => onMove?.(1)}
            aria-label={`Move ${item.message} down`}
          >
            ↓
          </Button>
        </span>
      </div>
      <p
        className={`mt-1 truncate pl-8 ${item.completed ? "text-[var(--color-text-muted)] line-through" : "text-[var(--color-text-secondary)]"}`}
        title={item.message}
      >
        {item.message}
      </p>
    </div>
  );
}

export function RebaseTodo({
  repoPath,
  disabled,
}: {
  repoPath: string;
  disabled: boolean;
}) {
  const session = useConflictStore((state) => state.sessions[repoPath]);
  const draft = session?.todoDraft;
  const queryClient = useQueryClient();
  const dialogs = useAppDialog();
  const [error, setError] = useState<string | null>(null);
  const autosquashed = useMemo(
    () => (draft ? autosquashTodo(draft) : null),
    [draft],
  );
  const update = useMutation({
    mutationFn: async ({
      items,
      operationId,
      saved,
    }: {
      items: RebaseTodoItem[];
      operationId: string;
      saved: RebaseTodoItem[];
    }) => {
      const snapshot = await gitApi.getOperationSummary(repoPath);
      if (
        snapshot.id !== operationId ||
        !todoEqual(snapshot.rebase.todo, saved) ||
        snapshot.rebase.todo.some((item, index) => item.raw !== saved[index].raw)
      ) {
        throw new Error(
          "The rebase plan changed externally. Revert the draft to the latest plan before applying.",
        );
      }
      await gitApi.updateRebaseTodo(repoPath, items);
    },
    onMutate: () =>
      useConflictStore
        .getState()
        .updateSession(repoPath, (current) => ({ ...current, pending: true })),
    onSuccess: async (_result, { items, operationId }) => {
      const store = useConflictStore.getState();
      store.updateSession(repoPath, (current) =>
        current.operationId === operationId
          ? { ...current, todoSaved: items }
          : current,
      );
      await invalidateGitState(queryClient, repoPath);
      const fresh = queryClient.getQueryData(
        gitQueries.operationSummary(repoPath).queryKey,
      );
      if (fresh?.id === operationId && todoEqual(fresh.rebase.todo, items)) {
        store.sync(repoPath, fresh);
      }
    },
    onError: (cause) => setError(formatAppError(cause)),
    onSettled: () =>
      useConflictStore
        .getState()
        .updateSession(repoPath, (current) => ({ ...current, pending: false })),
  });
  const blocked = useRef(false);
  blocked.current = disabled || Boolean(session?.pending) || update.isPending;
  if (!session || !draft || !session.snapshot.rebase.inProgress) return null;
  const done = session.snapshot.rebase.done;
  const dirty = !todoEqual(draft, session.todoSaved);
  const pending = blocked.current;
  const setDraft = (items: RebaseTodoItem[]) =>
    useConflictStore.getState().updateSession(repoPath, (current) => {
      if (blocked.current || current.pending) return current;
      if (
        current.operationId !== session.operationId ||
        !todoEqual(current.todoDraft, draft) ||
        current.todoDraft.some((item, index) => item.raw !== draft[index].raw) ||
        !todoEqual(current.snapshot.rebase.todo, session.snapshot.rebase.todo) ||
        current.snapshot.rebase.todo.some(
          (item, index) => item.raw !== session.snapshot.rebase.todo[index].raw,
        )
      ) {
        setError("The rebase plan changed. Reopen the step editor and try again.");
        return current;
      }
      return { ...current, todoDraft: items };
    });
  const addDirective = (action: "exec" | "break", message = "") => {
    if (pending) return;
    setDraft([
      ...draft,
      { action, commit: "", message, raw: "", completed: false },
    ]);
  };
  const editExec = async (index?: number) => {
    if (pending) return;
    const item = index === undefined ? undefined : draft[index];
    if (index !== undefined && (!item || item.completed || !/^(exec|x)$/.test(item.action))) return;
    const input = await dialogs.prompt({
      title: item ? "Edit exec step" : "Add exec step",
      message: "Git runs this shell command when you Continue the rebase after applying the plan.",
      initialValue: item?.message,
      inputLabel: "Shell command",
      confirmLabel: item ? "Update draft" : "Add to draft",
      allowEmpty: false,
    });
    if (input === null) return;
    if (!input.trim() || /[\r\n]/.test(input) || input.includes("\0")) {
      setError("Enter one nonempty line for the exec command.");
      return;
    }
    setError(null);
    const message = input.replace(/^[ \t]+/, "");
    if (index === undefined) addDirective("exec", message);
    else setDraft(updateTodoItem(draft, index, { message }));
  };
  const apply = async () => {
    if (pending || !dirty) return;
    if (
      !(await appDialog.confirm(
        `Apply rebase todo changes?\n\n${formatTodoDraftSummary(session.todoSaved, draft)}${draft.some((item) => /^(drop|d|exec|x)$/.test(item.action)) ? "\n\nWarning: drop removes commits; exec runs commands." : ""}`,
        "Apply rebase plan?",
        "danger",
      ))
    )
      return;
    setError(null);
    update.mutate({
      items: draft,
      operationId: session.operationId,
      saved: session.todoSaved,
    });
  };
  return (
    <details data-surface="rebase-plan" className="border-b border-[var(--color-border)]">
      <summary className="cursor-pointer p-[var(--space-3)] text-xs">
        <span className="font-semibold">Rebase plan</span>
        <span className="mt-1 block text-[var(--color-text-muted)]">
          {done.length} done · {draft.length} remaining{dirty ? " · unsaved draft" : ""}
        </span>
      </summary>
      <p className="px-[var(--space-3)] pb-[var(--space-2)] text-[length:var(--font-size-caption)] text-[var(--color-text-muted)]">
        Reorder or change remaining steps. Apply plan saves the todo; Continue
        runs it. Completed steps are read-only.
      </p>
      <div role="group" aria-label="Edit rebase plan" className="flex flex-wrap gap-[var(--space-1)] px-[var(--space-2)] pb-[var(--space-2)]">
        <Button
          size="sm"
          variant="ghost"
          disabled={pending || !autosquashed}
          onClick={() => autosquashed && setDraft(autosquashed)}
        >
          Autosquash
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => void editExec()}>
          Add exec
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => addDirective("break")}>
          Add break
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending || !dirty}
          onClick={() => {
            setError(null);
            useConflictStore
              .getState()
              .updateSession(repoPath, (current) => ({
                ...current,
                todoDraft: current.snapshot.rebase.todo,
                todoSaved: current.snapshot.rebase.todo,
              }));
          }}
        >
          Revert draft
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={pending || !dirty}
          onClick={() => void apply()}
        >
          Apply plan
        </Button>
      </div>
      {error && (
        <p role="alert" className="p-[var(--space-2)] text-xs text-[var(--color-danger)]">
          {error}
        </p>
      )}
      <div className="max-h-72 overflow-auto">
        {[...done, ...draft].map((item, index) => {
          const draftIndex = index - done.length;
          return (
            <TodoRow
              key={`${item.commit}:${index}`}
              item={item}
              index={index}
              disabled={pending || draftIndex < 0}
              canMoveUp={draftIndex > 0}
              canMoveDown={draftIndex >= 0 && draftIndex < draft.length - 1}
              onActionChange={(action) =>
                setDraft(updateTodoItem(draft, draftIndex, { action }))
              }
              onMove={(direction) =>
                setDraft(moveTodoItem(draft, draftIndex, direction))
              }
              onEditExec={() => void editExec(draftIndex)}
              onRemove={() => {
                if (draftIndex < 0 || item.completed || !/^(exec|x|break|b)$/.test(item.action)) return;
                setDraft(draft.filter((_, index) => index !== draftIndex));
              }}
            />
          );
        })}
      </div>
    </details>
  );
}
