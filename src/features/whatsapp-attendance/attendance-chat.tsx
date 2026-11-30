import { useLayoutEffect, useRef } from "react";
import { ArrowLeft, Clock, Lock, PanelRightClose, PanelRightOpen } from "lucide-react";
import { TRIAGE_LABEL, formatPhone, initialsOf, windowRemaining } from "./attendance-format";
import { AttendanceComposer } from "./attendance-composer";
import { AttendanceMessages } from "./attendance-messages";
import type { AttendanceAttachment, AttendanceMessage } from "./attendance-types";
import type { useAttendanceChat } from "./use-attendance-chat";

// Near this distance from the end the history follows new messages; farther up, the person is reading and nothing moves.
const STICK_TO_END_PX = 80;
const LOAD_OLDER_AT_PX = 40;

interface AttendanceChatProps {
  municipalityId: string;
  chat: ReturnType<typeof useAttendanceChat>;
  draft: string;
  onDraft: (text: string) => void;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onBack?: () => void;
  onSend: (text: string, attachment?: AttendanceAttachment) => Promise<boolean>;
  onRetry: (message: AttendanceMessage) => void;
  onResume: () => Promise<boolean>;
}

// The main region: a compact header, the history with its own scroll and the composer.
export function AttendanceChat({ municipalityId, chat, draft, onDraft, detailsOpen, onToggleDetails, onBack, onSend, onRetry, onResume }: AttendanceChatProps) {
  const { details, messages, loading, loadingOlder, error, hasOlder } = chat;
  const scroller = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const shape = useRef({ first: "", last: "", height: 0 });

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const first = messages[0]?.id || "";
    const last = messages[messages.length - 1]?.id || "";
    const previous = shape.current;
    if (previous.last && previous.last === last && previous.first !== first) {
      element.scrollTop += element.scrollHeight - previous.height;
    } else if (atEnd.current || !previous.last) {
      element.scrollTop = element.scrollHeight;
    }
    shape.current = { first, last, height: element.scrollHeight };
  }, [messages]);

  function onScroll() {
    const element = scroller.current;
    if (!element) return;
    atEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < STICK_TO_END_PX;
    if (element.scrollTop < LOAD_OLDER_AT_PX && hasOlder && !loadingOlder) void chat.loadOlder();
  }

  if (loading && !details) return <section className="attendance-region attendance-chat"><p className="form-hint tw:p-4" role="status">Abrindo o atendimento...</p></section>;
  if (!details) return <section className="attendance-region attendance-chat"><p className="form-error tw:p-4" role="alert">{error || "Atendimento indisponível."}</p></section>;

  const name = details.contact.name || "Contato sem nome";
  const remaining = windowRemaining(details.window.expiresAt);
  const DetailsIcon = detailsOpen ? PanelRightClose : PanelRightOpen;
  return (
    <section className="attendance-region attendance-chat" aria-label={`Conversa com ${name}`}>
      <header className="tw:flex tw:items-center tw:gap-3 tw:border-b tw:border-solid tw:border-card-border tw:px-3 tw:py-2">
        {onBack && (
          <button type="button" className="attendance-icon-button tw:h-9 tw:w-9" aria-label="Voltar para a lista" title="Voltar" onClick={onBack}>
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
        )}
        <span className="attendance-avatar" aria-hidden="true">{initialsOf(name)}</span>
        <div className="tw:grid tw:min-w-0 tw:flex-1">
          <h2 className="tw:m-0 tw:truncate tw:text-base tw:font-semibold tw:text-ui-ink">{name}</h2>
          <small className="tw:truncate tw:text-xs tw:text-ui-muted">
            {formatPhone(details.contact.phone)} · {details.sector?.name || TRIAGE_LABEL} · Protocolo {details.protocol}
          </small>
        </div>
        <span className={`attendance-window${remaining.open ? "" : " is-closed"}`} title={remaining.open ? "Tempo restante da janela de 24 horas do WhatsApp" : "Fora da janela de 24 horas: só o modelo aprovado"}>
          {remaining.open ? <Clock size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
          {remaining.text}
        </span>
        <button type="button" className="attendance-icon-button tw:h-9 tw:w-9" aria-label={detailsOpen ? "Ocultar detalhes" : "Mostrar detalhes"} aria-expanded={detailsOpen} title={detailsOpen ? "Ocultar detalhes" : "Mostrar detalhes"} onClick={onToggleDetails}>
          <DetailsIcon size={18} aria-hidden="true" />
        </button>
      </header>
      <div ref={scroller} className="attendance-scroll tw:grid tw:content-start tw:gap-2 tw:px-4 tw:py-3" onScroll={onScroll} aria-busy={loadingOlder}>
        {loadingOlder && <p className="form-hint tw:text-center" role="status">Carregando mensagens anteriores...</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {!messages.length && <p className="form-hint" role="status">Ainda não há mensagens.</p>}
        <AttendanceMessages municipalityId={municipalityId} messages={messages} onRetry={details.can.reply && details.window.open ? onRetry : undefined} />
      </div>
      <AttendanceComposer details={details} draft={draft} onDraft={onDraft} onSend={onSend} onResume={onResume} />
    </section>
  );
}
