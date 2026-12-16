import { lockPreference } from "../../repositories/whatsapp-protection.js";
import { noticePhones, preferenceCommand } from "../whatsapp-chat/preferences.js";
import { isFundai } from "../whatsapp-chat/scope.js";
import { redactFields } from "./privacy.js";
import { processProtectionAlert } from "./protection-alerts.js";
import { createHash } from "node:crypto";
import { findWhatsappMunicipality } from "../../repositories/whatsapp-events.js";
import { WHATSAPP_STATUS_ORDER, findFlowRequest, saveInboundWhatsappMessage, saveWhatsappStatus } from "../../repositories/whatsapp-messages.js";
import { routeWhatsappInboundMessage } from "../whatsapp-start/start-inbound.js";

const ADMIN_FIELDS = new Set(["account_update", "phone_number_quality_update", "message_template_status_update"]);
const MEDIA_TYPES = new Set(["image", "document", "audio", "video", "sticker"]);
const items = (value) => Array.isArray(value) ? value : [];
const string = (value) => typeof value === "string" && value.length ? value : null;

function parseJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function timestamp(value) {
  if (!/^\d+$/.test(String(value ?? ""))) return null;
  const date = new Date(Number(value) * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
}

const isFlowReply = (message) => message.type === "interactive" && message.interactive?.type === "nfm_reply";

async function linkFlowReply(client, message, municipalityId, phone) {
  if (!phone || !isFlowReply(message)) return null;
  const response = string(message.interactive.nfm_reply?.response_json);
  const token = string(parseJson(response)?.flow_token);
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return findFlowRequest(client, { municipalityId, phone, tokenHash });
}

async function processMessages(client, { municipality_id: municipalityId, start, active, slug, waba_id: wabaId }, phoneNumberId, value, counts) {
  if (isFundai(slug, wabaId)) redactFields(value);
  const contacts = items(value.contacts);
  for (const message of items(value.messages)) {
    const wamid = string(message?.id);
    if (!wamid) continue;
    const phone = string(message.from);
    const senderId = string(message.from_user_id);
    const profile = contacts.find((contact) => (phone && contact?.wa_id === phone)
      || (senderId && contact?.user_id === senderId));
    const type = string(message.type);
    const media = MEDIA_TYPES.has(type) ? message[type] : null;
    const occurredAt = timestamp(message.timestamp);
    if (isFundai(slug, wabaId) && phone && type === "text" && preferenceCommand(message.text?.body) !== null) {
      await lockPreference(client, municipalityId, noticePhones(phone));
    }
    const messageId = await saveInboundWhatsappMessage(client, {
      wamid, municipalityId, phone, type, profileName: string(profile?.profile?.name), occurredAt, content: message,
      text: type === "text" ? string(message.text?.body) : string(media?.caption),
      mediaId: string(media?.id), mimeType: string(media?.mime_type), filename: string(media?.filename),
      requestId: await linkFlowReply(client, message, municipalityId, phone),
    });
    if (!messageId) {
      counts.duplicateInboundMessages += 1;
      continue;
    }
    const action = await routeWhatsappInboundMessage(client, { municipalityId, phone, messageId, type, occurredAt }, {
      start, active, slug, wabaId, phoneNumberId, message, flowReply: isFlowReply(message), now: new Date(),
    });
    if (action) counts.startActions[action] = (counts.startActions[action] ?? 0) + 1;
    counts.storedInboundMessages += 1;
  }

  for (const receipt of items(value.statuses)) {
    const wamid = string(receipt?.id);
    const status = receipt?.status;
    if (!wamid || !WHATSAPP_STATUS_ORDER.includes(status)) continue;
    await saveWhatsappStatus(client, {
      wamid, municipalityId, status, phone: string(receipt.recipient_id),
      occurredAt: timestamp(receipt.timestamp), content: receipt,
    });
    counts.deliveryStatuses[status] = (counts.deliveryStatuses[status] ?? 0) + 1;
  }
}

export async function processWhatsappEvent(client, payload) {
  const body = parseJson(payload.toString("utf8"));
  if (body === undefined) return { error: "invalid_json" };
  if (body?.object !== "whatsapp_business_account" || !Array.isArray(body.entry)) return { error: "invalid_envelope" };

  const alerts = [];
  const unassociatedChanges = [];
  const counts = {
    associatedChanges: 0, missingPhoneNumberId: 0, storedInboundMessages: 0, duplicateInboundMessages: 0,
    deliveryStatuses: {}, startActions: {},
  };
  for (const [entryIndex, entry] of body.entry.entries()) {
    for (const [changeIndex, change] of items(entry?.changes).entries()) {
      if (ADMIN_FIELDS.has(change?.field)) alerts.push(change.field);
      if (ADMIN_FIELDS.has(change?.field) || change?.field === "message_template_quality_update") {
        await processProtectionAlert(client, entry, change);
      }
      if (change?.field !== "messages") continue;
      const phoneNumberId = string(change.value?.metadata?.phone_number_id);
      const municipality = phoneNumberId && await findWhatsappMunicipality(client, phoneNumberId);
      if (!municipality) {
        unassociatedChanges.push({ entryIndex, changeIndex });
        if (!phoneNumberId) counts.missingPhoneNumberId += 1;
        continue;
      }
      counts.associatedChanges += 1;
      await processMessages(client, municipality, phoneNumberId, change.value, counts);
    }
  }
  return { unassociatedChanges, alerts, counts };
}
