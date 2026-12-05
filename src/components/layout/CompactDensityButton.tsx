import { Rows3 } from "lucide-react";
import { toggleCompactDensity, useCompactDensity } from "../../lib/density";

export function CompactDensityButton() {
  const compact = useCompactDensity();

  return (
    <button
      type="button"
      className="giteye-density-toggle"
      data-giteye-no-drag
      aria-label="Compact density"
      aria-pressed={compact}
      title={compact ? "Use standard spacing" : "Use compact spacing"}
      onClick={toggleCompactDensity}
    >
      <Rows3 className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="giteye-density-label">Compact</span>
    </button>
  );
}
