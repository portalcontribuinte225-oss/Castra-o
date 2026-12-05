import { ArrowLeftRight, CircleCheck, Eye, UserCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AttendanceStatus } from "../../../shared/whatsapp-attendance-contract.js";
import { SectorStrip } from "../teams/sector-strip";
import { attendancePlaceLabel, attendanceStatusLabels, formatCardTime, initialsOf, previewText } from "./attendance-format";
import { AttendanceTagList } from "./attendance-tags";
import type { AttendanceCard as Card } from "./attendance-types";
import { Button } from "../../components/button";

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

// One attendance of the queue: the sector strip on the left edge, the contact, the last message and the tags, the situation, and
// the four actions of the card. The actions live only here, never in the chat or in the details.
export function AttendanceCard({ card, selected, busy, onOpen, onAction }: AttendanceCardProps) {
  const name = card.contact.name || "Contato sem nome";
  const sector = attendancePlaceLabel(card);
  const status = attendanceStatusLabels[card.status] || card.status;
  const preview = previewText(card.preview);
  return (
    <article className={`attendance-card${selected ? " is-selected" : ""}`} aria-busy={busy}>
      <SectorStrip name={sector} color={card.sector?.color ?? null} className="tw:self-stretch" />
      <div className="attendance-card-body">
        <button
          type="button"
          className="attendance-card-open"
          aria-current={selected || undefined}
          aria-label={`${name}, ${sector}, ${status}${card.unreadCount ? `, ${card.unreadCount} não lidas` : ""}${card.tags.length ? `, etiquetas: ${card.tags.join(", ")}` : ""}`}
          onClick={() => onOpen(card)}
        >
          <span className="attendance-avatar" aria-hidden="true">{initialsOf(name)}</span>
          <strong className="attendance-card-name" title={name}>{name}</strong>
          <span className="attendance-card-activity">
            <time dateTime={card.lastMessageAt || undefined}>{formatCardTime(card.lastMessageAt)}</time>
            {card.unreadCount > 0 && <span className="attendance-unread" aria-hidden="true">{card.unreadCount}</span>}
          </span>
          <span className="attendance-card-preview" title={preview}>{preview}</span>
          <AttendanceTagList tags={card.tags} className="tw:col-span-full" />
        </button>
        <div className="attendance-card-footer">
          <span className={`attendance-status attendance-status--${card.status}`}>{status}</span>
          <span className="attendance-card-actions">
            {actionsOf(card).map(({ action, label, icon: Icon, available, unavailable }) => (
              <Button variant="icon"
                key={action}
                type="button"
                data-action={action}
                aria-label={`${label} atendimento de ${name}`}
                aria-disabled={!available || busy || undefined}
                title={available ? label : `${label}: ${unavailable}`}
                onClick={() => { if (available && !busy) onAction(action, card); }}
              >
                <Icon size={16} aria-hidden="true" />
              </Button>
            ))}
          </span>
        </div>
      </div>
    </article>
  );
}
