import { create } from "zustand";

const STORAGE_KEY = "giteye:sidebar-sections:v1";

function readSections(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const stored: unknown = raw ? JSON.parse(raw) : null;
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(
      Object.entries(stored).filter(([, expanded]) => typeof expanded === "boolean"),
    );
  } catch {
    return {};
  }
}

const useSidebarSections = create<{
  sections: Record<string, boolean>;
  toggle: (id: string, defaultExpanded: boolean) => void;
}>((set, get) => ({
  sections: readSections(),
  toggle: (id, defaultExpanded) => {
    const current = get().sections;
    const sections = { ...current, [id]: !(current[id] ?? defaultExpanded) };
    set({ sections });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sections));
    } catch {
      // Keep disclosure controls usable when storage is unavailable.
    }
  },
}));

export function useSidebarSection(id: string, defaultExpanded = true) {
  const expanded = useSidebarSections((state) => state.sections[id] ?? defaultExpanded);
  const toggle = useSidebarSections((state) => state.toggle);
  return [expanded, () => toggle(id, defaultExpanded)] as const;
}
