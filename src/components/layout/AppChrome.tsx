import type { MouseEvent, ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";
import { cn } from "../../lib/cn";
import { CompactDensityButton } from "./CompactDensityButton";
import {
  getWindowControlPlacement,
  runWindowChromeAction,
  startWindowResize,
  type WindowChromeAction,
  type WindowResizeDirection,
} from "../../lib/window-controls";

interface AppChromeProps {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function AppChrome({ title, subtitle, leading, trailing, children, className }: AppChromeProps) {
  const controlPlacement = getWindowControlPlacement();
  const hasNativeControls = controlPlacement === "left";

  const handleTitlebarMouseDown = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (event.defaultPrevented || event.button !== 0 || target.closest("[data-giteye-no-drag], button, a, input, select, textarea, [role='button']")) {
      return;
    }

    if (event.detail === 2) {
      void runWindowChromeAction("toggleMaximize").catch((error) => {
        console.warn("Unable to run window action toggleMaximize", error);
      });
      return;
    }

    void getCurrentWindow().startDragging().catch((error) => {
      console.warn("Unable to drag window", error);
    });
  };

  return (
    <>
      {hasNativeControls ? null : <WindowResizeHandles />}
    <div className={cn("giteye-shell flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--color-bg-primary)] text-[var(--color-text-primary)]", className)}>
      <header
        className="giteye-window-chrome flex shrink-0 select-none items-center gap-2 px-3"
        data-control-placement={controlPlacement}
        style={hasNativeControls ? { minHeight: 44 } : undefined}
        onMouseDown={handleTitlebarMouseDown}
        aria-label={title}
      >
        {hasNativeControls ? (
          // Keep web content clear of the native traffic lights positioned by tauri.macos.conf.json.
          <div className="w-16 shrink-0" aria-hidden="true" data-giteye-no-drag />
        ) : null}
        {leading ? null : <WindowBrand />}

        {leading ? (
          <div className="flex min-w-0 items-center gap-2">
            {leading}
          </div>
        ) : null}

        <div className={cn("flex flex-1 items-center justify-center gap-1.5 px-3 text-center", hasNativeControls ? "min-w-8" : "min-w-0")} data-giteye-drag-region>
          {leading || trailing ? null : (
            <>
              <span className="min-w-0 truncate text-[12px] font-medium tracking-[-0.01em] text-[var(--color-window-title)]">
                {title}
              </span>
              {subtitle ? (
                <span className="hidden min-w-0 truncate text-[11px] text-[var(--color-window-subtitle)] lg:inline">
                  {subtitle}
                </span>
              ) : null}
            </>
          )}
        </div>

        <div className="shrink-0" data-giteye-no-drag>
          <CompactDensityButton />
        </div>

        {trailing ? (
          <div className="flex min-w-0 items-center gap-1.5" data-giteye-no-drag>
            {trailing}
          </div>
        ) : null}

        {hasNativeControls ? null : <WindowControls />}
      </header>

      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </>
  );
}

function WindowBrand() {
  return (
    <div className="hidden min-w-0 items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--color-window-subtitle)] sm:flex" data-giteye-drag-region>
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-subtle)]" />
      <span className="truncate">GitEye</span>
    </div>
  );
}

function WindowControls() {
  const controls: Array<{ action: WindowChromeAction; label: string; icon: ReactNode; tone?: "close" }> = [
    { action: "minimize", label: "Minimize window", icon: <Minus className="h-3.5 w-3.5" /> },
    { action: "toggleMaximize", label: "Maximize or restore window", icon: <Square className="h-3 w-3" /> },
    { action: "close", label: "Close window", icon: <X className="h-3.5 w-3.5" />, tone: "close" },
  ];

  return (
    <div className="flex items-center gap-1.5" data-giteye-no-drag>
      {controls.map((control) => (
        <WindowControlButton key={control.action} action={control.action} label={control.label} tone={control.tone}>
          {control.icon}
        </WindowControlButton>
      ))}
    </div>
  );
}

function WindowControlButton({
  action,
  children,
  label,
  tone,
}: {
  action: WindowChromeAction;
  children: ReactNode;
  label: string;
  tone?: "close";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="giteye-window-control"
      data-tone={tone}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={() => {
        void runWindowChromeAction(action).catch((error) => {
          console.warn(`Unable to run window action ${action}`, error);
        });
      }}
    >
      {children}
    </button>
  );
}

const resizeHandles: ReadonlyArray<{ direction: WindowResizeDirection; position: string }> = [
  { direction: "North", position: "north" },
  { direction: "NorthEast", position: "north-east" },
  { direction: "East", position: "east" },
  { direction: "SouthEast", position: "south-east" },
  { direction: "South", position: "south" },
  { direction: "SouthWest", position: "south-west" },
  { direction: "West", position: "west" },
  { direction: "NorthWest", position: "north-west" },
];

function WindowResizeHandles() {
  return (
    <div aria-hidden="true" className="giteye-resize-handles">
      {resizeHandles.map(({ direction, position }) => (
        <div
          key={position}
          className="giteye-resize-handle"
          data-position={position}
          onMouseDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            void startWindowResize(direction).catch((error) => {
              console.warn(`Unable to resize window from ${position}`, error);
            });
          }}
        />
      ))}
    </div>
  );
}
