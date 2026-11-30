import { useEffect, useState } from "react";
import { ATTENDANCE_TRANSFER_REASON_MAX_LENGTH } from "../../../shared/whatsapp-attendance-contract.js";
import { api } from "../../api";
import { Button } from "../../components/button";
import { configTextareaStyle } from "../../components/ui";
import { ProcessDialog } from "../process-modal/process-dialog";
import { TRIAGE_LABEL, attendancePlaceLabel, attendanceStatusLabels } from "./attendance-format";
import { AttendanceMessages } from "./attendance-messages";
import type { AttendanceCard, AttendanceMessage, DeskPage } from "./attendance-types";

// The value of the triage queue in the sector select: a sector id is never empty.
const TRIAGE = "";

interface TransferDialogProps {
  card: AttendanceCard;
  sectors: DeskPage["sectors"];
  people: DeskPage["transferAssignees"];
  busy: boolean;
  onConfirm: (target: { sectorId: string | null; assigneeId: string | null; reason: string }) => void;
  onClose: () => void;
}

// Where the attendance goes: a sector or the triage queue, and a person of that sector or the queue of the sector. The reason is
// kept only in the internal history.
export function TransferAttendanceDialog({ card, sectors, people, busy, onConfirm, onClose }: TransferDialogProps) {
  const [sectorId, setSectorId] = useState(card.sector?.id ?? TRIAGE);
  const [assigneeId, setAssigneeId] = useState("");
  const [reason, setReason] = useState("");
  const candidates = people.filter((person) => sectorId === TRIAGE || person.sectorIds.includes(sectorId));
  const unchanged = sectorId === (card.sector?.id ?? TRIAGE) && assigneeId === (card.assignee?.id ?? "");
  return (
    <ProcessDialog
      title="Transferir atendimento"
      onClose={onClose}
      busy={busy}
      actions={<>
        <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button disabled={busy || unchanged} onClick={() => onConfirm({ sectorId: sectorId || null, assigneeId: assigneeId || null, reason: reason.trim() })}>
          {busy ? "Transferindo..." : "Transferir"}
        </Button>
      </>}
    >
      <p className="prm-dialog-description">Conversa de {card.contact.name || "contato sem nome"}. Não é preciso assumir antes de transferir.</p>
      <label className="prm-field">
        <span>Setor de destino</span>
        <select data-dialog-initial-focus="" value={sectorId} disabled={busy} onChange={(event) => { setSectorId(event.target.value); setAssigneeId(""); }}>
          <option value={TRIAGE}>{TRIAGE_LABEL}</option>
          {sectors.map((sector) => <option key={sector.id} value={sector.id}>{sector.name}</option>)}
        </select>
      </label>
      <label className="prm-field">
        <span>Responsável</span>
        <select value={assigneeId} disabled={busy} onChange={(event) => setAssigneeId(event.target.value)}>
          <option value="">Sem responsável — fila do setor</option>
          {candidates.map((person) => <option key={person.id} value={person.id}>{person.name || "Sem nome"}</option>)}
        </select>
      </label>
      <label className="prm-field">
        <span>Motivo (opcional)</span>
        <textarea className={`${configTextareaStyle} tw:resize-y`} rows={3} value={reason} maxLength={ATTENDANCE_TRANSFER_REASON_MAX_LENGTH}
          disabled={busy} placeholder="Ex.: pedido sobre agendamento" onChange={(event) => setReason(event.target.value)} />
      </label>
      <p className="prm-muted-note">O motivo fica só no histórico interno. O cidadão não recebe mensagem.</p>
    </ProcessDialog>
  );
}

export function CloseAttendanceDialog({ card, busy, onConfirm, onClose }: { card: AttendanceCard; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <ProcessDialog
      title="Encerrar atendimento"
      onClose={onClose}
      busy={busy}
      actions={<>
        <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button data-dialog-initial-focus="" disabled={busy} onClick={onConfirm}>{busy ? "Encerrando..." : "Encerrar"}</Button>
      </>}
    >
      <p className="prm-dialog-description">
        Encerrar o atendimento de {card.contact.name || "contato sem nome"}? Enviaremos um aviso pelo WhatsApp se a janela de atendimento estiver aberta ou houver um modelo aprovado ativo.
        Se ele escrever de novo, um novo atendimento é aberto.
      </p>
    </ProcessDialog>
  );
}

// A read-only look at the conversation: it does not take the attendance, change its sector, person or situation, clear the unread
// count or tell Meta anything was read.
export function PreviewAttendanceDialog({ municipalityId, card, onClose }: { municipalityId: string; card: AttendanceCard; onClose: () => void }) {
  const [messages, setMessages] = useState<AttendanceMessage[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api.listWhatsappAttendanceMessages(municipalityId, card.id, "", { signal: controller.signal })
      .then((page) => setMessages(page.items))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [municipalityId, card.id]);
  return (
    <ProcessDialog title={`Pré-visualizar · ${card.contact.name || "Contato sem nome"}`} onClose={onClose} busy={false} className="attendance-preview-dialog" actions={null}>
      <p className="prm-dialog-description">
        {attendancePlaceLabel(card)} · {attendanceStatusLabels[card.status] || card.status} · {card.assignee?.name || "Sem responsável"}
      </p>
      <div className="attendance-scroll tw:max-h-[60vh] tw:rounded-[var(--ui-radius-md)] tw:bg-card-page tw:p-3">
        {failed && <p className="form-error" role="alert">Não foi possível carregar a conversa.</p>}
        {!failed && !messages && <p className="form-hint" role="status">Carregando a conversa...</p>}
        {messages && !messages.length && <p className="form-hint" role="status">Ainda não há mensagens.</p>}
        {messages && <AttendanceMessages municipalityId={municipalityId} messages={messages} />}
      </div>
    </ProcessDialog>
  );
}
