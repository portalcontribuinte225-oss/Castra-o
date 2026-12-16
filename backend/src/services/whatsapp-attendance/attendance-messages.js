import { pool } from "../../db/index.js";
import { DeliveryCode, DeliveryStatus, NotificationChannel } from "../../../../shared/notification-contract.js";
import { ATTENDANCE_RESUME_TEMPLATE_USE, ATTENDANCE_TEXT_MAX_LENGTH, MessageOrigin } from "../../../../shared/whatsapp-attendance-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { loadMunicipalityIdentity } from "../../repositories/municipality-identity.js";
import { registerAttendanceMessage } from "../../repositories/whatsapp-attendances.js";
import {
  claimFailedMessage, findMessage, insertPendingMessage, markMessageFailed, markMessageSent, setMessageMedia,
} from "../../repositories/whatsapp-messages.js";
import { guardNotice, protectionFor } from "../whatsapp-chat/preferences.js";
import { confidentialText } from "../whatsapp-chat/sensitive-content.js";
import { paused } from "../whatsapp-webhook/protection-alerts.js";
import { checkAndConsumeQuota } from "../message-quota.js";
import { buildBodyComponents, renderTemplateBody } from "../notifications/whatsapp-template-parameters.js";
import { pilotRuntime, getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { resolveActiveTemplate } from "../whatsapp-active-templates.js";
import { sendResolvedTemplate } from "../whatsapp-template-sender.js";
import { sendWhatsappMedia, sendWhatsappText, uploadWhatsappMedia } from "../whatsapp-cloud-messages.js";
import { attendanceAbilities } from "./attendance-access.js";
import { readAttendanceAttachment } from "./attendance-attachments.js";
import { loadVisibleAttendance } from "./attendance-queries.js";
import { messageView, serviceWindow } from "./attendance-views.js";
import { httpError } from "../http-error.js";

const UNIQUE_VIOLATION = "23505";

// The attendance the person answers, with the number of the municipality. Only the person responsible answers, and only free
// text needs the service window open: that rule is the server's, counted from the citizen's last message.
async function replyContext(actor, attendanceId, { needsWindow, fields = [] }, database) {
  const attendance = await loadVisibleAttendance(actor, attendanceId, database);
  const can = attendanceAbilities(actor, attendance);
  if (!can.reply) throw httpError(409, "Assuma o atendimento para responder.");
  const window = serviceWindow(attendance.last_inbound_at);
  if (needsWindow && !window.open) throw httpError(409, "A janela de 24 horas fechou. Envie o modelo para retomar a conversa.");
  const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(actor.municipalityId, database));
  if (!isWhatsappReady(runtime)) throw httpError(409, "O WhatsApp do município não está configurado.");
  const flags = needsWindow && await protectionFor(database, actor.municipalityId, runtime);
  if (flags && paused(flags, null, true)) throw httpError(409, "Respostas pausadas após alerta da Meta.");
  if (flags && fields.some(confidentialText)) throw httpError(400, "Retire o número de documento ou cartão antes de enviar.");
  return { attendance, can, window, runtime };
}

// Meta accepted the message: it keeps the Meta id and moves the attendance up the queue. A status that arrived in between is merged
// once more if the first try met it.
export async function keepSent(database, { id, municipalityId, wamid, attendanceId }) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      await markMessageSent(client, { id, municipalityId, wamid });
      if (attendanceId) await registerAttendanceMessage(client, { municipalityId, attendanceId, occurredAt: null, unread: false });
      await client.query("COMMIT");
      return;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (error?.code !== UNIQUE_VIOLATION || attempt === 1) throw error;
    } finally {
      client.release();
    }
  }
}

async function finish(database, actor, { id, attendanceId }, transport) {
  if (transport?.status === DeliveryStatus.SENT) {
    await keepSent(database, { id, municipalityId: actor.municipalityId, wamid: transport.wamid || "", attendanceId });
  } else {
    await markMessageFailed(database, { id, municipalityId: actor.municipalityId, code: transport?.code || "" });
  }
  return messageView(await findMessage(database, { id, municipalityId: actor.municipalityId }));
}

function readText(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return { error: "Escreva a mensagem." };
  if (text.length > ATTENDANCE_TEXT_MAX_LENGTH) return { error: `Escreva a mensagem com até ${ATTENDANCE_TEXT_MAX_LENGTH} caracteres.` };
  return { text };
}

export async function sendAttendanceText(actor, attendanceId, body, { database = pool, send = sendWhatsappText } = {}) {
  const { text, error } = readText(body?.text);
  if (error) throw httpError(400, error);
  const { attendance, runtime } = await replyContext(actor, attendanceId, { needsWindow: true, fields: [text] }, database);
  const id = await insertPendingMessage(database, {
    municipalityId: actor.municipalityId, phone: attendance.phone, attendanceId: attendance.id, senderUserId: actor.userId,
    origin: MessageOrigin.AGENT, type: "text", text,
  });
  return finish(database, actor, { id, attendanceId: attendance.id }, await send(runtime, attendance.phone, text));
}

// The file goes to Meta first and only its Meta id is kept: the system never stores the file.
async function deliverFile(runtime, phone, { kind, mediaId, filename, caption, buffer, mimeType }, { upload, sendMedia }, onUploaded) {
  let id = mediaId;
  if (!id) {
    const uploaded = await upload(runtime, { buffer, mimeType, filename });
    if (uploaded.status !== DeliveryStatus.SENT) return uploaded;
    id = uploaded.mediaId;
    await onUploaded(id);
  }
  return sendMedia(runtime, phone, { kind, mediaId: id, filename, caption });
}

export async function sendAttendanceAttachment(actor, attendanceId, body, { database = pool, upload = uploadWhatsappMedia, sendMedia = sendWhatsappMedia } = {}) {
  const file = readAttendanceAttachment(body);
  if (file.error) throw httpError(400, file.error);
  const { attendance, runtime } = await replyContext(actor, attendanceId, { needsWindow: true, fields: [file.filename, file.caption] }, database);
  const id = await insertPendingMessage(database, {
    municipalityId: actor.municipalityId, phone: attendance.phone, attendanceId: attendance.id, senderUserId: actor.userId,
    origin: MessageOrigin.AGENT, type: file.kind, text: file.caption || null, mimeType: file.mimeType, filename: file.filename,
  });
  const transport = await deliverFile(runtime, attendance.phone, file, { upload, sendMedia },
    (mediaId) => setMessageMedia(database, { id, municipalityId: actor.municipalityId, mediaId }));
  return finish(database, actor, { id, attendanceId: attendance.id }, transport);
}

// A message that failed before Meta accepted it goes again with the same content. A file goes again only if Meta already has it.
export async function retryAttendanceMessage(actor, attendanceId, messageId, { database = pool, send = sendWhatsappText, sendMedia = sendWhatsappMedia } = {}) {
  if (!isUuid(messageId)) throw httpError(404, "Mensagem não encontrada.");
  const { attendance, runtime } = await replyContext(actor, attendanceId, { needsWindow: true }, database);
  const message = await claimFailedMessage(database, { id: messageId, municipalityId: actor.municipalityId, attendanceId: attendance.id });
  if (!message) throw httpError(409, "Esta mensagem não pode ser enviada de novo.");
  if (pilotRuntime(runtime) && [message.text_body, message.filename].some(confidentialText)) {
    return finish(database, actor, { id: message.id, attendanceId: attendance.id }, { code: DeliveryCode.WHATSAPP_PRIVATE_DATA });
  }
  const transport = message.message_type === "text"
    ? await send(runtime, attendance.phone, message.text_body)
    : await sendMedia(runtime, attendance.phone, { kind: message.message_type, mediaId: message.media_id, filename: message.filename, caption: message.text_body });
  return finish(database, actor, { id: message.id, attendanceId: attendance.id }, transport);
}

// After the service window closed, the person responsible may resume the conversation with the approved template of the templates
// screen. Like every template it spends one message of the municipality's contract.
export async function sendResumeTemplate(actor, attendanceId, { database = pool, sendTemplate = sendResolvedTemplate, consumeQuota = checkAndConsumeQuota } = {}) {
  const { attendance, can, window, runtime } = await replyContext(actor, attendanceId, { needsWindow: false }, database);
  if (!can.sendTemplate) throw httpError(403, "Você não tem permissão para enviar o modelo.");
  if (window.open) throw httpError(409, "A janela de 24 horas ainda está aberta: responda com uma mensagem.");
  const resolved = await resolveActiveTemplate(actor.municipalityId, ATTENDANCE_RESUME_TEMPLATE_USE, database);
  if (!resolved.ok) throw httpError(409, "O modelo para retomar o atendimento ainda não está aprovado e ativo.");
  const municipality = await loadMunicipalityIdentity(actor.municipalityId, database);
  const { template } = resolved;
  const components = buildBodyComponents(template.fields, { contact_name: attendance.profile_name, protocol: attendance.protocol, city: municipality?.name });
  const blocked = await guardNotice({
    municipalityId: actor.municipalityId, runtime, template, components, phone: attendance.phone,
    event: ATTENDANCE_RESUME_TEMPLATE_USE, identity: attendance.id, requireConsent: true,
  }, database);
  if (blocked) throw httpError(409, blocked.reason);
  const quota = await consumeQuota(NotificationChannel.WHATSAPP, actor.municipalityId, { database });
  if (!quota.allowed) throw httpError(409, quota.reason || "Envio indisponível pelo contrato de mensagens do município.");
  const id = await insertPendingMessage(database, {
    municipalityId: actor.municipalityId, phone: attendance.phone, attendanceId: attendance.id, senderUserId: actor.userId,
    origin: MessageOrigin.AGENT, type: "template", text: renderTemplateBody(template.bodyText, components) || "Retomar atendimento",
  });
  const transport = await sendTemplate({ municipalityId: actor.municipalityId, runtime, template, phone: attendance.phone, components });
  return finish(database, actor, { id, attendanceId: attendance.id }, transport);
}
