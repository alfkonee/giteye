import type { MouseEvent, ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "../../../lib/cn";

export function SidebarSection({
  title,
  count,
  expanded,
  onToggle,
}: {
  title: string;
  count?: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <button type="button" aria-expanded={expanded} onClick={onToggle} className="giteye-repository-section mt-2 flex h-7 w-full shrink-0 items-center gap-1 rounded-md px-2 text-left text-[11px] font-medium text-[var(--menu-muted)] hover:bg-[var(--menu-hover)] hover:text-[var(--menu-text)] focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)]">
      <span className="truncate">{title}</span>
      <Chevron aria-hidden="true" className="h-3 w-3 shrink-0" />
      {count !== undefined && count > 0 ? (
        <span className="ml-auto tabular-nums text-[10px] text-[var(--menu-muted)]">{count}</span>
      ) : null}
    </button>
  );
}

export interface SidebarCountBadge {
  key: string;
  icon: ReactNode;
  value: number;
  title: string;
}

export function SidebarNavItem({
  icon,
  label,
  active = false,
  indent = false,
  count,
  countBadges,
  tone = "default",
  onClick,
  onDoubleClick,
  title,
  onContextMenu,
}: {
  icon: ReactNode;
  label: string;
  active?: boolean;
  indent?: boolean;
  count?: number;
  countBadges?: SidebarCountBadge[];
  tone?: "default" | "warning";
  onClick?: () => void;
  onDoubleClick?: () => void;
  title?: string;
  onContextMenu?: (event: MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      title={title}
      onContextMenu={onContextMenu}
      aria-current={active ? "page" : undefined}
      className={cn(
        "giteye-repository-nav-item mx-2 flex h-8 w-[calc(100%-1rem)] items-center gap-2 rounded-md border text-left text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)]",
        indent ? "pl-6 pr-2" : "px-2",
        active
          ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)] text-[var(--menu-text)]"
          : "border-transparent text-[var(--menu-text)] hover:bg-[var(--menu-hover)]",
      )}
    >
      <span className={cn("shrink-0 [&_svg]:stroke-[1.5]", tone === "warning" ? "text-[var(--color-warning)]" : "text-[var(--menu-muted)]")}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate", active && "font-medium")}>
          {label}
        </span>
      </span>
      {countBadges ? (
        <span className="flex shrink-0 items-center gap-1">
          {countBadges
            .filter((badge) => badge.value > 0)
            .map((badge) => (
              <span
                key={badge.key}
                title={badge.title}
                className="flex items-center gap-0.5 text-[10px] tabular-nums text-[var(--menu-muted)]"
              >
                {badge.icon}
                {badge.value}
              </span>
            ))}
        </span>
      ) : (
        count !== undefined &&
        count > 0 && (
          <span
            className="text-[10px] tabular-nums text-[var(--menu-muted)]"
          >
            {count}
          </span>
        )
      )}
    </button>
  );
}

export function SidebarNote({ children }: { children: ReactNode }) {
  return (
    <div className="px-7 py-1 text-[11px] text-[var(--menu-muted)]">
      {children}
    </div>
  );
}
