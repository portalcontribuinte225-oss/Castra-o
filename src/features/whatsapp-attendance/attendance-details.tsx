import type { ReactNode } from "react";
import { ExternalLink, RotateCcw, X } from "lucide-react";
import { Button } from "../../components/button";
import { sectorColorTokens } from "../teams/sector-color";
import { TRIAGE_LABEL, attendanceStatusLabels, eventText, formatDateTime, formatPhone, initialsOf } from "./attendance-format";
import type { AttendanceDetails as Details } from "./attendance-types";

const sectionTitle = "tw:m-0 tw:text-xs tw:font-semibold tw:uppercase tw:tracking-wide tw:text-ui-muted";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tw:flex tw:items-baseline tw:justify-between tw:gap-3 tw:text-sm">
      <span className="tw:text-ui-muted">{label}</span>
      <span className="tw:min-w-0 tw:text-right tw:font-medium tw:text-ui-ink">{children}</span>
    </div>
  );
}

interface AttendanceDetailsProps {
  details: Details;
  busy: boolean;
  onReopen: () => void;
  onOpenRequest: (requestId: string) => void;
}

// The details: contact, sector, person and situation, the way back for a closed attendance, the requests and animals linked
// through WhatsApp (for who may see them) and the administrative history. The actions of the card are not repeated here.
export function AttendanceDetailsContent({ details, busy, onReopen, onOpenRequest }: AttendanceDetailsProps) {
  const name = details.contact.name || "Contato sem nome";
  const dot = sectorColorTokens(details.sector?.color ?? null).accent;
  return (
    <>
        <section className="tw:flex tw:items-center tw:gap-3">
          <span className="attendance-avatar" aria-hidden="true">{initialsOf(name)}</span>
          <div className="tw:grid tw:min-w-0">
            <strong className="tw:truncate tw:text-sm tw:text-ui-ink">{name}</strong>
            <small className="tw:text-xs tw:text-ui-muted">{formatPhone(details.contact.phone)}</small>
          </div>
        </section>

        <section className="tw:grid tw:gap-2" aria-label="Atendimento">
          <h3 className={sectionTitle}>Atendimento</h3>
          <Field label="Protocolo">{details.protocol}</Field>
          <Field label="Setor">
            <span className="tw:inline-flex tw:items-center tw:gap-1.5">
              <span className="tw:inline-block tw:h-2.5 tw:w-2.5 tw:rounded-full" style={{ backgroundColor: dot }} aria-hidden="true" />
              {details.sector?.name || TRIAGE_LABEL}
            </span>
          </Field>
          <Field label="Responsável">{details.assignee?.name || "Sem responsável"}</Field>
          <Field label="Situação">{attendanceStatusLabels[details.status] || details.status}</Field>
          <Field label="Aberto em">{formatDateTime(details.openedAt)}</Field>
          {details.closedAt && <Field label="Encerrado em">{formatDateTime(details.closedAt)}</Field>}
          {details.can.reopen && (
            <div className="tw:grid tw:gap-1 tw:pt-1">
              <Button variant="outline" className="tw:justify-self-start" disabled={busy || details.otherOpenAttendance} onClick={onReopen}>
                <RotateCcw size={15} aria-hidden="true" /> Reabrir atendimento
              </Button>
              {details.otherOpenAttendance && <small className="form-hint">Esta pessoa já tem outro atendimento aberto.</small>}
            </div>
          )}
        </section>

        {details.requests && (
          <section className="tw:grid tw:gap-2" aria-label="Solicitações e animais">
            <h3 className={sectionTitle}>Solicitações e animais</h3>
            {!details.requests.length && <p className="form-hint tw:m-0">Nenhuma solicitação feita por este WhatsApp.</p>}
            {details.requests.map((request) => (
              <div key={request.id} className="tw:grid tw:gap-1 tw:rounded-[var(--ui-radius-md)] tw:border tw:border-solid tw:border-card-border tw:p-3">
                <strong className="tw:text-sm tw:text-ui-ink">Protocolo {request.protocol}</strong>
                {request.animals.length > 0 && (
                  <small className="tw:text-xs tw:text-ui-muted">{request.animals.map(({ name: animal, species }) => [animal, species].filter(Boolean).join(" · ")).join(", ")}</small>
                )}
                <button type="button" className="multi-select-clear tw:inline-flex tw:items-center tw:gap-1 tw:justify-self-start tw:px-0" onClick={() => onOpenRequest(request.id)}>
                  <ExternalLink size={14} aria-hidden="true" /> Abrir processo
                </button>
              </div>
            ))}
          </section>
        )}

        <section className="tw:grid tw:gap-2" aria-label="Histórico">
          <h3 className={sectionTitle}>Histórico</h3>
          <ol className="tw:m-0 tw:grid tw:list-none tw:gap-2 tw:p-0">
            {[...details.events].reverse().map((event) => (
              <li key={event.id} className="tw:grid tw:gap-0.5 tw:text-sm">
                <span className="tw:text-ui-ink">{eventText(event)}</span>
                {event.reason && <span className="tw:text-xs tw:text-ui-muted">Motivo: {event.reason}</span>}
                <time className="tw:text-xs tw:text-ui-muted" dateTime={event.createdAt || undefined}>{formatDateTime(event.createdAt)}</time>
              </li>
            ))}
          </ol>
        </section>
    </>
  );
}

// The right region of a wide screen, which the person may hide to widen the chat.
export function AttendanceDetailsPanel({ onClose, ...props }: AttendanceDetailsProps & { onClose: () => void }) {
  return (
    <aside className="attendance-region attendance-details" aria-label="Detalhes do atendimento">
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:border-b tw:border-solid tw:border-card-border tw:px-4 tw:py-3">
        <h2 className="tw:m-0 tw:text-base tw:font-semibold tw:text-ui-ink">Detalhes</h2>
        <button type="button" className="attendance-icon-button" aria-label="Ocultar detalhes" title="Ocultar detalhes" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="attendance-scroll tw:grid tw:content-start tw:gap-5 tw:p-4">
        <AttendanceDetailsContent {...props} />
      </div>
    </aside>
  );
}
