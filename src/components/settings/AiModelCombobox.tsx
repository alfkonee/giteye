import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { AiModelView } from "../../lib/tauri-api";
import { cn } from "../../lib/cn";
import { useCompactDensity } from "../../lib/density";

/** Gap between the combobox and its listbox. */
const DROPDOWN_OFFSET = 4;
/** Minimum distance the listbox keeps from the viewport edges. */
const VIEWPORT_MARGIN = 8;

interface DropdownAnchor {
  left: number;
  top: number;
  bottom: number;
  width: number;
  viewportHeight: number;
}

interface AiModelComboboxProps {
  value: string;
  onChange: (model: string) => void;
  models: AiModelView[];
  isLoading: boolean;
  warning: string | null;
  placeholder: string;
  onRefresh: () => void;
  disabled?: boolean;
  label?: string;
}

export function AiModelCombobox({
  value,
  onChange,
  models,
  isLoading,
  warning,
  placeholder,
  onRefresh,
  disabled = false,
  label = "AI model",
}: AiModelComboboxProps) {
  const id = useId();
  const listboxId = `${id}-models`;
  const compact = useCompactDensity();
  const rowHeight = compact ? 32 : 40;
  const rootRef = useRef<HTMLDivElement>(null);
  const parentRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [anchor, setAnchor] = useState<DropdownAnchor | null>(null);
  const selectedModel = models.find((model) => model.id === value);
  const selectedText = selectedModel?.label ?? value;
  const normalizedFilter = filter.trim().toLocaleLowerCase();
  const customModel = filter.trim();
  const canUseCustomModel = Boolean(customModel) && !models.some((model) => model.id === customModel);
  const filteredModels = useMemo(
    () =>
      normalizedFilter
        ? models.filter(
            (model) =>
              model.id.toLocaleLowerCase().includes(normalizedFilter) ||
              model.label.toLocaleLowerCase().includes(normalizedFilter),
          )
        : models,
    [models, normalizedFilter],
  );
  const virtualizer = useVirtualizer({
    count: filteredModels.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowHeight,
    overscan: 8,
  });
  const dropdownHeight = Math.min(320, Math.max(rowHeight, filteredModels.length * rowHeight));

  useEffect(() => {
    virtualizer.measure();
  }, [compact, virtualizer]);

  useEffect(() => {
    if (!open) return;

    const closeOnOutsidePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      // The listbox is portalled out of the root, so it needs its own containment check.
      if (rootRef.current?.contains(target) || parentRef.current?.contains(target)) return;
      setOpen(false);
      setFilter("");
    };
    document.addEventListener("mousedown", closeOnOutsidePointer);
    return () => document.removeEventListener("mousedown", closeOnOutsidePointer);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setAnchor(null);
      return;
    }

    const syncAnchor = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next: DropdownAnchor = {
        left: rect.left,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        viewportHeight: window.innerHeight,
      };
      // Capture-phase scroll also fires while scrolling inside the listbox itself,
      // so only re-render when the combobox actually moved.
      setAnchor((current) => (current && sameAnchor(current, next) ? current : next));
    };
    syncAnchor();
    window.addEventListener("scroll", syncAnchor, true);
    window.addEventListener("resize", syncAnchor);
    return () => {
      window.removeEventListener("scroll", syncAnchor, true);
      window.removeEventListener("resize", syncAnchor);
    };
  }, [open]);

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(0, filteredModels.length - 1)));
  }, [filteredModels.length]);

  const selectModel = (model: AiModelView) => {
    onChange(model.id);
    setOpen(false);
    setFilter("");
  };

  const moveActive = (nextIndex: number) => {
    if (filteredModels.length === 0) return;
    const boundedIndex = Math.min(Math.max(nextIndex, 0), filteredModels.length - 1);
    setActiveIndex(boundedIndex);
    virtualizer.scrollToIndex(boundedIndex, { align: "auto" });
  };

  const selectCustomModel = () => {
    onChange(customModel);
    setOpen(false);
    setFilter("");
  };

  const listHeight = (isLoading || filteredModels.length === 0 ? 40 : dropdownHeight) + (canUseCustomModel ? rowHeight : 0);
  const dropdownStyle = anchor ? dropdownPosition(anchor, listHeight) : null;

  return (
    <div ref={rootRef} className="relative min-w-0" data-ai-model-picker={label}>
      <div className="flex gap-2">
        <input
          aria-label={label}
          autoComplete="off"
          spellCheck={false}
          value={open ? filter : selectedText}
          onFocus={() => {
            if (disabled) return;
            setFilter("");
            setOpen(true);
            setActiveIndex(Math.max(0, filteredModels.findIndex((model) => model.id === value)));
          }}
          onClick={() => !disabled && setOpen(true)}
          onChange={(event) => {
            setFilter(event.target.value);
            setOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              if (!open) setOpen(true);
              moveActive(activeIndex + 1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              moveActive(activeIndex - 1);
            } else if (event.key === "Enter" && open && filteredModels[activeIndex]) {
              event.preventDefault();
              selectModel(filteredModels[activeIndex]);
            } else if (event.key === "Enter" && open && canUseCustomModel) {
              event.preventDefault();
              selectCustomModel();
            } else if (event.key === "Escape") {
              setOpen(false);
              setFilter("");
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          className="giteye-input min-w-0 flex-1 text-[12px]"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open && filteredModels[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
        />
        <button
          type="button"
          onClick={onRefresh}
          aria-label={`Refresh ${label.toLowerCase()} catalog`}
          disabled={disabled || isLoading}
          className="giteye-btn giteye-btn-secondary giteye-btn-sm shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Refresh models
        </button>
      </div>

      {open && dropdownStyle && createPortal(
        <div
          ref={parentRef}
          id={listboxId}
          role="listbox"
          aria-label={`${label} catalog`}
          className="giteye-menu-popover fixed z-[110] overflow-y-auto rounded-lg border border-[var(--menu-line)] bg-[var(--menu-surface)] text-[var(--menu-text)] shadow-[var(--shadow-elevated)]"
          style={dropdownStyle}
        >
          {isLoading ? (
            <div className="flex h-full items-center px-3 text-[12px] text-[var(--menu-muted)]">Loading models…</div>
          ) : filteredModels.length === 0 ? (
            <div className="flex min-h-10 items-center px-3 text-[12px] text-[var(--menu-muted)]">{customModel ? "No matching models" : "No models available"}</div>
          ) : (
            <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const model = filteredModels[virtualRow.index];
                const selected = model.id === value;
                return (
                  <button
                    key={model.id}
                    id={`${id}-option-${virtualRow.index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(virtualRow.index)}
                    onClick={() => selectModel(model)}
                    className={cn(
                      "absolute left-1 top-0 flex w-[calc(100%-0.5rem)] items-center gap-3 rounded-md border px-2 text-left transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--menu-selected-line)]",
                      activeIndex === virtualRow.index
                        ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)]"
                        : "border-transparent hover:bg-[var(--menu-hover)]",
                      selected && activeIndex !== virtualRow.index && "bg-[var(--menu-hover)]",
                    )}
                    style={{
                      height: virtualRow.size,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[12px] text-[var(--menu-text)]", selected && "font-medium")}>{model.label}</span>
                      <span className="block truncate font-mono text-[10px] text-[var(--menu-muted)]">{model.id}</span>
                    </span>
                    {model.contextLength !== null && (
                      <span className="shrink-0 text-[10px] text-[var(--menu-muted)]">{formatContextLength(model.contextLength)} ctx</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {canUseCustomModel && <button
            type="button"
            role="option"
            aria-selected={false}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            className="block w-full break-all border-t border-[var(--menu-line)] p-2 text-left text-xs text-[var(--menu-text)] hover:bg-[var(--menu-hover)]"
            onClick={selectCustomModel}
          >Use custom model ID: <span className="font-mono">{customModel}</span></button>}
        </div>,
        document.body,
      )}

      {warning && <p className="mt-1.5 text-[11px] text-[var(--color-warning)]">{warning}</p>}
    </div>
  );
}

function sameAnchor(a: DropdownAnchor, b: DropdownAnchor) {
  return (
    a.left === b.left &&
    a.top === b.top &&
    a.bottom === b.bottom &&
    a.width === b.width &&
    a.viewportHeight === b.viewportHeight
  );
}

/** Places the listbox below the combobox, flipping above it when there is more room there. */
function dropdownPosition(anchor: DropdownAnchor, listHeight: number) {
  const spaceBelow = anchor.viewportHeight - anchor.bottom - DROPDOWN_OFFSET - VIEWPORT_MARGIN;
  const spaceAbove = anchor.top - DROPDOWN_OFFSET - VIEWPORT_MARGIN;
  const flipUp = listHeight > spaceBelow && spaceAbove > spaceBelow;
  const height = Math.min(listHeight, Math.max(56, flipUp ? spaceAbove : spaceBelow));

  return {
    left: anchor.left,
    width: anchor.width,
    height,
    top: flipUp
      ? Math.max(VIEWPORT_MARGIN, anchor.top - DROPDOWN_OFFSET - height)
      : anchor.bottom + DROPDOWN_OFFSET,
  };
}

function formatContextLength(contextLength: number) {
  if (contextLength >= 1_000) {
    return `${Math.round(contextLength / 1_000)}k`;
  }
  return String(contextLength);
}
