import {
  ATTENDANCE_PERMISSION_FIELD, AttendanceEventAction, AttendancePermission, AttendanceStatus, MessageDeliveryStatus, MessageOrigin,
  effectiveAttendancePermissions,
} from "../../../shared/whatsapp-attendance-contract.js";
import { isGlobalRole } from "../../utils";
import type { AnyRecord } from "../../types";
import type { AttendanceEvent, AttendancePerson, AttendancePreview, AttendanceSector } from "./attendance-types";

// The way in of every new attendance: no sector and nobody on it yet.
export const TRIAGE_LABEL = "Triagem";
const NO_SECTOR_LABEL = "Sem setor";

// Where an attendance is: its sector; taken by someone with no sector, no sector at all; otherwise the triage queue.
export function attendancePlaceLabel({ sector, assignee }: { sector: AttendanceSector | null; assignee: AttendancePerson | null }) {
  if (sector) return sector.name;
  return assignee ? NO_SECTOR_LABEL : TRIAGE_LABEL;
}
// A person of the team whose name the server could not give.
const SOMEONE = "Alguém da equipe";

export const attendanceStatusLabels: Record<string, string> = {
  [AttendanceStatus.WAITING]: "Aguardando",
  [AttendanceStatus.IN_PROGRESS]: "Em atendimento",
  [AttendanceStatus.CLOSED]: "Encerrado",
};

export const deliveryStatusLabels: Record<string, string> = {
  [MessageDeliveryStatus.PENDING]: "Enviando",
  [MessageDeliveryStatus.SENT]: "Enviada",
  [MessageDeliveryStatus.DELIVERED]: "Entregue",
  [MessageDeliveryStatus.READ]: "Lida",
  [MessageDeliveryStatus.FAILED]: "Não enviada",
};

// What a message without text shows in the queue and in the chat.
const messageTypeLabels: Record<string, string> = {
  image: "Imagem",
  document: "Documento",
  audio: "Áudio",
  video: "Vídeo",
  sticker: "Figurinha",
  location: "Localização",
  contacts: "Contato",
  interactive: "Formulário respondido",
  button: "Resposta de botão",
  reaction: "Reação",
  template: "Mensagem automática",
};

export function messageTypeLabel(type: string) {
  return messageTypeLabels[type] || "Mensagem";
}

export function previewText(preview: AttendancePreview | null) {
  if (!preview) return "Sem mensagens ainda.";
  const text = preview.text || messageTypeLabel(preview.type);
  if (preview.origin === MessageOrigin.NOTIFICATION) return `Aviso automático: ${text}`;
  return preview.direction === "outbound" ? `Você: ${text}` : text;
}

// Whether the account may open the desk, by the same rule as the server: the global administration may; an account with an active
// group needs "Acessar a central" in it; without a group, only the manager of the municipality.
export function canOpenAttendanceDesk(user: AnyRecord | null, group: AnyRecord | null) {
  if (!user) return false;
  if (isGlobalRole(user.role)) return true;
  if (group) return effectiveAttendancePermissions(group[ATTENDANCE_PERMISSION_FIELD]).includes(AttendancePermission.ACCESS);
  return user.role === "admin_municipal";
}

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : `${parts[0][0]}${parts[parts.length - 1][0]}`).toUpperCase();
}

// "+55 (48) 99999-0000" for a Brazilian number; other numbers keep their digits.
export function formatPhone(phone: string) {
  const match = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(phone);
  return match ? `+55 (${match[1]}) ${match[2]}-${match[3]}` : phone ? `+${phone}` : "";
}

const sameDay = (first: Date, second: Date) => first.toDateString() === second.toDateString();

// The time of the last message in a card: the hour today, "Ontem", or the date.
export function formatCardTime(value: string | null, now = new Date()) {
  if (!value) return "";
  const date = new Date(value);
  if (sameDay(date, now)) return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return "Ontem";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function formatMessageTime(value: string | null) {
  return value ? new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
}

export function formatDateTime(value: string | null) {
  return value ? new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
}

// How long the service window stays open: "3 h 20 min", "12 min", or closed.
export function windowRemaining(expiresAt: string | null, now = new Date()) {
  if (!expiresAt) return { open: false, text: "Janela encerrada" };
  const minutes = Math.floor((new Date(expiresAt).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return { open: false, text: "Janela encerrada" };
  const hours = Math.floor(minutes / 60);
  return { open: true, text: hours ? `${hours} h ${minutes % 60} min` : `${minutes} min` };
}

const sectorName = (sector: AttendanceEvent["toSector"]) => (sector ? sector.name : TRIAGE_LABEL);

// One line of the administrative history.
export function eventText(event: AttendanceEvent) {
  const actor = event.actor || SOMEONE;
  switch (event.action) {
    case AttendanceEventAction.OPENED:
      return "Atendimento aberto pela mensagem do cidadão";
    case AttendanceEventAction.ASSIGNED: {
      const taken = event.fromAssignee ? `${actor} assumiu (estava com ${event.fromAssignee})` : `${actor} assumiu o atendimento`;
      return event.toSector && event.toSector.id !== event.fromSector?.id ? `${taken} · ${event.toSector.name}` : taken;
    }
    case AttendanceEventAction.TRANSFERRED:
      return `${actor} transferiu para ${sectorName(event.toSector)} · ${event.toAssignee || "fila do setor"}`;
    case AttendanceEventAction.CLOSED:
      return `${actor} encerrou o atendimento`;
    case AttendanceEventAction.REOPENED:
      return `${actor} reabriu o atendimento`;
    default:
      return "Alteração no atendimento";
  }
}
