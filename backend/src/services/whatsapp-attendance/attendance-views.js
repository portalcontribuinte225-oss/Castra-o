import { calendarRejectionText } from "../whatsapp-chat/calendar-delivery.js";
import { DeliveryStatus } from "../../../../shared/notification-contract.js";
import { MessageDeliveryStatus, MessageOrigin, SERVICE_WINDOW_HOURS } from "../../../../shared/whatsapp-attendance-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { deliveryFailure } from "../notifications/delivery-result.js";
import { attendanceAbilities } from "./attendance-access.js";

const iso = (value) => (value ? new Date(value).toISOString() : null);

// A position in a list sorted by time and id, opaque to the screen.
export function encodeCursor(time, id) {
  return Buffer.from(JSON.stringify([iso(time), String(id)])).toString("base64url");
}

export function decodeCursor(value) {
  if (typeof value !== "string" || !value || value.length > 200) return null;
  try {
    const [time, id] = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    return typeof time === "string" && !Number.isNaN(Date.parse(time)) && isUuid(id) ? { time, id } : null;
  } catch {
    return null;
  }
}

// Meta's customer service window, counted from the citizen's last message.
export function serviceWindow(lastInboundAt, now = new Date()) {
  if (!lastInboundAt) return { expiresAt: null, open: false };
  const expiresAt = new Date(new Date(lastInboundAt).getTime() + SERVICE_WINDOW_HOURS * 3_600_000);
  return { expiresAt: expiresAt.toISOString(), open: expiresAt > now };
}

// The sector of an attendance as the cards show it; null is no sector (the triage queue while nobody took it). A sector no longer
// registered keeps its place.
function sectorView(actor, sectorId) {
  if (!sectorId) return null;
  const sector = actor.sectors.find((item) => item.id === sectorId);
  return sector ? { id: sector.id, name: sector.name, color: sector.color } : { id: sectorId, name: "Setor sem cadastro", color: null };
}

export function cardView(actor, row) {
  return {
    id: row.id,
    protocol: row.protocol,
    status: row.status,
    sector: sectorView(actor, row.sector_id),
    assignee: row.assignee_id ? { id: String(row.assignee_id), name: row.assignee_name || "" } : null,
    contact: { name: row.profile_name || "", phone: row.phone },
    lastMessageAt: iso(row.last_message_at),
    unreadCount: row.unread_count,
    tags: row.tags,
    preview: row.preview_type || row.preview_text
      ? { text: row.preview_text || "", type: row.preview_type || "", direction: row.preview_direction, origin: row.preview_origin }
      : null,
    can: attendanceAbilities(actor, row),
  };
}

export function messageView(row) {
  const failed = row.status === MessageDeliveryStatus.FAILED;
  return {
    id: row.id,
    direction: row.direction,
    origin: row.origin,
    type: row.message_type || "",
    text: row.text_body || "",
    mimeType: row.mime_type || "",
    filename: row.filename || "",
    hasMedia: Boolean(row.media_id),
    status: row.direction === "outbound" ? row.status || null : null,
    error: failed && row.error_code ? calendarRejectionText(row.error_code) || deliveryFailure(DeliveryStatus.FAILED, row.error_code).reason : "",
    retryable: failed && row.origin === MessageOrigin.AGENT && !row.wamid && (row.message_type === "text" || Boolean(row.media_id)),
    occurredAt: iso(row.occurred_at),
    sender: row.sender_user_id ? { id: String(row.sender_user_id), name: row.sender_name || "" } : null,
    attendance: row.attendance_id ? { id: row.attendance_id, protocol: row.attendance_protocol || "" } : null,
    linkedToRequest: Boolean(row.request_id),
  };
}

export function eventView(actor, row) {
  return {
    id: String(row.id),
    action: row.action,
    actor: row.actor_name || "",
    fromSector: row.from_sector_id ? sectorView(actor, row.from_sector_id) : null,
    toSector: row.to_sector_id ? sectorView(actor, row.to_sector_id) : null,
    fromAssignee: row.from_assignee_name || "",
    toAssignee: row.to_assignee_name || "",
    reason: row.reason || "",
    createdAt: iso(row.created_at),
  };
}

function animalsOf(row) {
  const listed = Array.isArray(row.animals) ? row.animals : [];
  const animals = listed.map((animal) => ({ name: String(animal?.name || ""), species: String(animal?.species || "") })).filter((animal) => animal.name || animal.species);
  if (animals.length || !(row.animal_name || row.species)) return animals;
  return [{ name: row.animal_name || "", species: row.species || "" }];
}

export function requestView(row) {
  return { id: row.id, protocol: row.protocol || "", status: row.status, requestType: row.request_type || "", createdAt: iso(row.created_at), animals: animalsOf(row) };
}
