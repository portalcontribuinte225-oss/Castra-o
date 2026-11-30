import { AlertCircle, Check, CheckCheck, Clock } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { MessageDeliveryStatus, MessageOrigin } from "../../../shared/whatsapp-attendance-contract.js";
import { deliveryStatusLabels, formatMessageTime, messageTypeLabel } from "./attendance-format";
import { AttendanceMedia } from "./attendance-media";
import type { AttendanceMessage } from "./attendance-types";

const STATUS_ICONS: Record<string, LucideIcon> = {
  [MessageDeliveryStatus.PENDING]: Clock,
  [MessageDeliveryStatus.SENT]: Check,
  [MessageDeliveryStatus.DELIVERED]: CheckCheck,
  [MessageDeliveryStatus.READ]: CheckCheck,
  [MessageDeliveryStatus.FAILED]: AlertCircle,
};

function DeliveryStatus({ status }: { status: string | null }) {
  if (!status) return null;
  const Icon = STATUS_ICONS[status];
  const label = deliveryStatusLabels[status] || status;
  return (
    <span className={`attendance-delivery attendance-delivery--${status}`} title={label}>
      {Icon && <Icon size={13} aria-hidden="true" />}
      <span className="tw:sr-only">{label}</span>
    </span>
  );
}

// Who a message came from, as the chat tells it: the citizen, the person who answered, or an automatic notice.
function authorOf(message: AttendanceMessage) {
  if (message.origin === MessageOrigin.NOTIFICATION) return "Aviso automático";
  if (message.origin === MessageOrigin.SYSTEM) return "Mensagem do sistema";
  if (message.origin === MessageOrigin.AGENT) return message.sender?.name || "Equipe";
  return "";
}

interface AttendanceMessagesProps {
  municipalityId: string;
  messages: AttendanceMessage[];
  // Messages that failed may go again only in the chat of the person responsible.
  onRetry?: (message: AttendanceMessage) => void;
}

// The history of the contact in order, with a line where each attendance begins. Received messages on the left, the team's on the
// right, automatic notices apart; every sent message shows its real delivery status.
export function AttendanceMessages({ municipalityId, messages, onRetry }: AttendanceMessagesProps) {
  return (
    <ol className="tw:m-0 tw:grid tw:list-none tw:gap-2 tw:p-0">
      {messages.map((message, index) => {
        const previous = messages[index - 1];
        const startsAttendance = message.attendance && message.attendance.id !== previous?.attendance?.id;
        const outbound = message.direction === "outbound";
        const author = authorOf(message);
        const text = message.text || (message.hasMedia ? "" : messageTypeLabel(message.type));
        return (
          <li key={message.id} className="tw:grid tw:gap-2">
            {startsAttendance && (
              <p className="attendance-divider"><span>Atendimento {message.attendance?.protocol}</span></p>
            )}
            <div className={`attendance-bubble attendance-bubble--${outbound ? "out" : "in"}${message.origin === MessageOrigin.NOTIFICATION ? " is-notice" : ""}`}>
              {author && <span className="tw:text-xs tw:font-semibold tw:text-ui-muted">{author}</span>}
              {message.hasMedia && <AttendanceMedia municipalityId={municipalityId} message={message} />}
              {text && <p className="tw:m-0 tw:whitespace-pre-wrap tw:break-words">{text}</p>}
              <span className="tw:flex tw:items-center tw:justify-end tw:gap-1 tw:text-xs tw:text-ui-muted">
                <time dateTime={message.occurredAt || undefined}>{formatMessageTime(message.occurredAt)}</time>
                {outbound && <DeliveryStatus status={message.status} />}
              </span>
              {message.status === MessageDeliveryStatus.FAILED && (
                <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-xs">
                  <span className="form-error">{message.error || "A mensagem não foi enviada."}</span>
                  {onRetry && message.retryable && (
                    <button type="button" className="multi-select-clear" onClick={() => onRetry(message)}>Tentar de novo</button>
                  )}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
