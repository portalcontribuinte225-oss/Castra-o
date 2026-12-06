import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

const filterButtonStyle = "tw:min-w-0 tw:flex-1 tw:border-card-border tw:bg-card-surface tw:font-medium tw:text-ui-text tw:hover:bg-card-page tw:data-[active=true]:border-ui-accent tw:data-[active=true]:bg-[var(--selected-bg)] tw:data-[active=true]:text-[color:var(--selected-ink)]";
const filterCountStyle = "tw:rounded-full tw:bg-[var(--ink-200)] tw:px-1.5 tw:py-0.5 tw:text-xs tw:text-ui-text tw:tabular-nums";

interface FilterShortcut {
  label: string;
  icon?: ReactNode;
  active: boolean;
  count: number;
  onToggle: () => void;
}

interface FiltersToolbarProps {
  sectionLabel?: string;
  shortcut?: FilterShortcut;
  procedures?: { active: boolean; onToggle: () => void };
  activePillCount: number;
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  onClearFilters?: () => void;
}

export function FiltersToolbar({
  sectionLabel = "Solicitações",
  shortcut,
  procedures,
  activePillCount,
  drawerOpen,
  onOpenDrawer,
  onClearFilters,
}: FiltersToolbarProps) {
  return (
    <nav className="tw:flex tw:flex-wrap tw:gap-2 tw:max-[760px]:w-full" aria-label={`Filtros de ${sectionLabel.toLowerCase()}`}>
      {shortcut && (
        <Button variant="custom" className={filterButtonStyle} data-active={shortcut.active} aria-pressed={shortcut.active} onClick={shortcut.onToggle}>
          {shortcut.icon}
          {shortcut.label}
          <span className={filterCountStyle}>{shortcut.count}</span>
        </Button>
      )}
      {procedures && (
        <Button variant="custom" className={filterButtonStyle} data-active={procedures.active} aria-pressed={procedures.active} onClick={procedures.onToggle}>
          Procedimento
        </Button>
      )}
      <Button
        variant="custom"
        className={filterButtonStyle}
        data-active={activePillCount > 0}
        aria-haspopup="dialog"
        aria-expanded={drawerOpen}
        onClick={onOpenDrawer}
      >
        <SlidersHorizontal size={14} aria-hidden="true" />
        Filtros
        {activePillCount > 0 && <span className={filterCountStyle}>{activePillCount}</span>}
      </Button>
      {onClearFilters && <Button variant="outline" onClick={onClearFilters}>Limpar filtros</Button>}
    </nav>
  );
}
