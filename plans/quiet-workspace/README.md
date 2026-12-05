# Quiet Workspace · GitEye redesign

## Current direction: minimal lavender / plum

**[Browse all 105 screens](atlas/index.html)** · [Static screen index and feature owners](atlas/pages.md).

The atlas works offline and offers **standard and compact density** for every screen. Appearance switches between warm light paper with lavender chrome and charcoal data surfaces with plum chrome. All repositories, paths, diffs, people and operations shown in frames are sample data.

### Live integration versus illustrations

The app integration builds on the existing sidebar repository dock, separate History / Changes entry points, and semantic repository action strip. Continue integrating through those owners rather than replacing GitEye’s Git operations or building a second workspace state store.

The atlas is a design reference, **not a working GitEye instance or evidence that a feature has shipped**. Its platform chrome, repository menus, disclosure chevrons and action buttons are illustrations. The whole image opens a full-size vector; use the real controls outside the image for screen navigation, appearance and density. The independently labeled HTML navigation demonstration below the frame supports folding and restoring navigation and groups with keyboard-accessible `<details>` controls. Its links open illustrations; they do not run Git commands or alter the illustrated rail.

In native GitEye, collapsing the sidebar must be an explicit, persisted preference that survives closing and reopening the app. Restore remains visible and keyboard accessible when folded. Do not automatically collapse when entering Changes, choosing a file, or changing density. The collapsed Changes / Compare / File history frames are illustrative layout examples, not rules for route-driven behavior.

## Rail and menus

- Start with a minimal **current repository row**: stable glyph, repository name, repository-picker disclosure and a distinct fold control. Keep full paths available in the picker to disambiguate duplicate names. Put repository settings, close and secondary repository actions in the current-repository menu, not in the application title or a large decorative card.
- Keep **Search commands in the expanded rail**, beneath the current repository. Only move it into the title bar while the rail is collapsed. Application-only screens keep search with their application navigation. Do not show duplicate search fields.
- Use meaningful **Core Git** and **Repository** groups, with small chevrons to disclose contents. History and Changes remain distinct destinations alongside Branches, Tags and Remotes; repository tools keep their own context. More tools holds additional registered destinations rather than making every operation a permanent top-level item. Preserve view visibility rules and access to every destination; none becomes command-palette-only.
- Selected rows use a **subtle rounded lavender / plum wash**, stronger text and a small leading indicator. Avoid heavy boxes, outlines, large pills or a separate card for every destination. Keep icons quiet; chevrons communicate folding, not decoration.
- The bottom repository dock keeps a stable glyph and tint for each open repository and a non-color active indicator. Expanded names and collapsed accessible labels / tooltips identify each space. Switching spaces activates a repository, never a branch.
- When no repository is open, show Repo Hub and application navigation rather than an empty graph.

The atlas client area uses a **181 px expanded rail or 63 px collapsed rail**. Density does not change rail width or text size. Compact tightens navigation, panels, forms, tables and diffs; table rows go from 29 px to about 24 px. History uses GitEye’s native lane allocator at 28 or 22 px without scaling nodes. The gallery remembers density locally where storage is available; standard is the default. Try [compact Changes](atlas/index.html?density=compact#changes), then navigate to another screen.

## Content and action language

History is a graph plus inspector for **reading history**. Changes pairs staged / unstaged lists with a wider diff for **changing the index**. Preserve selection, graph context menus, partial staging, commit draft and resizable detail state through navigation. Commit detail and comparison show committed snapshots without exposing working-tree staging actions.

**Action color follows its effect:** blue Fetch updates remote-tracking refs without changing the working tree; sage Commit and Stash record work locally; amber Pull integrates upstream and can conflict; orange Push and Sync can publish remotely. Solid red belongs to destructive confirmations such as replacing remote history. Keep visible verb labels and explicit consequences; never rely on hue alone.

Commit…, Stash…, Fetch, Pull, Push and Sync remain separate labeled actions with a repository open. Commit and Stash open scoped composers; Sync means pull then push. Secondary actions, including force push with lease, belong in overflow with destination-specific confirmation. At narrow widths, collapse search first, then wrap primary actions rather than silently hiding them.

## GitEye window chrome

Keep the app-owned `AppChrome`, without a second OS title bar. Compare [Linux](atlas/index.html?platform=linux#history), [Windows](atlas/index.html?platform=windows#history) and [macOS](atlas/index.html?platform=macos#history); the selector is for design review only.

Use the same lavender / plum accent across the entire title bar, including behind window controls. The eye and application wordmark live here; the repository row below identifies the current repository, not a second app brand. Keep branch context, drag space and application utilities in chrome, with command search there **only while the rail is collapsed**. Round only the workspace paper’s two upper corners (16 px); tables, diffs, inspectors and bottom edges stay square.

Reuse `useAppChromeSlots`, custom `WindowControls` and resize handles on Windows / Linux. On macOS reserve the leading edge for native traffic lights: red close, yellow minimize and green full screen / zoom. Do not replace green with a maximize-only action or duplicate native buttons / resize handles. The atlas illustrates their appearance, not system menus. Keep interactive controls out of draggable regions; real-platform drag, resize, keyboard and native-window behavior still require live verification.

## Integration owners and behavior

| Current owner | Design home | Behavior to preserve |
|---|---|---|
| `RepositoryTabs` / active repo store | Current-repository picker and bottom dock | Activate, close and reorder where supported; full paths for duplicate names; active-space indication. |
| `AppChrome`, `Toolbar`, `AppSidebar` | Unified chrome, action strip and grouped rail | Conditional search placement, explicit Git action labels, keyboard-accessible disclosure / fold controls and persisted sidebar collapse. |
| `GitWorkspace` inside `PanelLayout` | History and Changes | One source of selection state, partial staging, draft retention, graph menus and resizable detail. |
| `Sidebar` and `view-registry.tsx` | Meaningful groups and More tools | All registered repository, review and collaboration views, respecting existing visibility rules. |
| `AppShell` status bar and error callout | Bottom status line; alert above content | Divergence, submodule parent, jobs, operations and command log where applicable. Keep Resolve visible during conflicts, including with a collapsed rail. Never hide errors in navigation. |

Use the shared application density preference (`useCompactDensity()` and root `data-density="compact" | "standard"`), not separate per-panel toggles. Compact lives in `AppChrome` immediately before the utility buttons, including setup and screens with no repository open. The atlas uses a real accessible toggle in that same chrome position, not a drawn second-strip button or image overlay. Keep counts, refs and the checked-out branch tied to the active repository; atlas scenarios are independent examples.

## Fit and interaction

Prefer a dismissible inspector sheet before truncating graph subjects. Narrow file workflows show list or diff with an explicit Back to files action, retaining selection, scroll and staging scope. Never shrink diff text to force columns to fit. Keep keyboard order rail → commands → content → detail; Escape closes a sheet and returns focus to its trigger. No hover-only navigation or color-only selection indicators.

Review [History](atlas/index.html#history) beside [Changes](atlas/index.html#changes), [Commit detail](atlas/index.html#commit-detail) beside [Compare two commits](atlas/index.html#compare-range), and [Branch list](atlas/index.html#branches) beside [Branch grid](atlas/index.html#branches-grid). List remains the default for scanning refs.

## Source and generation

`atlas/source/gallery.html` owns the offline gallery and working HTML disclosure demonstration; `atlas/source/render.py` draws shared rail / chrome and generates both density sets. Feature frame sources retain the complete 105-screen inventory. Generate with `python3 source/render.py` from `atlas/`; graph layout uses Bun. Regeneration updates `atlas/index.html`, `atlas/pages.md`, and all 105 SVGs in each of `atlas/screens/` and `atlas/screens/compact/`. Regenerate raster previews separately using the existing atlas rasterization workflow.

## Archived exploration

The original [expanded History](01-history.png) and [focused Changes](02-changes.png) frames and their editable SVGs are retained only for comparison. Their large space cards, plum-to-sage treatment and earlier spacing do **not** override the current minimal rail and lavender / plum direction above.
