import { type MouseEvent } from "react";
import { ChevronDown, ChevronRight, Folder, GitBranch, Globe } from "lucide-react";
import { cn } from "../../../lib/cn";
import type { Branch } from "../../../types/git";
import { useSidebarSection } from "../../../lib/sidebar-sections";

export interface BranchTreeNode {
  folders: Map<string, BranchTreeNode>;
  branches: Array<{ branch: Branch; label: string }>;
}

export function visibleBranches(branches: Branch[], showAll: boolean) {
  if (showAll || branches.length <= 8) return branches;
  const visible = branches.slice(0, 8);
  const current = branches.find((branch) => branch.isCurrent);
  if (current && !visible.includes(current)) visible[visible.length - 1] = current;
  return visible;
}

function buildBranchTree(branches: Branch[]): BranchTreeNode {
  const root: BranchTreeNode = { folders: new Map(), branches: [] };
  for (const branch of branches) {
    const parts = branch.shortName.split("/").filter(Boolean);
    const label = parts.pop() ?? branch.shortName;
    let node = root;
    for (const part of parts) {
      let folder = node.folders.get(part);
      if (!folder) {
        folder = { folders: new Map(), branches: [] };
        node.folders.set(part, folder);
      }
      node = folder;
    }
    node.branches.push({ branch, label });
  }
  return root;
}

export function BranchTree({
  branches,
  sectionKey,
  onSwitch,
  onContextMenu,
  describeActivation,
}: {
  branches: Branch[];
  sectionKey: "local" | "remote";
  onSwitch: (branch: Branch) => void;
  onContextMenu: (event: MouseEvent, branch: Branch) => void;
  describeActivation: (branch: Branch) => string;
}) {
  const tree = buildBranchTree(branches);
  return (
    <div className="pb-1">
      <BranchTreeContents
        node={tree}
        depth={0}
        sectionKey={`branch-folder:${sectionKey}`}
        onSwitch={onSwitch}
        onContextMenu={onContextMenu}
        describeActivation={describeActivation}
      />
    </div>
  );
}

function BranchTreeContents({
  node,
  depth,
  sectionKey,
  onSwitch,
  onContextMenu,
  describeActivation,
}: {
  node: BranchTreeNode;
  depth: number;
  sectionKey: string;
  onSwitch: (branch: Branch) => void;
  onContextMenu: (event: MouseEvent, branch: Branch) => void;
  describeActivation: (branch: Branch) => string;
}) {
  return (
    <>
      {[...node.folders.entries()].map(([name, folder]) => (
        <BranchFolder
          key={name}
          name={name}
          node={folder}
          depth={depth}
          sectionKey={`${sectionKey}/${name}`}
          onSwitch={onSwitch}
          onContextMenu={onContextMenu}
          describeActivation={describeActivation}
        />
      ))}
      {node.branches.map(({ branch, label }) => (
        <button
          key={branch.name}
          type="button"
          onDoubleClick={() => onSwitch(branch)}
          onContextMenu={(event) => onContextMenu(event, branch)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onSwitch(branch);
            }
          }}
          aria-label={branch.shortName}
          aria-current={branch.isCurrent ? "true" : undefined}
          title={describeActivation(branch)}
          style={{ paddingLeft: `${24 + depth * 14}px` }}
          className={cn(
            "giteye-repository-ref-row mx-2 flex h-7 w-[calc(100%-1rem)] items-center gap-2 rounded-md border pr-2 text-left text-[12px] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)] [&_svg]:stroke-[1.5]",
            branch.isCurrent
              ? "border-[var(--menu-selected-line)] bg-[var(--menu-selected)] font-medium text-[var(--menu-text)]"
              : "border-transparent text-[var(--menu-muted)] hover:bg-[var(--menu-hover)] hover:text-[var(--menu-text)]",
          )}
        >
          {branch.isRemote ? <Globe className="h-3.5 w-3.5 shrink-0" /> : <GitBranch className="h-3.5 w-3.5 shrink-0" />}
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {branch.upstream && !branch.isRemote ? (
            <span className="h-1 w-1 shrink-0 rounded-full bg-[var(--menu-muted)]" title={trackingLabel(branch)} />
          ) : null}
        </button>
      ))}
    </>
  );
}

function BranchFolder({
  name,
  node,
  depth,
  sectionKey,
  onSwitch,
  onContextMenu,
  describeActivation,
}: {
  name: string;
  node: BranchTreeNode;
  depth: number;
  sectionKey: string;
  onSwitch: (branch: Branch) => void;
  onContextMenu: (event: MouseEvent, branch: Branch) => void;
  describeActivation: (branch: Branch) => string;
}) {
  const [expanded, toggle] = useSidebarSection(sectionKey, depth === 0);
  const count = node.branches.length + [...node.folders.values()].reduce((total, folder) => total + countBranchTree(folder), 0);
  return (
    <>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={toggle}
        style={{ paddingLeft: `${18 + depth * 14}px` }}
        className="giteye-repository-ref-row mx-2 flex h-7 w-[calc(100%-1rem)] items-center gap-1.5 rounded-md pr-2 text-left text-[12px] text-[var(--menu-muted)] hover:bg-[var(--menu-hover)] hover:text-[var(--menu-text)] focus-visible:outline-2 focus-visible:outline-[var(--menu-selected-line)] [&_svg]:shrink-0 [&_svg]:stroke-[1.5]"
      >
        {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <Folder className="h-3.5 w-3.5" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="text-[9px] tabular-nums">{count}</span>
      </button>
      {expanded ? (
        <BranchTreeContents
          node={node}
          depth={depth + 1}
          sectionKey={sectionKey}
          onSwitch={onSwitch}
          onContextMenu={onContextMenu}
          describeActivation={describeActivation}
        />
      ) : null}
    </>
  );
}

function countBranchTree(node: BranchTreeNode): number {
  return node.branches.length + [...node.folders.values()].reduce((total, folder) => total + countBranchTree(folder), 0);
}

export function ShowMoreButton({ expanded, hiddenCount, onClick }: { expanded: boolean; hiddenCount: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="giteye-repository-ref-row mx-6 mb-1 h-7 rounded px-2 text-[11px] text-[var(--menu-muted)] hover:bg-[var(--menu-hover)] hover:text-[var(--menu-text)]">
      {expanded ? "Show less" : `Show ${hiddenCount} more`}
    </button>
  );
}

export function trackingLabel(branch: Branch) {
  const divergence = [
    branch.ahead ? `${branch.ahead} ahead` : null,
    branch.behind ? `${branch.behind} behind` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return divergence
    ? `${branch.upstream} · ${divergence}`
    : `tracks ${branch.upstream}`;
}

export function isUnmergedStatus(status: string) {
  return ["DD", "AU", "UD", "UA", "DU", "AA", "UU"].includes(status);
}
