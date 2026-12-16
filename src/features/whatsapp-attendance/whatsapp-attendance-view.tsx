import { useCallback, useState } from "react";
import { MapPin, MessageCircle } from "lucide-react";
import { AttendanceCloseNoticeReason, AttendanceCloseNoticeStatus, AttendanceStatus } from "../../../shared/whatsapp-attendance-contract.js";
import { api } from "../../api";
import type { ToastNotice } from "../../components/toast-container";
import { useMediaQuery } from "../../components/use-media-query";
import type { AnyRecord } from "../../types";
import type { CardAction } from "./attendance-card";
import { CloseAttendanceDialog, PreviewAttendanceDialog, TransferAttendanceDialog } from "./attendance-dialogs";
import { AttendanceList } from "./attendance-list";
import { AttendancePlaceholder } from "./attendance-placeholder";
import type { AttendanceAction, AttendanceCard, HiddenAttendance } from "./attendance-types";
import { AttendanceWorkspace } from "./attendance-workspace";
import { useAttendanceDesk } from "./use-attendance-desk";

// Up to 900px, the list and chat take turns.
const COMPACT_QUERY = "(max-width: 900px)";
// Keep the details inline only when there is enough room for the sidebar, queue, chat and details together.
const WIDE_QUERY = "(min-width: 1500px)";

const ACTION_DONE: Partial<Record<AttendanceAction, string>> = {
  assign: "Atendimento assumido.",
  transfer: "Atendimento transferido.",
  reopen: "Atendimento reaberto.",
};

type Dialog = { kind: "transfer" | "close" | "preview"; card: AttendanceCard } | null;

interface DeskProps {
  municipalityId: string;
  userId: string;
  showToast: (notice: ToastNotice) => void;
  openRequest?: (request: AnyRecord) => void;
}

function AttendanceDesk({ municipalityId, userId, showToast, openRequest }: DeskProps) {
  const desk = useAttendanceDesk(municipalityId);
  const compact = useMediaQuery(COMPACT_QUERY);
  const wide = useMediaQuery(WIDE_QUERY);
  const [selectedId, setSelectedId] = useState("");
  const [showChat, setShowChat] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(wide);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);
  const { applyCard } = desk;

  const onCardChange = useCallback((card: AttendanceCard | HiddenAttendance) => {
    applyCard(card);
    if ("visible" in card) setSelectedId((current) => (current === card.id ? "" : current));
  }, [applyCard]);

  function openChat(id: string) {
    setSelectedId(id);
    setShowChat(true);
  }

  async function run(card: AttendanceCard, action: AttendanceAction, body: Record<string, unknown> = {}) {
    setBusyId(card.id);
    try {
      const result = await api.runWhatsappAttendanceAction(municipalityId, card.id, action, body);
      onCardChange(result.card);
      setDialog(null);
      if (action === "close") {
        if (result.closeNotice?.status === AttendanceCloseNoticeStatus.SENT) {
          showToast({ title: "Atendimento encerrado.", detail: "Aviso enviado ao cidadão pelo WhatsApp.", tone: "success" });
        } else if (result.closeNotice?.reason === AttendanceCloseNoticeReason.DISABLED) {
          showToast({ title: "Atendimento encerrado.", detail: "Aviso desativado ou sem autorização de envio.", tone: "success" });
        } else if (result.closeNotice?.status === AttendanceCloseNoticeStatus.NOT_SENT) {
          const detail = result.closeNotice.reason === AttendanceCloseNoticeReason.WINDOW_CLOSED_NO_TEMPLATE
            ? "A janela de 24 horas fechou. Ative um modelo aprovado de aviso de encerramento nas configurações do WhatsApp."
            : result.closeNotice.reason === AttendanceCloseNoticeReason.QUOTA_UNAVAILABLE
              ? "A cota de mensagens WhatsApp está indisponível."
              : "O WhatsApp do município não está configurado. O cidadão não recebeu o aviso.";
          showToast({ title: "Atendimento encerrado; aviso não enviado.", detail, tone: "warning" });
        } else {
          showToast({ title: "Atendimento encerrado; não foi possível enviar o aviso.", tone: "warning" });
        }
      } else if (ACTION_DONE[action]) showToast({ title: ACTION_DONE[action], tone: "success" });
      if (action === "assign") openChat(card.id);
      if (card.id === selectedId) setRefreshToken((value) => value + 1);
    } catch (error) {
      showToast({ title: error instanceof Error && error.message ? error.message : "Não foi possível concluir a ação.", tone: "warning" });
      void desk.refresh();
    } finally {
      setBusyId("");
    }
  }

  // A closed attendance or one's own opens in the chat; anything else opens only for a look, without taking it.
  function open(card: AttendanceCard) {
    if (card.status === AttendanceStatus.CLOSED || card.assignee?.id === userId) openChat(card.id);
    else setDialog({ kind: "preview", card });
  }

  function act(action: CardAction, card: AttendanceCard) {
    if (action === "assign") void run(card, "assign");
    else setDialog({ kind: action, card });
  }

  async function openProcess(requestId: string) {
    try {
      openRequest?.(await api.getRequest(requestId, undefined, municipalityId));
    } catch {
      showToast({ title: "Não foi possível abrir o processo.", tone: "warning" });
    }
  }

  const sectors = desk.meta?.sectors ?? [];
  const people = desk.meta?.transferAssignees ?? [];
  const listVisible = !compact || !showChat || !selectedId;
  const chatVisible = !compact || (showChat && Boolean(selectedId));
  return (
    <div className={`attendance-desk${wide && detailsOpen && selectedId ? " has-details" : ""}${compact ? " is-compact" : ""}`}>
      {listVisible && <AttendanceList desk={desk} selectedId={selectedId} busyId={busyId} onOpen={open} onAction={act} />}
      {chatVisible && (selectedId ? (
        <AttendanceWorkspace
          key={selectedId}
          municipalityId={municipalityId}
          attendanceId={selectedId}
          refreshToken={refreshToken}
          draft={drafts[selectedId] || ""}
          onDraft={(text) => setDrafts((current) => ({ ...current, [selectedId]: text }))}
          inlineDetails={wide}
          detailsOpen={detailsOpen}
          onToggleDetails={setDetailsOpen}
          busy={busyId === selectedId}
          onBack={compact ? () => setShowChat(false) : undefined}
          onCardChange={onCardChange}
          onReopen={(card) => void run(card, "reopen")}
          onOpenRequest={(requestId) => void openProcess(requestId)}
          showToast={showToast}
        />
      ) : (
        <section className="attendance-region attendance-empty-chat" aria-label="Conversa">
          <AttendancePlaceholder icon={MessageCircle} title="Nenhuma conversa aberta"
            description="Selecione um atendimento na fila para visualizar a conversa." />
        </section>
      ))}
      {dialog?.kind === "transfer" && (
        <TransferAttendanceDialog card={dialog.card} sectors={sectors} people={people} busy={busyId === dialog.card.id}
          onClose={() => setDialog(null)} onConfirm={(target) => void run(dialog.card, "transfer", target)} />
      )}
      {dialog?.kind === "close" && (
        <CloseAttendanceDialog card={dialog.card} busy={busyId === dialog.card.id} onClose={() => setDialog(null)} onConfirm={() => void run(dialog.card, "close")} />
      )}
      {dialog?.kind === "preview" && <PreviewAttendanceDialog municipalityId={municipalityId} card={dialog.card} onClose={() => setDialog(null)} />}
    </div>
  );
}

// The WhatsApp service desk of the municipality chosen in the system.
export function WhatsappAttendanceView({ selectedMunicipalityId, currentUser, showToast, openRequest }: AnyRecord) {
  if (!selectedMunicipalityId) {
    return (
      <div className="attendance-desk is-compact">
        <section className="attendance-region attendance-empty-chat" aria-label="Atendimento WhatsApp">
          <AttendancePlaceholder icon={MapPin} title="Escolha um município"
            description="Selecione o município no topo da página para abrir a fila de atendimento." />
        </section>
      </div>
    );
  }
  return <AttendanceDesk key={selectedMunicipalityId} municipalityId={selectedMunicipalityId} userId={String(currentUser?.id || "")} showToast={showToast} openRequest={openRequest} />;
}
