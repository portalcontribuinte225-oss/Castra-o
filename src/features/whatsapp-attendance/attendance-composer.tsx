import { useRef, useState } from "react";
import { Paperclip, Send, X } from "lucide-react";
import {
  ATTENDANCE_ATTACHMENT_MAX_BYTES, ATTENDANCE_ATTACHMENT_TYPES, ATTENDANCE_TEXT_MAX_LENGTH, AttendanceStatus,
} from "../../../shared/whatsapp-attendance-contract.js";
import { Button } from "../../components/button";
import { configTextareaStyle } from "../../components/ui";
import type { AttendanceAttachment, AttendanceDetails } from "./attendance-types";

const ACCEPTED_TYPES = Object.keys(ATTENDANCE_ATTACHMENT_TYPES);

function readFile(file: File): Promise<AttendanceAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ filename: file.name, mimeType: file.type, data: String(reader.result) });
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

// Enter sends; Shift+Enter breaks the line, and Enter while a keyboard is still composing a character does nothing.
export function sendsOnEnter({ key, shiftKey, isComposing }: { key: string; shiftKey: boolean; isComposing: boolean }) {
  return key === "Enter" && !shiftKey && !isComposing;
}

// Why the person cannot write here, in the words the composer shows.
export function composerLock(details: AttendanceDetails) {
  if (details.status === AttendanceStatus.CLOSED) return "Atendimento encerrado. Reabra nos detalhes para continuar.";
  if (!details.can.reply && details.assignee) return `Atendimento com ${details.assignee.name || "outra pessoa"}.`;
  if (!details.can.reply) return "Assuma o atendimento para responder.";
  return "";
}

interface AttendanceComposerProps {
  details: AttendanceDetails;
  draft: string;
  onDraft: (text: string) => void;
  onSend: (text: string, attachment?: AttendanceAttachment) => Promise<boolean>;
  onResume: () => Promise<boolean>;
}

// The single composer of the chat: text, a file and send. Enter sends and Shift+Enter breaks the line. Outside the service window
// only the approved template to resume the conversation can go.
export function AttendanceComposer({ details, draft, onDraft, onSend, onResume }: AttendanceComposerProps) {
  const [attachment, setAttachment] = useState<AttendanceAttachment | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const lock = composerLock(details);

  if (lock) return <p className="attendance-composer form-hint" role="status">{lock}</p>;
  if (!details.window.open) {
    const resume = details.can.sendTemplate && details.resumeTemplateReady;
    return (
      <div className="attendance-composer tw:grid tw:gap-2">
        <p className="form-hint tw:m-0">A janela de 24 horas fechou: o WhatsApp só aceita o modelo aprovado para retomar a conversa.</p>
        {resume ? (
          <Button className="tw:justify-self-start" disabled={sending} onClick={async () => {
            setSending(true);
            await onResume();
            setSending(false);
          }}>{sending ? "Enviando..." : "Enviar modelo para retomar"}</Button>
        ) : (
          <p className="form-hint tw:m-0">{details.can.sendTemplate
            ? "O modelo \"Retomar atendimento\" ainda não está aprovado e ativo na tela de modelos do WhatsApp."
            : "Você não tem permissão para enviar o modelo para retomar a conversa."}</p>
        )}
      </div>
    );
  }

  async function chooseFile(file: File | undefined) {
    setNotice("");
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) return setNotice("Envie uma imagem JPG ou PNG, ou um PDF.");
    if (file.size > ATTENDANCE_ATTACHMENT_MAX_BYTES) return setNotice("Envie um arquivo de até 5 MB.");
    setAttachment(await readFile(file));
  }

  async function send() {
    const text = draft.trim();
    if (sending || (!text && !attachment)) return;
    setSending(true);
    const sent = await onSend(text, attachment ?? undefined);
    setSending(false);
    if (sent) {
      onDraft("");
      setAttachment(null);
    }
  }

  return (
    <div className="attendance-composer tw:grid tw:gap-2">
      {notice && <p className="form-error tw:m-0" role="alert">{notice}</p>}
      {attachment && (
        <span className="tw:inline-flex tw:items-center tw:gap-2 tw:justify-self-start tw:rounded-full tw:bg-card-page tw:px-3 tw:py-1 tw:text-sm">
          <Paperclip size={14} aria-hidden="true" />
          <span className="tw:max-w-[16rem] tw:truncate">{attachment.filename}</span>
          <button type="button" className="attendance-icon-button" aria-label="Tirar o arquivo" title="Tirar o arquivo" onClick={() => setAttachment(null)}>
            <X size={14} aria-hidden="true" />
          </button>
        </span>
      )}
      <div className="tw:flex tw:items-end tw:gap-2">
        <input ref={fileInput} type="file" className="tw:sr-only" tabIndex={-1} accept={ACCEPTED_TYPES.join(",")}
          onChange={(event) => { void chooseFile(event.target.files?.[0]); event.target.value = ""; }} />
        <button type="button" className="attendance-icon-button tw:h-10 tw:w-10" aria-label="Anexar arquivo" title="Anexar imagem ou PDF" disabled={sending} onClick={() => fileInput.current?.click()}>
          <Paperclip size={18} aria-hidden="true" />
        </button>
        <textarea
          className={`${configTextareaStyle} tw:max-h-40 tw:min-h-10 tw:flex-1 tw:resize-none tw:py-2`}
          rows={1}
          aria-label="Mensagem"
          placeholder={attachment ? "Legenda (opcional)" : "Escreva sua mensagem"}
          maxLength={ATTENDANCE_TEXT_MAX_LENGTH}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (!sendsOnEnter({ key: event.key, shiftKey: event.shiftKey, isComposing: event.nativeEvent.isComposing })) return;
            event.preventDefault();
            void send();
          }}
        />
        <Button className="tw:w-10 tw:shrink-0 tw:px-0" aria-label="Enviar" title="Enviar" disabled={sending || (!draft.trim() && !attachment)} onClick={() => void send()}>
          <Send size={16} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
