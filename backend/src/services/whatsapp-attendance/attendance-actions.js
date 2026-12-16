import { AttendanceNotice as N } from "../../../../shared/attendance-automation-contract.js";
import { enqueueNotice } from "../../repositories/attendance-automation.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { changeWait } from "./attendance-wait.js";
import { finishAttendance } from "./attendance-finish.js";
import { pool } from "../../db/index.js";
import { ATTENDANCE_MENU_NAME_MAX_LENGTH, ATTENDANCE_TAGS_MAX, menuNameKey } from "../../../../shared/attendance-settings-contract.js";
import {
  ATTENDANCE_TRANSFER_REASON_MAX_LENGTH, AttendanceEventAction, AttendancePermission, AttendanceStatus,
} from "../../../../shared/whatsapp-attendance-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { insertAttendanceEvent } from "../../repositories/whatsapp-attendance-events.js";
import {
  clearAttendanceUnread, findAttendance, isAttendanceVisible, lockConversation, updateAttendance, updateAttendanceTags,
} from "../../repositories/whatsapp-attendances.js";
import { consumeStartMenus } from "../../repositories/whatsapp-start-replies.js";
import { attendanceAbilities, transferTarget, visibilityScope } from "./attendance-access.js";
import { notFound } from "./attendance-queries.js";
import { confirmReading } from "./attendance-reading.js";
import { sendAttendanceCloseNotice } from "./attendance-close-notice.js";
import { httpError } from "../http-error.js";
import { loadAttendanceMenu } from "../attendance-settings/attendance-menu.js";

const UNIQUE_VIOLATION = "23505";

// Without the permission the answer is "not allowed"; with it, the attendance is simply not in a state for the action any more
// (somebody else acted first, for example).
function refuse(actor, permission, message) {
  if (!actor.permissions.has(permission)) return httpError(403, "Você não tem permissão para esta ação.");
  return httpError(409, message);
}

// Every action runs in one transaction that holds the attendance's lock, so two people acting at once are served one after the
// other, and the second one sees what the first one did.
async function withLockedAttendance(actor, id, work, database, { lockContact = false } = {}) {
  if (!isUuid(id)) throw notFound();
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    let contact = null;
    if (lockContact) {
      const attendanceForContact = await findAttendance(client, { municipalityId: actor.municipalityId, id });
      if (!attendanceForContact) throw notFound();
      contact = await lockConversation(client, actor.municipalityId, attendanceForContact.phone);
    }
    const attendance = await findAttendance(client, { municipalityId: actor.municipalityId, id, forUpdate: true });
    if (!attendance || !(await isAttendanceVisible(client, { municipalityId: actor.municipalityId, id, scope: visibilityScope(actor) }))) {
      throw notFound();
    }
    const result = await work(client, attendance, attendanceAbilities(actor, attendance), contact);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error?.code === UNIQUE_VIOLATION) throw httpError(409, "Esta pessoa já tem outro atendimento aberto.");
    throw error;
  } finally {
    client.release();
  }
}

const current = (attendance) => ({
  id: attendance.id, municipalityId: attendance.municipality_id, status: attendance.status, sectorId: attendance.sector_id,
  assigneeId: attendance.assignee_id, unreadCount: attendance.unread_count, closedAt: attendance.closed_at,
});

export async function waitAttendance(actor, id, action, cycleId, { database = pool } = {}) {
  return withLockedAttendance(actor, id, (client, row, can) => changeWait(client, row, can, action, cycleId), database, { lockContact: true });
}

async function queueTransition(client, attendance, occurrence, kind) {
  const municipalityId = attendance.municipality_id;
  const { messages } = await loadSettings(municipalityId, client);
  if (!messages[kind].enabled || (kind === N.QUEUE && !messages[kind].configured)) return;
  await enqueueNotice(client, { municipalityId, phone: attendance.phone, attendanceId: attendance.id, kind, occurrence: `event:${occurrence}` });
}

// The triage queue is the way in, not a sector: taking an attendance from it brings it to the first active sector of the person, in
// the order of the team registry. Without one it stays with no sector; an attendance already in a sector keeps it.
function sectorOnAssign(actor, attendance) {
  if (attendance.sector_id) return attendance.sector_id;
  return actor.sectorIds.find((sectorId) => actor.sectors.some((sector) => sector.id === sectorId && sector.active)) ?? null;
}

export async function assignAttendance(actor, id, { database = pool, confirm = confirmReading } = {}) {
  await withLockedAttendance(actor, id, async (client, attendance, can) => {
    if (!can.assign) {
      throw refuse(actor, AttendancePermission.ASSIGN, attendance.assignee_id ? "Outra pessoa já assumiu este atendimento." : "Este atendimento não pode ser assumido agora.");
    }
    const sectorId = sectorOnAssign(actor, attendance);
    await updateAttendance(client, {
      ...current(attendance), status: AttendanceStatus.IN_PROGRESS, sectorId, assigneeId: actor.userId, unreadCount: 0,
    });
    const occurrence = await insertAttendanceEvent(client, {
      attendanceId: attendance.id, municipalityId: actor.municipalityId, action: AttendanceEventAction.ASSIGNED, actorId: actor.userId,
      fromSectorId: attendance.sector_id, toSectorId: sectorId, fromAssigneeId: attendance.assignee_id, toAssigneeId: actor.userId,
    });
    await queueTransition(client, attendance, occurrence, N.ASSIGNED);
  }, database);
  void confirm({ municipalityId: actor.municipalityId, attendanceId: id }, { database });
}

// The destination of a transfer as the screen sends it: a sector id or null for the triage queue, a person or null for the queue of
// that sector, and an optional reason kept only in the history.
export function readTransfer(body = {}) {
  const sectorId = body.sectorId === null || body.sectorId === "" ? null : body.sectorId;
  const assigneeId = body.assigneeId === null || body.assigneeId === "" ? null : body.assigneeId;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if ((sectorId !== null && (typeof sectorId !== "string" || sectorId.length > 120)) || (assigneeId !== null && !isUuid(assigneeId))) {
    return { error: "Escolha o setor e a pessoa de destino." };
  }
  if (body.reason !== undefined && body.reason !== null && typeof body.reason !== "string") return { error: "Motivo inválido." };
  if (reason.length > ATTENDANCE_TRANSFER_REASON_MAX_LENGTH) return { error: `Escreva o motivo com até ${ATTENDANCE_TRANSFER_REASON_MAX_LENGTH} caracteres.` };
  return { sectorId, assigneeId, reason };
}

export async function transferAttendance(actor, id, body, { database = pool } = {}) {
  const request = readTransfer(body);
  if (request.error) throw httpError(400, request.error);
  const target = transferTarget(actor, request);
  if (target.error) throw httpError(400, target.error);
  await withLockedAttendance(actor, id, async (client, attendance, can) => {
    if (!can.transfer) throw refuse(actor, AttendancePermission.TRANSFER, "Este atendimento não pode ser transferido agora.");
    if ((attendance.sector_id ?? null) === target.sectorId && (attendance.assignee_id ? String(attendance.assignee_id) : null) === target.assigneeId) {
      throw httpError(400, "O atendimento já está nesse setor, com essa pessoa.");
    }
    const status = target.assigneeId ? AttendanceStatus.IN_PROGRESS : AttendanceStatus.WAITING;
    await updateAttendance(client, { ...current(attendance), status, sectorId: target.sectorId, assigneeId: target.assigneeId });
    const occurrence = await insertAttendanceEvent(client, {
      attendanceId: attendance.id, municipalityId: actor.municipalityId, action: AttendanceEventAction.TRANSFERRED, actorId: actor.userId,
      fromSectorId: attendance.sector_id, toSectorId: target.sectorId, fromAssigneeId: attendance.assignee_id, toAssigneeId: target.assigneeId,
      reason: request.reason || null,
    });
    if (attendance.sector_id !== target.sectorId) await queueTransition(client, attendance, occurrence, N.TRANSFER);
    if (!target.assigneeId) await queueTransition(client, attendance, occurrence, N.QUEUE);
  }, database);
}

// Closing keeps the history, then sends a notice when the WhatsApp window or an approved template allows it.
export async function closeAttendance(actor, id, { database = pool, notify = sendAttendanceCloseNotice } = {}) {
  const closed = await withLockedAttendance(actor, id, async (client, attendance, can, contact) => {
    if (!can.close) throw refuse(actor, AttendancePermission.CLOSE_REOPEN, "Este atendimento não pode ser encerrado agora.");
    await finishAttendance(client, attendance, { actorId: actor.userId });
    return { attendance: { ...attendance, profile_name: contact?.profile_name, notice_consent: contact?.notice_consent }, lastInboundAt: contact?.last_inbound_at ?? null };
  }, database, { lockContact: true });
  return notify({ municipalityId: actor.municipalityId, ...closed }, { database });
}

// A reopened attendance waits again in its sector, with nobody; the contact may have only one open attendance.
export async function reopenAttendance(actor, id, { database = pool } = {}) {
  await withLockedAttendance(actor, id, async (client, attendance, can) => {
    if (!can.reopen) throw refuse(actor, AttendancePermission.CLOSE_REOPEN, "Este atendimento não pode ser reaberto agora.");
    await updateAttendance(client, { ...current(attendance), status: AttendanceStatus.WAITING, assigneeId: null, unreadCount: 0, closedAt: null });
    await consumeStartMenus(client, { municipalityId: actor.municipalityId, phone: attendance.phone });
    const occurrence = await insertAttendanceEvent(client, {
      attendanceId: attendance.id, municipalityId: actor.municipalityId, action: AttendanceEventAction.REOPENED, actorId: actor.userId,
      fromAssigneeId: attendance.assignee_id,
    });
    await queueTransition(client, attendance, occurrence, N.QUEUE);
  }, database, { lockContact: true });
}

// The tags as the screen sends them: a list of names, each one at most once.
export function readTags(body = {}) {
  const { tags } = body;
  if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string")) return { error: "Escolha as etiquetas do atendimento." };
  const names = tags.map((tag) => tag.trim()).filter(Boolean);
  if (names.some((name) => name.length > ATTENDANCE_MENU_NAME_MAX_LENGTH)) return { error: "Escolha etiquetas entre as opções do menu." };
  const unique = [...new Map(names.map((name) => [menuNameKey(name), name])).values()];
  if (unique.length > ATTENDANCE_TAGS_MAX) return { error: `Escolha até ${ATTENDANCE_TAGS_MAX} etiquetas.` };
  return { tags: unique };
}

// The tags of an open attendance: names of the current START options, plus the ones it already carries (an option renamed later
// keeps its old name on the attendances it opened). Each name is kept as the menu or the attendance writes it.
export async function tagAttendance(actor, id, body, { database = pool } = {}) {
  const request = readTags(body);
  if (request.error) throw httpError(400, request.error);
  await withLockedAttendance(actor, id, async (client, attendance, can) => {
    if (!can.tag) throw httpError(409, "As etiquetas deste atendimento não podem ser alteradas agora.");
    const menu = await loadAttendanceMenu(actor.municipalityId, client);
    const known = new Map([...attendance.tags, ...menu.map(({ name }) => name)].map((name) => [menuNameKey(name), name]));
    if (request.tags.some((tag) => !known.has(menuNameKey(tag)))) throw httpError(400, "Escolha etiquetas entre as opções do menu.");
    const tags = request.tags.map((tag) => known.get(menuNameKey(tag)));
    await updateAttendanceTags(client, { id: attendance.id, municipalityId: actor.municipalityId, tags });
  }, database);
}

// Opening one's own attendance marks it read, here and on Meta. A preview never comes here.
export async function markAttendanceRead(actor, id, { database = pool, confirm = confirmReading } = {}) {
  await withLockedAttendance(actor, id, async (client, attendance, can) => {
    if (!can.reply) throw httpError(409, "Só a pessoa responsável marca o atendimento como lido.");
    await clearAttendanceUnread(client, { id: attendance.id, municipalityId: actor.municipalityId });
  }, database);
  void confirm({ municipalityId: actor.municipalityId, attendanceId: id }, { database });
}
