import { DeliveryCode, DeliveryStatus, NotificationChannel } from "../../../../shared/notification-contract.js";
import {
  ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE, AttendanceCloseNoticeReason, AttendanceCloseNoticeStatus, MessageOrigin,
} from "../../../../shared/whatsapp-attendance-contract.js";
import { pool } from "../../db/index.js";
import { insertPendingMessage, markMessageFailed } from "../../repositories/whatsapp-messages.js";
import { checkAndConsumeQuota } from "../message-quota.js";
import { buildBodyComponents, renderTemplateBody } from "../notifications/whatsapp-template-parameters.js";
import { resolveActiveTemplate } from "../whatsapp-active-templates.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { sendWhatsappText } from "../whatsapp-cloud-messages.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { sendResolvedTemplate } from "../whatsapp-template-sender.js";
import { keepSent } from "./attendance-messages.js";
import { serviceWindow } from "./attendance-views.js";

const CLOSE_NOTICE_TEXT = "Seu atendimento foi encerrado pela equipe. Se precisar de ajuda novamente, envie uma nova mensagem por aqui.";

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
export async function sendAttendanceCloseNotice(
  { municipalityId, attendance, lastInboundAt },
  {
    database = pool,
    now = new Date(),
    loadConfig = getMunicipalityWhatsappConfig,
    resolveTemplate = resolveActiveTemplate,
    consumeQuota = checkAndConsumeQuota,
    sendText = sendWhatsappText,
    sendTemplate = sendResolvedTemplate,
  } = {},
) {
  let pendingMessage = null;
  try {
    const runtime = getRuntimeConfig(await loadConfig(municipalityId, database));
    if (!isWhatsappReady(runtime)) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.WHATSAPP_UNAVAILABLE };
    }

    if (serviceWindow(lastInboundAt, now).open) {
      const message = { municipalityId, attendanceId: attendance.id, phone: attendance.phone };
      pendingMessage = { ...message, id: await createMessage(database, { ...message, type: "text", text: CLOSE_NOTICE_TEXT }) };
      const transport = await sendText(runtime, attendance.phone, CLOSE_NOTICE_TEXT);
      return { status: await persistOutcome(database, pendingMessage, transport) };
    }

    const resolved = await resolveTemplate(municipalityId, ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE, database);
    if (!resolved.ok) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.WINDOW_CLOSED_NO_TEMPLATE };
    }
    const quota = await consumeQuota(NotificationChannel.WHATSAPP, municipalityId, { database });
    if (!quota.allowed) {
      return { status: AttendanceCloseNoticeStatus.NOT_SENT, reason: AttendanceCloseNoticeReason.QUOTA_UNAVAILABLE };
    }

    const { template } = resolved;
    const components = buildBodyComponents(template.fields, {});
    const text = renderTemplateBody(template.bodyText, components) || "Aviso de encerramento";
    const message = { municipalityId, attendanceId: attendance.id, phone: attendance.phone };
    pendingMessage = { ...message, id: await createMessage(database, { ...message, type: "template", text }) };
    const transport = await sendTemplate({ municipalityId, runtime, template, phone: attendance.phone, components });
    return { status: await persistOutcome(database, pendingMessage, transport) };
  } catch {
    if (pendingMessage) {
      await markMessageFailed(database, { id: pendingMessage.id, municipalityId, code: DeliveryCode.PREPARATION_FAILED }).catch(() => {});
    }
    return { status: AttendanceCloseNoticeStatus.FAILED };
  }
}
