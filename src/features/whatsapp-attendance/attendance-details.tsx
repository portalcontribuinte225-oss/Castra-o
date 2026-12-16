import { WaitAction } from "../../../shared/attendance-automation-contract.js";
import type { ReactNode } from "react";
import { ExternalLink, FolderOpen, History, RotateCcw, UserRound, X } from "lucide-react";
import { Button } from "../../components/button";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { sectorColorTokens } from "../teams/sector-color";
import { attendancePlaceLabel, attendanceStatusLabels, eventText, formatDateTime, formatPhone, initialsOf } from "./attendance-format";
import { AttendanceTagList } from "./attendance-tags";
import type { AttendanceDetails as Details, WaitCommand } from "./attendance-types";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="attendance-detail-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface AttendanceDetailsProps {
  details: Details;
  busy: boolean;
  onWait?: (action: WaitCommand) => void;
  onReopen: () => void;
  onOpenRequest: (requestId: string) => void;
  onTagsChange: (tags: string[]) => void;
}

// The tags of the attendance. Who may change them chooses among the current START options; a tag of an option renamed or removed
// later stays on the list until someone takes it off.
function TagsField({ details, onTagsChange }: Pick<AttendanceDetailsProps, "details" | "onTagsChange">) {
  if (!details.can.tag) {
    return details.tags.length ? <AttendanceTagList tags={details.tags} /> : <span className="tw:text-sm tw:text-ui-muted">Sem etiquetas</span>;
  }
  const names = [...details.tagOptions, ...details.tags.filter((tag) => !details.tagOptions.includes(tag))];
  return (
    <MultiSelectDropdown
      label="Etiquetas"
      placeholder="Sem etiquetas"
      items={names.map((name) => ({ id: name, label: name }))}
      selectedIds={details.tags}
      emptyText="Nenhuma opção no menu do WhatsApp."
      onChange={onTagsChange}
    />
  );
}

// The details: contact, sector, person and situation, the way back for a closed attendance, the requests and animals linked
// through WhatsApp (for who may see them) and the administrative history. The actions of the card are not repeated here.
export function AttendanceDetailsContent({ details, busy, onReopen, onOpenRequest, onTagsChange, onWait }: AttendanceDetailsProps) {
  const name = details.contact.name || "Contato sem nome";
  const dot = sectorColorTokens(details.sector?.color ?? null).accent;
  return (
    <div className="attendance-detail-content">
      <section className="attendance-detail-contact">
        <span className="attendance-avatar" aria-hidden="true">{initialsOf(name)}</span>
        <div className="tw:grid tw:min-w-0">
          <strong className="tw:truncate tw:text-sm tw:text-ui-ink" title={name}>{name}</strong>
          <small className="tw:text-xs tw:text-ui-muted">{formatPhone(details.contact.phone)}</small>
        </div>
      </section>

      <section className="attendance-detail-section" aria-label="Atendimento">
        <h3><UserRound size={15} aria-hidden="true" /> Atendimento</h3>
        <dl>
          <Field label="Protocolo">{details.protocol}</Field>
          <Field label="Setor">
            <span className="attendance-detail-sector">
              <span style={{ backgroundColor: dot }} aria-hidden="true" />
              {attendancePlaceLabel(details)}
            </span>
          </Field>
          <Field label="Responsável">{details.assignee?.name || "Sem responsável"}</Field>
          <Field label="Situação">
            <span className={`attendance-status attendance-status--${details.status}`}>{attendanceStatusLabels[details.status] || details.status}</span>
          </Field>
          <Field label="Aberto em">{formatDateTime(details.openedAt)}</Field>
          {details.closedAt && <Field label="Encerrado em">{formatDateTime(details.closedAt)}</Field>}
        </dl>
        <div className="tw:grid tw:gap-1.5" role="group" aria-label="Etiquetas">
          <span className="tw:text-xs tw:text-ui-muted">Etiquetas</span>
          <TagsField details={details} onTagsChange={onTagsChange} />
        </div>
        {details.can.reply && onWait && details.wait && (details.wait.enabled || details.wait.cycleId) && (
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            {!details.wait.cycleId
              ? <Button variant="outline" disabled={busy} onClick={() => onWait(WaitAction.START)}>Aguardar cidadão</Button>
              : <>
                {details.wait.paused && <span className="form-hint">Contagem pausada</span>}
                {(details.wait.allowPause || details.wait.paused) && (
                  <Button variant="outline" disabled={busy} onClick={() => onWait(details.wait.paused ? WaitAction.RESUME : WaitAction.PAUSE)}>
                    {details.wait.paused ? "Retomar prazo" : "Pausar prazo"}
                  </Button>
                )}
                <Button variant="outline" disabled={busy} onClick={() => onWait(WaitAction.CANCEL)}>Voltar ao atendimento</Button>
              </>}
          </div>
        )}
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
        <section className="attendance-detail-section" aria-label="Solicitações e animais">
          <h3><FolderOpen size={15} aria-hidden="true" /> Solicitações e animais</h3>
          {!details.requests.length && <p className="form-hint tw:m-0">Nenhuma solicitação feita por este WhatsApp.</p>}
          {details.requests.map((request) => (
            <div key={request.id} className="attendance-detail-request">
              <strong>Protocolo {request.protocol}</strong>
              {request.animals.length > 0 && (
                <small>{request.animals.map(({ name: animal, species }) => [animal, species].filter(Boolean).join(" · ")).join(", ")}</small>
              )}
              <button type="button" className="multi-select-clear tw:inline-flex tw:items-center tw:gap-1" onClick={() => onOpenRequest(request.id)}>
                <ExternalLink size={14} aria-hidden="true" /> Abrir processo
              </button>
            </div>
          ))}
        </section>
      )}

      {details.events.length > 0 && (
        <section className="attendance-detail-section" aria-label="Histórico">
          <h3><History size={15} aria-hidden="true" /> Histórico</h3>
          <ol className="attendance-detail-timeline">
            {[...details.events].reverse().map((event) => (
              <li key={event.id}>
                <span className="tw:text-ui-ink">{eventText(event)}</span>
                {event.reason && <span className="tw:text-xs tw:text-ui-muted">Motivo: {event.reason}</span>}
                <time className="tw:text-xs tw:text-ui-muted" dateTime={event.createdAt || undefined}>{formatDateTime(event.createdAt)}</time>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

// The right region of a wide screen, which the person may hide to widen the chat.
export function AttendanceDetailsPanel({ onClose, ...props }: AttendanceDetailsProps & { onClose: () => void }) {
  return (
    <aside className="attendance-region attendance-details" aria-label="Detalhes do atendimento">
      <header className="attendance-detail-header">
        <h2>Detalhes do atendimento</h2>
        <Button variant="icon" type="button" aria-label="Ocultar detalhes" title="Ocultar detalhes" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </header>
      <div className="attendance-scroll">
        <AttendanceDetailsContent {...props} />
      </div>
    </aside>
  );
}
