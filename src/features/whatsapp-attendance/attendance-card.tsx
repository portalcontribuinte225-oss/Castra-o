import { ArrowLeftRight, CircleCheck, Eye, UserCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AttendanceStatus } from "../../../shared/whatsapp-attendance-contract.js";
import { SectorStrip } from "../teams/sector-strip";
import { TRIAGE_LABEL, attendanceStatusLabels, formatCardTime, initialsOf, previewText } from "./attendance-format";
import type { AttendanceCard as Card } from "./attendance-types";

export type CardAction = "assign" | "transfer" | "preview" | "close";

interface ActionButton {
  action: CardAction;
  label: string;
  icon: LucideIcon;
  available: boolean;
  unavailable: string;
}

function actionsOf(card: Card): ActionButton[] {
  const closed = card.status === AttendanceStatus.CLOSED;
  const unavailable = closed ? "o atendimento está encerrado" : "indisponível para você neste atendimento";
  return [
    { action: "assign", label: "Assumir", icon: UserCheck, available: card.can.assign, unavailable },
    { action: "transfer", label: "Transferir", icon: ArrowLeftRight, available: card.can.transfer, unavailable },
    { action: "preview", label: "Pré-visualizar", icon: Eye, available: true, unavailable: "" },
    { action: "close", label: "Encerrar", icon: CircleCheck, available: card.can.close, unavailable },
  ];
}

interface AttendanceCardProps {
  card: Card;
  selected: boolean;
  busy: boolean;
  onOpen: (card: Card) => void;
  onAction: (action: CardAction, card: Card) => void;
}

// One attendance of the queue: the sector strip on the left edge, the contact and the last message, the situation, and the four
// actions of the card. The actions live only here, never in the chat or in the details.
export function AttendanceCard({ card, selected, busy, onOpen, onAction }: AttendanceCardProps) {
  const name = card.contact.name || "Contato sem nome";
  const sector = card.sector?.name || TRIAGE_LABEL;
  const status = attendanceStatusLabels[card.status] || card.status;
  return (
    <article className={`attendance-card${selected ? " is-selected" : ""}`} aria-busy={busy}>
      <SectorStrip name={sector} color={card.sector?.color ?? null} className="tw:self-stretch" />
      <div className="tw:grid tw:min-w-0 tw:flex-1 tw:gap-1.5 tw:py-2.5 tw:pl-2.5 tw:pr-3">
        <button
          type="button"
          className="attendance-card-open"
          aria-current={selected || undefined}
          aria-label={`${name}, ${sector}, ${status}${card.unreadCount ? `, ${card.unreadCount} não lidas` : ""}`}
          onClick={() => onOpen(card)}
        >
          <span className="attendance-avatar" aria-hidden="true">{initialsOf(name)}</span>
          <span className="tw:grid tw:min-w-0 tw:flex-1 tw:gap-0.5">
            <span className="tw:flex tw:items-baseline tw:gap-2">
              <strong className="tw:min-w-0 tw:flex-1 tw:truncate tw:text-sm tw:font-semibold tw:text-ui-ink">{name}</strong>
              <small className="tw:shrink-0 tw:text-xs tw:text-ui-muted">{formatCardTime(card.lastMessageAt)}</small>
            </span>
            <span className="tw:flex tw:items-center tw:gap-2">
              <span className="tw:min-w-0 tw:flex-1 tw:truncate tw:text-[length:var(--type-size-label)] tw:text-ui-muted">{previewText(card.preview)}</span>
              {card.unreadCount > 0 && <span className="attendance-unread" aria-hidden="true">{card.unreadCount}</span>}
            </span>
          </span>
        </button>
        <div className="tw:flex tw:items-center tw:gap-2">
          <span className={`attendance-status attendance-status--${card.status}`}>{status}</span>
          <span className="tw:ml-auto tw:flex tw:items-center tw:gap-0.5">
            {actionsOf(card).map(({ action, label, icon: Icon, available, unavailable }) => (
              <button
                key={action}
                type="button"
                className="attendance-icon-button"
                aria-label={`${label} atendimento de ${name}`}
                aria-disabled={!available || busy || undefined}
                title={available ? label : `${label}: ${unavailable}`}
                onClick={() => { if (available && !busy) onAction(action, card); }}
              >
                <Icon size={16} aria-hidden="true" />
              </button>
            ))}
          </span>
        </div>
      </div>
    </article>
  );
}
