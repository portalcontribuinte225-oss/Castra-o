import { useId } from "react";
import { PublicRequestEvent } from "../../../shared/request-access-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { RequestDocumentStageLabel } from "../../../shared/document-reuse-contract.js";
import { RequestHistoryCategory } from "../../../shared/request-history-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { Input } from "../../components/input";
import { ProcessHistoryTimeline } from "../process-modal/process-history-tab";
import type { ProcessHistoryEvent } from "../process-modal/process-history";
import type { PublicRequestStatus } from "./access-types";
import { usePublicRequestStatus } from "./use-public-request-status";

const statusLabels: Record<PublicRequestStatus["status"], string> = {
  [RequestStatus.NEW]: "Recebido",
  [RequestStatus.SCHEDULED]: "Agendado",
  [RequestStatus.COMPLETED]: "Concluído",
  [RequestStatus.CANCELLED]: "Encerrado",
  [RequestStatus.REJECTED]: "Indeferida",
};

const eventPresentation: Record<PublicRequestStatus["events"][number]["type"], Omit<ProcessHistoryEvent, "at" | "actor">> = {
  [PublicRequestEvent.RECEIVED]: { kind: "start", label: "Pedido recebido" },
  [PublicRequestEvent.SCHEDULE_CONFIRMED]: { kind: "event", label: "Agendamento confirmado", category: RequestHistoryCategory.SCHEDULE },
  [PublicRequestEvent.DATE_CHANGED]: { kind: "event", label: "Data alterada", category: RequestHistoryCategory.SCHEDULE },
  [PublicRequestEvent.COMPLETED]: { kind: "end", label: "Concluído" },
  [PublicRequestEvent.CLOSED]: { kind: "end", label: "Encerrado" },
  [PublicRequestEvent.REJECTED]: { kind: "end", label: "Solicitação indeferida" },
  [PublicRequestEvent.DOCUMENTS_REVIEWED]: { kind: "event", label: "Documentos analisados", category: RequestHistoryCategory.DOCUMENTS },
  [PublicRequestEvent.DOCUMENT_REPLACED]: { kind: "event", label: "Documento corrigido enviado", category: RequestHistoryCategory.DOCUMENTS },
};

interface PublicRequestTrackingProps {
  municipalityId: string;
  municipalityName?: string;
  initialProtocol: string;
  onLogin: () => void;
}

export function PublicRequestTracking({ municipalityId, municipalityName, initialProtocol, onLogin }: PublicRequestTrackingProps) {
  const tracking = usePublicRequestStatus(municipalityId, initialProtocol);
  const errorId = useId();
  const events = tracking.result?.events.map(({ type, date }) => ({ ...eventPresentation[type], at: date, actor: null }));
  const documentLabel = tracking.result?.documentStage ? RequestDocumentStageLabel[tracking.result.documentStage] : "";

  return <section className="tw:grid tw:gap-4">
    {municipalityId ? <p className="tw:m-0">Município: <strong>{municipalityName}</strong></p>
      : <p className="tw:m-0" role="status">Selecione o município na página para acompanhar sua solicitação.</p>}
    <form className="tw:grid tw:gap-3" aria-label="Consultar pelo protocolo" aria-busy={tracking.loading} onSubmit={(event) => {
      event.preventDefault();
      void tracking.consult();
    }}>
      <label className="tw:grid tw:gap-1.5 tw:text-sm tw:font-medium">
        <span>Número do protocolo</span>
        <Input value={tracking.protocol} onChange={(event) => tracking.changeProtocol(event.target.value)}
          autoComplete="off" maxLength={32} placeholder="000001/2026" required disabled={!municipalityId}
          aria-describedby={tracking.error ? errorId : undefined} />
      </label>
      {tracking.error && <p id={errorId} className="form-error" role="alert">{tracking.error}</p>}
      <div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button type="submit" disabled={!municipalityId || !tracking.protocol.trim() || tracking.loading}>
          {tracking.loading ? "Consultando..." : "Consultar"}
        </Button>
        <Button variant="outline" onClick={onLogin}>Acessar minha área</Button>
      </div>
    </form>
    {tracking.result && <Card as="section" className="tw:grid tw:gap-3 tw:p-4">
      <h3 className="tw:m-0" role="status">Solicitação #{tracking.result.protocol} · {documentLabel || statusLabels[tracking.result.status]}</h3>
      {tracking.result.appointment && <AppointmentSummary appointment={tracking.result.appointment} />}
      {events?.length ? <ProcessHistoryTimeline events={events} dateOnly /> : null}
    </Card>}
  </section>;
}
import { AppointmentSummary } from "../schedule-picker/appointment-summary";
