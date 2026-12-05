import { create } from "zustand";

const DENSITY_STORAGE_KEY = "giteye:density";

function readCompactDensity(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(DENSITY_STORAGE_KEY) === "compact";
  } catch {
    // A denied storage permission must not prevent the workspace from opening.
    return false;
  }
}

function applyDensity(compact: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.density = compact ? "compact" : "standard";
}

const useDensityStore = create<{ compact: boolean }>(() => ({
  compact: readCompactDensity(),
}));

// Apply before the first render, including toolchain setup and loading screens.
applyDensity(useDensityStore.getState().compact);

export function useCompactDensity(): boolean {
  return useDensityStore((state) => state.compact);
}

export function toggleCompactDensity() {
  const compact = !useDensityStore.getState().compact;
  applyDensity(compact);
  useDensityStore.setState({ compact });
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, compact ? "compact" : "standard");
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
}

export function historyRowHeight(compact: boolean): 22 | 28 {
  return compact ? 22 : 28;
}
