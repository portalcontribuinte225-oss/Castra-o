import { ATTENDANCE_SETTINGS_CONFIG_KEY as KEY, readAttendanceMenu } from "../../../../shared/attendance-settings-contract.js";
import { defaultHours, hoursError } from "../../../../shared/attendance-hours-contract.js";
import {
  AttendanceNotice as N, defaultInactivity, inactivityError, noticeCatalog, noticeError, readMessages,
} from "../../../../shared/attendance-automation-contract.js";
import { pool, withTransaction } from "../../db/index.js";
import { rescheduleWaits } from "../../repositories/attendance-automation.js";
import { readConfigValue, updateConfigValueInTransaction } from "../../repositories/config-values.js";
import { listWhatsappTemplates } from "../whatsapp-active-templates.js";
import { httpError } from "../http-error.js";
import { AUDIT_ACTIONS } from "../audit.js";

export function settingsOf(value) {
  const messages = readMessages(value?.messages);
  return {
    menu: readAttendanceMenu(value),
    hours: hoursError(value?.hours) ? defaultHours() : value.hours,
    messages,
    inactivity: inactivityError(value?.inactivity, messages[N.WARNING].enabled) ? { ...defaultInactivity } : value.inactivity,
  };
}

export async function loadSettings(municipalityId, database = pool) {
  return settingsOf(await readConfigValue(KEY, municipalityId, database));
}

export async function availableTemplates(municipalityId, database = pool) {
  const uses = new Set(Object.values(noticeCatalog).map(({ use }) => use).filter(Boolean));
  const { templates } = await listWhatsappTemplates(municipalityId, database);
  return templates.filter((item) => item.active && item.canActivate)
    .flatMap(({ uses: linked, name, language }) => linked.filter((use) => uses.has(use)).map((use) => ({ use, name, language })));
}

function requireValid(error) {
  if (error) throw httpError(400, error);
}

function mergeSection(current, section, input, templates) {
  const settings = settingsOf(current);
  if (section === "hours") {
    requireValid(hoursError(input));
    const { enabled, timeZone, allowQueueOutsideHours, weekdays, holidays } = input;
    return { ...current, hours: {
      enabled, timeZone, allowQueueOutsideHours,
      weekdays: weekdays.map(({ open, start, end, breakStart, breakEnd }) => ({ open, start, end, breakStart, breakEnd })),
      holidays: holidays.map(({ start, end }) => ({ start, end })),
    } };
  }
  const messages = settings.messages;
  let inactivity = settings.inactivity;
  if (section === "messages") {
    // A single event is edited at a time, under the same lock as the timeout switches.
    const key = input?.key;
    requireValid(noticeError(key, input));
    const { text, enabled, template } = input;
    if (template && template !== messages[key].template && !templates.some((entry) => entry.use === template)) {
      throw httpError(400, "Selecione um modelo aprovado e ativo neste município.");
    }
    messages[key] = { enabled, text: text.trim(), template, configured: true };
  } else {
    if (typeof input?.warn !== "boolean" || typeof input.notify !== "boolean") throw httpError(400, "Confira os avisos de inatividade.");
    const { enabled, minutes, warningMinutes, businessOnly, skipHolidays, allowPause } = input;
    const enabledSince = enabled && !settings.inactivity.enabled ? new Date().toISOString() : settings.inactivity.enabledSince;
    inactivity = { enabled, minutes, warningMinutes, businessOnly, skipHolidays, allowPause, enabledSince };
    messages[N.WARNING].enabled = input.warn;
    messages[N.AUTO_CLOSE].enabled = input.notify;
  }
  requireValid(inactivityError(inactivity, messages[N.WARNING].enabled));
  return { ...current, messages, inactivity };
}

export async function saveSection(municipalityId, section, input, { database = pool, audit } = {}) {
  const templates = section === "messages" && input?.template ? await availableTemplates(municipalityId, database) : [];
  const stored = await withTransaction(async (client) => {
    const updated = await updateConfigValueInTransaction(client, KEY, municipalityId, (current) => mergeSection(current, section, input, templates),
      audit && { ...audit, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: KEY, changes: { section } });
    if (section !== "messages" || input.key === N.WARNING) await rescheduleWaits(client, municipalityId);
    return updated;
  }, database);
  return settingsOf(stored);
}
