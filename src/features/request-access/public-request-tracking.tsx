import { useId, useState } from "react";
import type { FormEvent } from "react";
import { PublicRequestEvent } from "../../../shared/request-access-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { RequestDocumentStageLabel } from "../../../shared/document-reuse-contract.js";
import { RequestHistoryCategory } from "../../../shared/request-history-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { Input } from "../../components/input";
import { formatCpf, isValidCpf, onlyDigits } from "../../utils";
import { ProcessHistoryTimeline } from "../process-modal/process-history-tab";
import type { ProcessHistoryEvent } from "../process-modal/process-history";
import { AppointmentSummary } from "../schedule-picker/appointment-summary";
import type { PublicRequestStatus } from "./access-types";
import { usePublicRequestStatus } from "./use-public-request-status";

enum TrackingMode { PROTOCOL = "protocol", CPF = "cpf" }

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
  onLogin: (cpf?: string) => void;
}

export function PublicRequestTracking({ municipalityId, municipalityName, initialProtocol, onLogin }: PublicRequestTrackingProps) {
  const tracking = usePublicRequestStatus(municipalityId, initialProtocol);
  const [mode, setMode] = useState(TrackingMode.PROTOCOL);
  const [cpf, setCpf] = useState("");
  const [cpfError, setCpfError] = useState("");
  const errorId = useId();
  const byCpf = mode === TrackingMode.CPF;
  const value = byCpf ? formatCpf(cpf) : tracking.protocol;
  const error = byCpf ? cpfError : tracking.error;
  const loading = !byCpf && tracking.loading;
  const events = tracking.result?.events.map(({ type, date }) => ({ ...eventPresentation[type], at: date, actor: null }));
  const documentLabel = tracking.result?.documentStage ? RequestDocumentStageLabel[tracking.result.documentStage] : "";

  function changeMode(next: TrackingMode) {
    if (next === mode) return;
    tracking.clearLookup();
    setCpfError("");
    setMode(next);
  }

  function changeValue(next: string) {
    if (byCpf) {
      setCpf(onlyDigits(next).slice(0, 11));
      setCpfError("");
    } else {
      tracking.changeProtocol(next);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!municipalityId || loading) return;
    if (!byCpf) {
      void tracking.consult();
    } else if (isValidCpf(cpf)) {
      onLogin(cpf);
    } else {
      setCpfError("Informe um CPF válido.");
    }
  }

  return <section className="tw:grid tw:gap-4">
    {municipalityId ? <p className="tw:m-0">Município: <strong>{municipalityName}</strong></p>
      : <p className="tw:m-0" role="status">Selecione o município na página para acompanhar sua solicitação.</p>}
    <form className="tw:grid tw:gap-3" aria-label={byCpf ? "Consultar por CPF" : "Consultar pelo protocolo"} aria-busy={loading} onSubmit={submit}>
      <div className="tw:flex tw:flex-wrap tw:gap-2" role="group" aria-label="Forma de consulta">
        <Button variant={byCpf ? "outline" : "primary"} aria-pressed={!byCpf} onClick={() => changeMode(TrackingMode.PROTOCOL)}>Por protocolo</Button>
        <Button variant={byCpf ? "primary" : "outline"} aria-pressed={byCpf} onClick={() => changeMode(TrackingMode.CPF)}>Por CPF</Button>
      </div>
      <label className="tw:grid tw:gap-1.5 tw:text-sm tw:font-medium">
        <span>{byCpf ? "CPF do tutor" : "Número do protocolo"}</span>
        <Input value={value} onChange={(event) => changeValue(event.target.value)} inputMode={byCpf ? "numeric" : undefined}
          autoComplete="off" maxLength={byCpf ? 14 : 32} placeholder={byCpf ? "000.000.000-00" : "000001/2026"}
          required disabled={!municipalityId} aria-invalid={Boolean(cpfError) || undefined} aria-describedby={error ? errorId : undefined} />
      </label>
      {byCpf && <small className="tw:text-ui-muted">Confirme sua identidade para ver suas solicitações.</small>}
      {error && <p id={errorId} className="form-error" role="alert">{error}</p>}
      <div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button type="submit" disabled={!municipalityId || !value.trim() || loading}>
          {loading ? "Consultando..." : "Consultar"}
        </Button>
        {!byCpf && <Button variant="outline" onClick={() => onLogin()}>Acessar minha área</Button>}
      </div>
    </form>
    {!byCpf && tracking.result && <Card as="section" className="tw:grid tw:gap-3 tw:p-4">
      <h3 className="tw:m-0" role="status">Solicitação #{tracking.result.protocol} · {documentLabel || statusLabels[tracking.result.status]}</h3>
      {tracking.result.appointment && <AppointmentSummary appointment={tracking.result.appointment} />}
      {events?.length ? <ProcessHistoryTimeline events={events} dateOnly /> : null}
    </Card>}
  </section>;
}
