import { useEffect, useId, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, Save, User, UserX } from "lucide-react";
import { Button } from "../../components/button";
import { ProcessTab } from "./process-labels";

interface ProcessFooterProps {
  tab: ProcessTab;
  busy: boolean;
  readOnly: boolean;
  canRegisterProcedure?: boolean;
  closed: boolean;
  responsible: string;
  dirty: boolean;
  clinicalSaveBlocked?: boolean;
  confirmed: boolean;
  hasOpenProcedures: boolean;
  canClose: boolean;
  canMarkAbsent: boolean;
  scheduleBlocked: string;
  reservationUnavailable: string;
  onAssign: () => void;
  onSave: () => void;
  onConfirmSchedule: () => void;
  onReschedule: () => void;
  onAbsent: () => void;
  onFinish: () => void;
  actionsSlot: (element: HTMLDivElement | null) => void;
  specialActions?: ReactNode;
}

function supportsMouseHover(event: ReactPointerEvent<HTMLElement>) {
  return event.pointerType === "mouse" && window.matchMedia("(hover: hover)").matches;
}

function ScheduleMenu({ busy, confirmed, canClose, canReschedule, canMarkAbsent, awaitingConfirmation, scheduleBlocked, reservationUnavailable, clinicalSaveBlocked,
  noteId, onConfirmSchedule, onReschedule, onAbsent, onFinish }:
  Pick<ProcessFooterProps, "busy" | "confirmed" | "canClose" | "canMarkAbsent" | "scheduleBlocked" | "reservationUnavailable" | "clinicalSaveBlocked"
    | "onConfirmSchedule" | "onReschedule" | "onAbsent" | "onFinish">
  & { canReschedule: boolean; awaitingConfirmation: boolean; noteId?: string }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const [position, setPosition] = useState<{ right: number; bottom: number } | null>(null);
  const open = Boolean(position);
  const label = "Gerir agendamento";
  const confirmationBlocked = confirmed ? "A agenda já foi confirmada." : scheduleBlocked || reservationUnavailable;
  const items = [
    { label: "Confirmar Agenda", icon: Check, disabled: !awaitingConfirmation || Boolean(confirmationBlocked), run: onConfirmSchedule, title: confirmationBlocked, tone: "positive" },
    { label: "Reagendar", icon: CalendarDays, disabled: !canReschedule, run: onReschedule, title: scheduleBlocked, tone: "neutral" },
    { label: "Atendimento Encerrado", icon: Check, disabled: !canClose, run: onFinish,
      title: clinicalSaveBlocked ? scheduleBlocked : "Classifique todos os procedimentos antes de concluir", tone: "positive" },
    { label: "Não compareceu", icon: UserX, disabled: !canMarkAbsent, run: onAbsent, title: "", tone: "negative" },
  ];

  function show(focus = false) {
    clearTimeout(timer.current);
    const bounds = trigger.current?.getBoundingClientRect();
    if (!bounds) return;
    setPosition({ right: Math.max(8, window.innerWidth - bounds.right), bottom: window.innerHeight - bounds.top + 5 });
    if (focus) requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus());
  }

  function leave(event: ReactPointerEvent<HTMLElement>) {
    if (!supportsMouseHover(event)) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!panel.current?.contains(document.activeElement)) setPosition(null);
    }, 180);
  }

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setPosition(null);
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) dismiss();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  return <>
    <Button ref={trigger} aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-describedby={noteId}
      onPointerEnter={(event) => { if (supportsMouseHover(event)) show(); }} onPointerLeave={leave}
      onClick={(event) => {
        if (open && event.detail !== 0 && !window.matchMedia("(hover: hover)").matches) setPosition(null);
        else show(event.detail === 0);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); show(true); }
        if (event.key === "Escape" && open) { event.preventDefault(); setPosition(null); }
      }}>
      <CalendarDays size={15} aria-hidden="true" /> {label} <ChevronDown size={13} aria-hidden="true" />
    </Button>
    <div ref={panel} id={id} role="menu" aria-label={label} className="prm-schedule-menu" hidden={!open} style={position || undefined}
      onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={leave} onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) setPosition(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); setPosition(null); trigger.current?.focus(); }
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const buttons = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") || []);
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }}>
      {items.map(({ label: itemLabel, icon: Icon, disabled, run, title, tone }) => (
         <button type="button" role="menuitem" key={itemLabel} title={disabled ? title : undefined} disabled={disabled || busy} data-tone={tone}
          onClick={() => { setPosition(null); trigger.current?.focus(); run(); }}><Icon size={16} aria-hidden="true" /> {itemLabel}</button>
      ))}
    </div>
  </>;
}

export function ProcessFooter(props: ProcessFooterProps) {
  const { tab, readOnly, canRegisterProcedure = !readOnly, closed, busy, responsible, onAssign, onSave, dirty, clinicalSaveBlocked, actionsSlot, specialActions,
    confirmed, canClose, hasOpenProcedures, scheduleBlocked, reservationUnavailable } = props;
  const noteId = useId();
  const proceduresTab = tab === ProcessTab.PROCEDURES;
  const awaitingConfirmation = !readOnly && !confirmed && !canClose && !closed && hasOpenProcedures;
  const showSchedule = (!readOnly || canRegisterProcedure) && !closed && specialActions === undefined && (proceduresTab || tab === ProcessTab.ATTACHMENTS);
  const canReschedule = !readOnly && hasOpenProcedures && !scheduleBlocked && (confirmed || Boolean(reservationUnavailable));
  const scheduleNote = showSchedule && !closed && hasOpenProcedures
    ? [scheduleBlocked, awaitingConfirmation ? reservationUnavailable : ""].filter(Boolean).join(" ") : "";
  return (
    <footer className="prm-footer" aria-label="Ações do processo">
      <div className="prm-footer-start">
        <Button variant="outline" disabled={readOnly || closed || busy} title={responsible} onClick={onAssign}><User size={15} aria-hidden="true" /> Definir responsável</Button>
      </div>
      {tab === ProcessTab.TUTOR && <div className="prm-footer-end" ref={actionsSlot} />}
      {(proceduresTab || showSchedule) && (
        <div className="prm-footer-end">
          {proceduresTab && (specialActions ?? (canRegisterProcedure && !closed &&
            <Button variant="outline" disabled={busy || clinicalSaveBlocked || !dirty} onClick={onSave}><Save size={15} aria-hidden="true" /> Salvar</Button>))}
          {showSchedule && <ScheduleMenu {...props} canClose={canRegisterProcedure && canClose} canMarkAbsent={canRegisterProcedure && props.canMarkAbsent}
            canReschedule={canReschedule} awaitingConfirmation={awaitingConfirmation} noteId={scheduleNote ? noteId : undefined} />}
        </div>
      )}
      {scheduleNote && <p className="prm-footer-note prm-muted-note" id={noteId} role="status">{scheduleNote}</p>}
    </footer>
  );
}
