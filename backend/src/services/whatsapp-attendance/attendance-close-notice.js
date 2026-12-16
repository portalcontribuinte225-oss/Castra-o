import { confidentialText } from "../whatsapp-chat/sensitive-content.js";
import { DeliveryCode, DeliveryStatus, NotificationChannel } from "../../../../shared/notification-contract.js";
import {
  AttendanceCloseNoticeReason, AttendanceCloseNoticeStatus, MessageOrigin,
} from "../../../../shared/whatsapp-attendance-contract.js";
import { pool } from "../../db/index.js";
import { insertPendingMessage, markMessageFailed } from "../../repositories/whatsapp-messages.js";
import { guardNotice, noticePreference, protectionFor } from "../whatsapp-chat/preferences.js";
import { paused } from "../whatsapp-webhook/protection-alerts.js";
import { checkAndConsumeQuota } from "../message-quota.js";
import { buildBodyComponents, renderTemplateBody } from "../notifications/whatsapp-template-parameters.js";
import { resolveActiveTemplate } from "../whatsapp-active-templates.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { sendWhatsappText } from "../whatsapp-cloud-messages.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { sendResolvedTemplate } from "../whatsapp-template-sender.js";
import { keepSent } from "./attendance-messages.js";
import { serviceWindow } from "./attendance-views.js";
import { AttendanceNotice as N, NOTICE_LIMIT, renderNotice } from "../../../../shared/attendance-automation-contract.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { loadMunicipalityIdentity } from "../../repositories/municipality-identity.js";

async function persistOutcome(database, message, transport) {
  if (transport?.status === DeliveryStatus.SENT && transport.wamid) {
    await keepSent(database, { ...message, wamid: transport.wamid });
    return AttendanceCloseNoticeStatus.SENT;
  }
  await markMessageFailed(database, {
    id: message.id, municipalityId: message.municipalityId, code: transport?.code || DeliveryCode.PROVIDER_REJECTED,
  });
  return AttendanceCloseNoticeStatus.FAILED;
}

async function createMessage(database, { municipalityId, attendanceId, phone, type, text }) {
  return insertPendingMessage(database, {
    municipalityId, phone, attendanceId, origin: MessageOrigin.NOTIFICATION, type, text,
  });
}

// Closing the attendance stays successful even when WhatsApp cannot send the notice; the outcome is shown to the operator.
export async function sendAttendanceCloseNotice(input, options = {}) {
  return sendAttendanceNotice({ ...input, kind: N.CLOSE }, options);
}

export async function sendAttendanceNotice(
  { municipalityId, attendance, lastInboundAt, kind, values = {}, settings },
  {
    database = pool,
    now,
    loadConfig = getMunicipalityWhatsappConfig,
    resolveTemplate = resolveActiveTemplate,
    consumeQuota = checkAndConsumeQuota,
    sendText = sendWhatsappText,
    sendTemplate = sendResolvedTemplate,
  } = {},
) {
  let pendingMessage = null;
  try {
    const config = settings ?? await loadSettings(municipalityId, database);
    const messageConfig = config.messages[kind];
    if (!messageConfig?.enabled || attendance.notice_consent === false) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.DISABLED };
    }
    const runtime = getRuntimeConfig(await loadConfig(municipalityId, database));
    if (!isWhatsappReady(runtime)) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.WHATSAPP_UNAVAILABLE };
    }

    const flags = await protectionFor(database, municipalityId, runtime);
    const consent = flags ? await noticePreference(database, municipalityId, attendance.phone) : attendance.notice_consent;
    const disabled = { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.DISABLED };
    if (consent === false) return disabled;
    const blocked = (template, detail, components) => guardNotice({
      municipalityId, runtime, template, components, phone: attendance.phone, event: kind,
      identity: [attendance.id, detail], requireConsent: Boolean(template),
    }, database);
    const fields = {
      nome: attendance.profile_name || "cidadão", protocolo: attendance.protocol,
      municipio: values.municipio ?? (await loadMunicipalityIdentity(municipalityId, database))?.name, ...values,
    };
    const message = { municipalityId, attendanceId: attendance.id, phone: attendance.phone };
    if (serviceWindow(lastInboundAt, now).open) {
      const text = renderNotice(messageConfig.text, fields).trim();
      if (!text || text.length > NOTICE_LIMIT) return { status: AttendanceCloseNoticeStatus.FAILED };
      if ((flags && (paused(flags, null, true) || confidentialText(text))) || await blocked(null, text)) return disabled;
      pendingMessage = { ...message, id: await createMessage(database, { ...message, type: "text", text }) };
      if (!serviceWindow(lastInboundAt, now).open) {
        await markMessageFailed(database, { id: pendingMessage.id, municipalityId, code: DeliveryCode.PREPARATION_FAILED });
        return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.WINDOW_CLOSED_NO_TEMPLATE };
      }
      const transport = await sendText(runtime, attendance.phone, text);
      return { status: await persistOutcome(database, pendingMessage, transport) };
    }

    const resolved = messageConfig.template && await resolveTemplate(municipalityId, messageConfig.template, database);
    if (!resolved.ok) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.WINDOW_CLOSED_NO_TEMPLATE };
    }
    if (consent !== true) return disabled;
    const { template } = resolved;
    const components = buildBodyComponents(template.fields, { contact_name: fields.nome, city: fields.municipio, protocol: fields.protocolo });
    if (await blocked(template, template.name, components)) return disabled;
    const quota = await consumeQuota(NotificationChannel.WHATSAPP, municipalityId, { database });
    if (!quota.allowed) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.QUOTA_UNAVAILABLE };
    }

    const text = renderTemplateBody(template.bodyText, components);
    pendingMessage = { ...message, id: await createMessage(database, { ...message, type: "template", text }) };
    const transport = await sendTemplate({ municipalityId, runtime, template, components, phone: attendance.phone, components });
    return { status: await persistOutcome(database, pendingMessage, transport) };
  } catch {
    if (pendingMessage) {
      await markMessageFailed(database, { id: pendingMessage.id, municipalityId, code: DeliveryCode.PREPARATION_FAILED }).catch(() => {});
    }
    return { status: AttendanceCloseNoticeStatus.FAILED };
  }
}
