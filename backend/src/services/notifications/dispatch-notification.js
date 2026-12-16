import { NotificationEvent, NotificationChannel, NotificationLabel, DeliveryStatus, DeliveryCode } from "../../../../shared/notification-contract.js";
import { WhatsappTemplateField } from "../../../../shared/whatsapp-templates-contract.js";
import { AccessRequestStatus } from "../../../../shared/access-request-contract.js";
import { AccreditationEmailUse } from "../../../../shared/email-uses-contract.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig, sendWhatsappTemplateComponents, toE164Brazil } from "../whatsapp.js";
import { isWhatsappReady, usesWhatsapp } from "../whatsapp-credentials.js";
import { resolveActiveTemplate } from "../whatsapp-active-templates.js";
import { markCatalogTemplateStatus } from "../whatsapp-catalog.js";
import { sendResolvedTemplate } from "../whatsapp-template-sender.js";
import { checkAndConsumeQuota } from "../message-quota.js";
import { sendEmail } from "../email.js";
import { loadEmailIdentityParams } from "../email-identity.js";
import { buildAccreditationEmail, buildNoticeEmail } from "../email-message.js";
import { resolveEmailUse } from "../email-uses.js";
import { publicOrigin, readPublicUrl } from "../public-url.js";
import { sendSmsUse } from "../sms-integration-settings.js";
import { buildWhatsappNoticeText, notificationSchedule, rejectionNoticeFields } from "./notification-message.js";
import { buildBodyComponents, renderTemplateBody } from "./whatsapp-template-parameters.js";
import { recordWhatsappNotice } from "../whatsapp-attendance/attendance-notices.js";
import { guardNotice } from "../whatsapp-chat/preferences.js";
import { deliveryFailure, knownDeliveryCode } from "./delivery-result.js";

function result(event, channel, status, reason = "") {
  return { event, channel, status, ...(reason ? { reason } : {}) };
}

function sanitizedTransportResult(event, channel, value) {
  if (value?.status === DeliveryStatus.SENT) return result(event, channel, DeliveryStatus.SENT);
  const status = value?.status === DeliveryStatus.SKIPPED ? DeliveryStatus.SKIPPED : DeliveryStatus.FAILED;
  if (knownDeliveryCode(value?.code)) return { event, channel, ...deliveryFailure(status, value.code) };
  // Transport errors can contain credentials, destinations or provider response bodies.
  return result(event, channel, status, status === DeliveryStatus.SKIPPED
    ? "Canal indisponível: verifique destinatário, credenciais e template."
    : "O provedor não aceitou a mensagem ou o prazo de envio foi excedido.");
}

// One channel failing, even by an exception, never keeps the others from being tried.
async function attempt(event, channel, task) {
  try {
    return await task();
  } catch {
    return { event, channel, ...deliveryFailure(DeliveryStatus.FAILED, DeliveryCode.PREPARATION_FAILED) };
  }
}

async function deliverWhatsapp({ event, request, phone, runtime, template }, dependencies) {
  const channel = NotificationChannel.WHATSAPP;
  const templateRequest = template.fields.includes(WhatsappTemplateField.NOTIFICATION_MESSAGE)
    ? { ...request, notification_message: buildWhatsappNoticeText(event, request) } : request;
  const components = buildBodyComponents(template.fields, templateRequest);
  const blocked = await guardNotice({
    municipalityId: request.municipality_id, runtime, template, components, phone, event,
    identity: [request.id || request.protocol, request.schedule_date, request.schedule_time, request.schedule_location_name, components],
  }, dependencies.database);
  if (blocked) return { event, channel, ...blocked };
  const quota = await dependencies.consumeQuota(channel, request.municipality_id);
  if (!quota.allowed) return { event, channel, ...deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.QUOTA_UNAVAILABLE) };
  const transport = await sendResolvedTemplate({ municipalityId: request.municipality_id, runtime, template, phone, components }, dependencies);
  if (transport?.status === DeliveryStatus.SENT && transport.wamid) {
    // Keeping the text for the service desk never changes the result of the notice.
    const text = renderTemplateBody(template.bodyText, components) || NotificationLabel[event];
    try {
      await dependencies.recordWhatsappNotice({ municipalityId: request.municipality_id, phone, wamid: transport.wamid, text });
    } catch {
      // The notice was sent; only its copy in the desk history is missing.
    }
  }
  return sanitizedTransportResult(event, channel, transport);
}

// Each channel answers `null` when the municipality does not use it for this notice (channel off, no template or switch for the
// notice, no contact to reach), so only the channels in use leave a result in the request history.
async function tryWhatsapp({ event, request, followUp }, dependencies) {
  if (!followUp.phone) return null;
  const channel = NotificationChannel.WHATSAPP;
  const raw = await dependencies.loadWhatsappConfig(request.municipality_id);
  if (!usesWhatsapp(raw)) return null;
  const resolved = await dependencies.resolveTemplate(request.municipality_id, event);
  if (!resolved.ok && resolved.code === DeliveryCode.NOT_CONFIGURED) return null;
  if (!resolved.ok) return { event, channel, ...deliveryFailure(DeliveryStatus.SKIPPED, resolved.code) };
  if (!toE164Brazil(followUp.phone)) return { event, channel, ...deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.INVALID_RECIPIENT) };
  const runtime = getRuntimeConfig(raw);
  if (!isWhatsappReady(runtime)) return { event, channel, ...deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.NOT_CONFIGURED) };
  return deliverWhatsapp({ event, request, phone: followUp.phone, runtime, template: resolved.template }, dependencies);
}

async function tryEmail({ event, municipalityId, toEmail, buildMessage }, dependencies) {
  if (!toEmail) return null;
  const channel = NotificationChannel.EMAIL;
  const resolved = await dependencies.resolveEmailUse({ municipalityId, use: event });
  if (!resolved.ok && resolved.code === DeliveryCode.CHANNEL_DISABLED) return null;
  if (!resolved.ok) return { event, channel, ...deliveryFailure(DeliveryStatus.SKIPPED, resolved.code) };
  const identity = await dependencies.loadEmailIdentity(municipalityId);
  const quota = await dependencies.consumeQuota(channel, municipalityId);
  if (!quota.allowed) return { event, channel, ...deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.QUOTA_UNAVAILABLE) };
  const transport = await dependencies.sendEmail({ toEmail, message: { ...identity, ...buildMessage() } });
  return sanitizedTransportResult(event, channel, transport);
}

const emailDependencies = { resolveEmailUse, loadEmailIdentity: loadEmailIdentityParams, consumeQuota: checkAndConsumeQuota, sendEmail };
const accreditationEmailByStatus = Object.freeze({
  [AccessRequestStatus.APPROVED]: AccreditationEmailUse.APPROVED,
  [AccessRequestStatus.REJECTED]: AccreditationEmailUse.REJECTED,
});

export function dispatchAccreditationEmail(request) {
  const event = accreditationEmailByStatus[request.status];
  if (!event) return null;
  return attempt(event, NotificationChannel.EMAIL, () => tryEmail({ event, municipalityId: request.municipality_id, toEmail: request.email,
    buildMessage: () => buildAccreditationEmail(event, request, readPublicUrl().url || publicOrigin(process.env.RENDER_EXTERNAL_URL)),
  }, emailDependencies));
}

// Only the fields used in the SMS text are shared with the sender.
function smsNoticeData(event, request) {
  const data = { protocol: request.protocol, ...notificationSchedule(request) };
  if (event === NotificationEvent.DOCUMENTS_REVIEWED) return { ...data, ...request.document_notice };
  if (event === NotificationEvent.REQUEST_REJECTED) {
    const { type, reason } = rejectionNoticeFields(request);
    return { ...data, requestType: type, reason };
  }
  return data;
}

async function trySms({ event, request, followUp }, dependencies) {
  if (!followUp.phone) return null;
  const sent = await dependencies.sendSms({ municipalityId: request.municipality_id, use: event, phone: followUp.phone, data: smsNoticeData(event, request) });
  if (sent?.status === DeliveryStatus.SKIPPED && sent.code === DeliveryCode.CHANNEL_DISABLED) return null;
  return sanitizedTransportResult(event, NotificationChannel.SMS, sent);
}

// Only a request whose tutor turned follow-up on is notified.
export async function dispatchNotification({ event, request }, overrides = {}) {
  if (!Object.values(NotificationEvent).includes(event)) return [];
  const followUp = (request.workflow_data || request.workflowData || {}).followUp;
  if (followUp?.enabled !== true) return [];
  const dependencies = {
    ...emailDependencies,
    loadWhatsappConfig: getMunicipalityWhatsappConfig,
    resolveTemplate: resolveActiveTemplate,
    markTemplateStatus: markCatalogTemplateStatus,
    sendWhatsapp: sendWhatsappTemplateComponents,
    sendSms: sendSmsUse,
    recordWhatsappNotice,
    ...overrides,
  };
  // Every channel the municipality uses for this notice sends on its own: a failure in one never stops the others.
  const input = { event, request, followUp };
  const results = await Promise.all([
    attempt(event, NotificationChannel.EMAIL, () => tryEmail({ event, municipalityId: request.municipality_id, toEmail: followUp.email,
      buildMessage: () => buildNoticeEmail(event, request),
    }, dependencies)),
    attempt(event, NotificationChannel.WHATSAPP, () => tryWhatsapp(input, dependencies)),
    attempt(event, NotificationChannel.SMS, () => trySms(input, dependencies)),
  ]);
  return results.filter(Boolean);
}
