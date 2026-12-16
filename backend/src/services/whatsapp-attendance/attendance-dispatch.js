import { AttendanceNotice as N } from "../../../../shared/attendance-automation-contract.js";
import { AttendanceStatus } from "../../../../shared/whatsapp-attendance-contract.js";
import { pool, withTransaction } from "../../db/index.js";
import { claimNotice } from "../../repositories/attendance-automation.js";
import { findAttendance, findOpenAttendanceId, lockConversation } from "../../repositories/whatsapp-attendances.js";
import { getStartSender } from "../../repositories/whatsapp-start-replies.js";
import { readConfigValue } from "../../repositories/config-values.js";
import { TEAMS_CONFIG_KEY } from "../config-permission.js";
import { absenceReason, scheduleVariables } from "../attendance-settings/attendance-clock.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { noticePreference } from "../whatsapp-chat/preferences.js";
import { isFundai } from "../whatsapp-chat/scope.js";
import { sendAttendanceNotice } from "./attendance-close-notice.js";
import { waitProgress } from "./attendance-wait.js";

const ABSENCES = new Set([N.HOLIDAY, N.BREAK, N.CLOSED_HOURS]);

export function isCurrentNotice(job, row, settings, now) {
  if (!settings.messages[job.kind]?.enabled) return false;
  if (job.kind === N.AUTO_CLOSE) return row?.status === AttendanceStatus.CLOSED && row.closed_at <= job.created_at;
  if (ABSENCES.has(job.kind)) {
    return row?.status !== AttendanceStatus.CLOSED && absenceReason(settings.hours, now) === job.kind;
  }
  if (!row || row.status === AttendanceStatus.CLOSED) return false;
  if (job.kind === N.QUEUE) return row.status === AttendanceStatus.WAITING;
  if (job.kind === N.ASSIGNED) return row.status === AttendanceStatus.IN_PROGRESS;
  if (job.kind !== N.WARNING) return true;
  const cycle = row.wait_cycle;
  if (!settings.inactivity.enabled || row.status !== AttendanceStatus.AWAITING || cycle?.id !== job.occurrence || cycle.paused) return false;
  const { left } = waitProgress(cycle, settings, now);
  return left > 0 && left <= settings.inactivity.warningMinutes * 60_000;
}

async function prepareNotice(client) {
  const job = await claimNotice(client);
  if (!job) return null;
  const { municipality_id: municipalityId, phone, attendance_id: id, kind } = job;
  const contact = await lockConversation(client, municipalityId, phone);
  if (!contact) return false;
  const sender = await getStartSender(client, municipalityId);
  if (!sender?.active) return false;
  if (isFundai(sender.slug, sender.value?.wabaId)) contact.notice_consent = await noticePreference(client, municipalityId, phone);
  if (contact.notice_consent === false) return false;
  const row = id ? await findAttendance(client, { municipalityId, id }) : null;
  if (id && row?.phone !== phone) return false;
  if ((!id || kind === N.AUTO_CLOSE) && await findOpenAttendanceId(client, municipalityId, phone)) return false;
  const settings = await loadSettings(municipalityId, client);
  const now = new Date();
  if (!isCurrentNotice(job, row, settings, now)) return false;
  const values = { municipio: sender.name, atendente: row?.assignee_name };
  if (ABSENCES.has(kind)) Object.assign(values, scheduleVariables(settings.hours, now));
  if (kind === N.WARNING) {
    const minutes = Math.ceil(waitProgress(row.wait_cycle, settings, now).left / 60_000);
    values.tempo = minutes === 1 ? "1 minuto" : minutes + " minutos";
  }
  if ([N.TRANSFER, N.QUEUE, N.ASSIGNED].includes(kind)) {
    const teams = await readConfigValue(TEAMS_CONFIG_KEY, municipalityId, client);
    values.setor = teams?.sectors?.find((item) => item.id === row.sector_id)?.name || "Triagem";
  }
  return { municipalityId, kind, settings, values, attendance: { ...row, ...contact, id, phone }, lastInboundAt: contact.last_inbound_at };
}

export async function processNextAttendanceNotice(database = pool) {
  const prepared = await withTransaction(prepareNotice, database);
  if (prepared) await sendAttendanceNotice(prepared, { database });
  return prepared !== null;
}
