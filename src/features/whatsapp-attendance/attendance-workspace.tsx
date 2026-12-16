import { useEffect, useRef, useState } from "react";
import { MessageDeliveryStatus } from "../../../shared/whatsapp-attendance-contract.js";
import { api } from "../../api";
import { SidePanel } from "../../components/side-panel";
import type { ToastNotice } from "../../components/toast-container";
import { AttendanceChat } from "./attendance-chat";
import { AttendanceDetailsContent, AttendanceDetailsPanel } from "./attendance-details";
import type { AttendanceAttachment, AttendanceCard, AttendanceMessage, HiddenAttendance, WaitCommand } from "./attendance-types";
import { useAttendanceChat } from "./use-attendance-chat";

interface AttendanceWorkspaceProps {
  municipalityId: string;
  attendanceId: string;
  // Changes after an action on this attendance, so its details come again.
  refreshToken: number;
  draft: string;
  onDraft: (text: string) => void;
  inlineDetails: boolean;
  detailsOpen: boolean;
  onToggleDetails: (open: boolean) => void;
  busy: boolean;
  onBack?: () => void;
  onCardChange: (card: AttendanceCard | HiddenAttendance) => void;
  onReopen: (card: AttendanceCard) => void;
  onOpenRequest: (requestId: string) => void;
  showToast: (notice: ToastNotice) => void;
}

const failure = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

// The open attendance: the chat and, beside it on a wide screen or over it on a narrow one, its details.
export function AttendanceWorkspace({
  municipalityId, attendanceId, refreshToken, draft, onDraft, inlineDetails, detailsOpen, onToggleDetails, busy, onBack, onCardChange,
  onReopen, onOpenRequest, showToast,
}: AttendanceWorkspaceProps) {
  const chat = useAttendanceChat(municipalityId, attendanceId, onCardChange);
  const { details } = chat;
  const [savingDetails, setSavingDetails] = useState(false);
  // Only a new token asks for the details again; the chat refreshes on its own otherwise.
  const refreshDetails = useRef(chat.refreshDetails);
  refreshDetails.current = chat.refreshDetails;

  useEffect(() => {
    if (refreshToken) void refreshDetails.current();
  }, [refreshToken]);

  async function deliver(send: () => Promise<AttendanceMessage>) {
    try {
      const message = await send();
      if (message.status === MessageDeliveryStatus.FAILED) {
        showToast({ title: "A mensagem não foi enviada.", detail: message.error || "Tente de novo em instantes.", tone: "warning" });
      }
      return true;
    } catch (error) {
      showToast({ title: failure(error, "Não foi possível enviar a mensagem."), tone: "warning" });
      return false;
    }
  }

  async function changeDetails(action: "tags" | WaitCommand, data: Record<string, unknown>) {
    if (!details || savingDetails) return;
    setSavingDetails(true);
    try {
      const { card } = await api.runWhatsappAttendanceAction(municipalityId, details.id, action, data);
      onCardChange(card);
      await chat.refreshDetails();
    } catch (error) {
      showToast({ title: failure(error, "Não foi possível atualizar o atendimento."), tone: "warning" });
    } finally {
      setSavingDetails(false);
    }
  }

  const detailsProps = details && {
    details, busy: busy || savingDetails, onReopen: () => onReopen(details), onOpenRequest,
    onTagsChange: (tags: string[]) => void changeDetails("tags", { tags }),
    onWait: (action: WaitCommand) => void changeDetails(action, { cycleId: details.wait?.cycleId }),
  };
  return (
    <>
      <AttendanceChat
        municipalityId={municipalityId}
        chat={chat}
        draft={draft}
        onDraft={onDraft}
        detailsOpen={detailsOpen}
        onToggleDetails={() => onToggleDetails(!detailsOpen)}
        onBack={onBack}
        onSend={(text: string, attachment?: AttendanceAttachment) => deliver(() => chat.sendText(text, attachment))}
        onRetry={(message) => void deliver(() => chat.retry(message.id))}
        onResume={() => deliver(() => chat.sendResumeTemplate())}
      />
      {detailsProps && detailsOpen && inlineDetails && <AttendanceDetailsPanel {...detailsProps} onClose={() => onToggleDetails(false)} />}
      {detailsProps && detailsOpen && !inlineDetails && (
        <SidePanel title="Detalhes do atendimento" closeLabel="Fechar detalhes" onClose={() => onToggleDetails(false)}>
          <AttendanceDetailsContent {...detailsProps} />
        </SidePanel>
      )}
    </>
  );
}
