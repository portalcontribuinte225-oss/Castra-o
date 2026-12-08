import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MAX_ATTENDANCE_MEDICATIONS } from "../../../shared/quick-attendance-contract.js";
import { CloseButton } from "../../components/close-button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { positionFloatingFieldPanel } from "../../components/floating-field-panel";
import { useMediaQuery } from "../../components/use-media-query";
import { QuickMedicationEditor, type QuickMedicationEditorProps } from "./quick-attendance-medication-editor";
import { medicationValue, quickMedications } from "./quick-attendance-model";

export function QuickAttendanceMedications(props: QuickMedicationEditorProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { name, row, draft, options, disabled } = props;
  const entries = quickMedications(row, draft, options);
  const pending = entries.length > MAX_ATTENDANCE_MEDICATIONS || entries.some((item) => {
    const { medication, unit, normalizedQuantity, requiresReview } = medicationValue(row, draft, item, options);
    return !medication || !unit || !normalizedQuantity || requiresReview;
  });
  const expanded = open && !disabled;
  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);

  return <div className={`multi-select quick-medication-selector${pending ? " is-invalid" : ""}`}>
    <button ref={trigger} type="button" className="multi-select-trigger"
      aria-label={`Medicamentos de ${name} (${entries.length})${pending ? ". Revisar dose" : ""}`}
      aria-haspopup="dialog" aria-expanded={expanded} aria-controls={expanded ? panelId : undefined} disabled={disabled}
      onClick={() => setOpen(!open)}>
      <span className="quick-medication-selector-summary">
        <span className="multi-select-value">Medicamentos ({entries.length})</span>
        {pending && <small>Revisar dose</small>}
      </span>
      <ChevronDown size={16} aria-hidden="true" className={expanded ? "is-open" : ""} />
    </button>
    {expanded && trigger.current && <MedicationPanel id={panelId} name={name} anchor={trigger.current} onClose={close}>
      <QuickMedicationEditor {...props} />
    </MedicationPanel>}
  </div>;
}

function MedicationPanel({ id, name, anchor, onClose, children }: {
  id: string;
  name: string;
  anchor: HTMLButtonElement;
  onClose: (restoreFocus?: boolean) => void;
  children: ReactNode;
}) {
  const mobile = useMediaQuery("(max-width: 640px), (pointer: coarse)");
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    if (mobile || !panel) return;
    panel.showPopover?.();
    const position = () => positionFloatingFieldPanel(panel, anchor, 380);
    position();
    closeButton.current?.focus({ preventScroll: true });

    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !anchor.contains(event.target)) onClose(false);
    };
    const closeOnScroll = (event: Event) => {
      if (event.target instanceof Node && !panel.contains(event.target)) onClose(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("scroll", closeOnScroll, true);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("scroll", closeOnScroll, true);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", position);
      if (panel.hidePopover && panel.matches(":popover-open")) panel.hidePopover();
    };
  }, [anchor, mobile, onClose]);

  const titleId = `${id}-title`;
  const content = <>
    <header className="quick-medication-panel-header">
      <div>
        <h3 id={titleId}>Medicamentos</h3>
        <span>{name}</span>
      </div>
      <CloseButton ref={closeButton} aria-label="Fechar medicamentos" onClick={() => onClose()} />
    </header>
    {children}
  </>;
  if (mobile) return createPortal(
    <ConfigDialogBackdrop returnFocus={anchor}>
      <div className="quick-medication-panel quick-medication-sheet" id={id} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        {content}
      </div>
    </ConfigDialogBackdrop>,
    document.body,
  );
  return <div className="quick-medication-panel quick-medication-popover" id={id} role="dialog"
    aria-labelledby={titleId} ref={panelRef} {...{ popover: "manual" }}>{content}</div>;
}
