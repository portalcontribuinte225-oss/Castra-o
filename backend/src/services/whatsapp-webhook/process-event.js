import { createHash } from "node:crypto";
import { findWhatsappMunicipality } from "../../repositories/whatsapp-events.js";
import { findFlowRequest, saveInboundWhatsappMessage, saveWhatsappStatus } from "../../repositories/whatsapp-messages.js";

const ADMIN_FIELDS = new Set(["account_update", "phone_number_quality_update", "message_template_status_update"]);
const MEDIA_TYPES = new Set(["image", "document", "audio", "video", "sticker"]);
// Confirmation of delivery remains valid if a delayed or conflicting status arrives later.
const STATUS_ORDER = Object.freeze(["sent", "failed", "delivered", "read"]);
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

async function linkFlowReply(client, message, municipalityId, phone) {
  if (!phone || message.type !== "interactive" || message.interactive?.type !== "nfm_reply") return null;
  const response = string(message.interactive.nfm_reply?.response_json);
  const token = string(parseJson(response)?.flow_token);
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return findFlowRequest(client, { municipalityId, phone, tokenHash });
}

async function processMessages(client, municipalityId, value) {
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
    await saveInboundWhatsappMessage(client, {
      wamid, municipalityId, phone, type, profileName: string(profile?.profile?.name),
      occurredAt: timestamp(message.timestamp), content: message,
      text: type === "text" ? string(message.text?.body) : null,
      mediaId: string(media?.id), mimeType: string(media?.mime_type), filename: string(media?.filename),
      requestId: await linkFlowReply(client, message, municipalityId, phone),
    });
  }

  for (const receipt of items(value.statuses)) {
    const wamid = string(receipt?.id);
    const status = receipt?.status;
    if (!wamid || !STATUS_ORDER.includes(status)) continue;
    await saveWhatsappStatus(client, {
      wamid, municipalityId, status, phone: string(receipt.recipient_id),
      occurredAt: timestamp(receipt.timestamp), content: receipt,
    }, STATUS_ORDER);
  }
}

export async function processWhatsappEvent(client, payload) {
  const body = parseJson(payload.toString("utf8"));
  if (body === undefined) return { error: "invalid_json" };
  if (body?.object !== "whatsapp_business_account" || !Array.isArray(body.entry)) return { error: "invalid_envelope" };

  const alerts = [];
  const unassociatedChanges = [];
  for (const [entryIndex, entry] of body.entry.entries()) {
    for (const [changeIndex, change] of items(entry?.changes).entries()) {
      if (ADMIN_FIELDS.has(change?.field)) alerts.push(change.field);
      if (change?.field !== "messages") continue;
      const phoneNumberId = string(change.value?.metadata?.phone_number_id);
      const municipalityId = phoneNumberId && await findWhatsappMunicipality(client, phoneNumberId);
      if (!municipalityId) {
        unassociatedChanges.push({ entryIndex, changeIndex });
        continue;
      }
      await processMessages(client, municipalityId, change.value);
    }
  }
  return { unassociatedChanges, alerts };
}
