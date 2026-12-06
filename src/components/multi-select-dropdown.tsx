import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { ChevronDown } from "lucide-react";
import { topModalLayer } from "./modal-focus";
import { CHECKLIST_SEARCH_THRESHOLD, filterChecklistGroups, toggleSelection } from "./scroll-checklist";
import type { ChecklistItem } from "./scroll-checklist";

interface MultiSelectDropdownProps {
  // What is being chosen, for screen readers, such as "Procedimentos".
  label: string;
  placeholder: string;
  items: ChecklistItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  invalid?: boolean;
  errorText?: string;
  emptyText: string;
  disabled?: boolean;
  disableWhenEmpty?: boolean;
  inlinePanel?: boolean;
  floatingPanel?: boolean;
  // What the closed field shows instead of the chosen labels, such as "Situação (2)".
  summary?: string;
  // Offers "Limpar" at the top of the open list while something is chosen.
  onClear?: () => void;
}

// A field that shows what was chosen, separated by commas, and opens a list floating over what comes below: one checkbox per item
// with its detail on the right, and a search field when the list is long. Escape, a click outside or the field itself closes it.
// The ids come back in the order they were chosen.
export function MultiSelectDropdown({
  label, placeholder, items, selectedIds, onChange, invalid = false, errorText = "", emptyText,
  disabled = false, disableWhenEmpty = false, inlinePanel = false, floatingPanel = false, summary, onClear,
}: MultiSelectDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const empty = items.length === 0;
  const panelOpen = open && !empty && !disabled;

  useEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!panelOpen || !floatingPanel || !trigger || !panel?.showPopover) return;
    panel.showPopover();

    function position() {
      if (!panel || !trigger) return;
      const anchor = trigger.getBoundingClientRect();
      const gap = 6;
      const margin = 8;
      const width = Math.min(anchor.width, document.documentElement.clientWidth - 2 * margin);
      panel.style.width = `${width}px`;
      panel.style.maxHeight = "";
      const height = panel.offsetHeight;
      const below = window.innerHeight - anchor.bottom - gap - margin;
      const above = anchor.top - gap - margin;
      const openAbove = below < height && above > below;
      panel.style.maxHeight = `${Math.min(height, Math.max(0, openAbove ? above : below))}px`;
      panel.style.left = `${Math.max(margin, Math.min(anchor.left, document.documentElement.clientWidth - width - margin))}px`;
      panel.style.top = openAbove ? "auto" : `${anchor.bottom + gap}px`;
      panel.style.bottom = openAbove ? `${window.innerHeight - anchor.top + gap}px` : "auto";
    }

    position();
    const closeOnScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !panel.contains(event.target)) setOpen(false);
    };
    window.addEventListener("resize", position);
    document.addEventListener("scroll", closeOnScroll, true);
    return () => {
      window.removeEventListener("resize", position);
      document.removeEventListener("scroll", closeOnScroll, true);
      if (panel.matches(":popover-open")) panel.hidePopover();
    };
  }, [panelOpen, floatingPanel]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const modal = topModalLayer();
      if (modal && !modal.contains(rootRef.current)) return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape, true);
    };
  }, [open]);

  if (empty && !disableWhenEmpty) return <p className="scroll-checklist-empty" role="status">{emptyText}</p>;
  const chosen = summary ?? selectedIds.map((id) => items.find((item) => item.id === id)?.label).filter(Boolean).join(", ");

  return (
    <div className={`multi-select${invalid ? " is-invalid" : ""}`} ref={rootRef}>
      <div className="multi-select-field">
        <button
          ref={triggerRef}
          type="button"
          className="multi-select-trigger"
          aria-label={`${label}: ${empty ? emptyText : chosen || placeholder}`}
          disabled={empty || disabled}
          aria-expanded={panelOpen}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <span className={chosen ? "multi-select-value" : "multi-select-value is-placeholder"}>{chosen || placeholder}</span>
          <ChevronDown size={16} aria-hidden="true" className={panelOpen ? "is-open" : ""} />
        </button>
        {panelOpen && <MultiSelectPanel id={panelId} label={label} items={items} selectedIds={selectedIds} onChange={onChange} onClear={onClear}
          inline={inlinePanel} floatingRef={floatingPanel ? panelRef : undefined} />}
      </div>
      {invalid && errorText && <small className="field-error-message">{errorText}</small>}
    </div>
  );
}

interface MultiSelectPanelProps {
  id: string;
  label: string;
  items: ChecklistItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  onClear?: () => void;
  inline?: boolean;
  floatingRef?: RefObject<HTMLDivElement>;
}

// The open list: a search field when the list is long, then one checkbox per item with its detail on the right. The search
// starts empty each time the list opens.
export function MultiSelectPanel({ id, label, items, selectedIds, onChange, onClear, inline = false, floatingRef }: MultiSelectPanelProps) {
  const [query, setQuery] = useState("");
  const visible = filterChecklistGroups([{ id: "items", items }], query)[0]?.items || [];
  return (
    <div className={inline ? "multi-select-panel multi-select-panel-inline" : "multi-select-panel"} id={id}
      ref={floatingRef} {...(floatingRef && { popover: "manual" })}>
      {onClear && selectedIds.length > 0 && (
        <button type="button" className="multi-select-clear" onClick={onClear}>Limpar</button>
      )}
      {items.length > CHECKLIST_SEARCH_THRESHOLD && (
        <input
          className="scroll-checklist-search"
          type="search"
          value={query}
          placeholder="Buscar"
          aria-label={`Buscar em ${label.toLowerCase()}`}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {visible.length === 0 && <p className="scroll-checklist-empty" role="status">Nada encontrado para a busca.</p>}
      {visible.map((item) => (
        <label className={`multi-select-row${item.divided ? " is-divided" : ""}`} key={item.id}>
          <input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => onChange(toggleSelection(selectedIds, item.id))} />
          <span>{item.label}</span>
          {item.detail && <small>{item.detail}</small>}
        </label>
      ))}
    </div>
  );
}
