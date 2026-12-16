import { confidentialText } from "./whatsapp-chat/sensitive-content.js";
import { DeliveryCode, DeliveryStatus } from "../../../shared/notification-contract.js";
import { deliveryFailure } from "./notifications/delivery-result.js";
import { graphApiBase, pilotRuntime, postWhatsappMessage, postWhatsappServiceMessage } from "./whatsapp.js";

// Meta refuses free text outside the customer service window with this code.
const WINDOW_CLOSED_ERROR = 131047;
const TEXT_TIMEOUT_MS = 5000;
const MEDIA_TIMEOUT_MS = 20000;
// The largest received file the desk opens; bigger ones stay on the phone of the person who sent them.
export const MAX_RECEIVED_MEDIA_BYTES = 16 * 1024 * 1024;

// The conversation key is the citizen's WhatsApp id: the international number, digits only.
export const isWhatsappRecipient = (phone) => /^\d{8,15}$/.test(String(phone || ""));
const recipient = (phone) => (isWhatsappRecipient(phone) ? String(phone) : "");

function failure(result) {
  if (result.transportCode) return deliveryFailure(DeliveryStatus.FAILED, result.transportCode);
  if (result.errorCode === WINDOW_CLOSED_ERROR) return { ...deliveryFailure(DeliveryStatus.FAILED, DeliveryCode.PROVIDER_REJECTED), windowClosed: true };
  return deliveryFailure(DeliveryStatus.FAILED, result.httpStatus === 429 ? DeliveryCode.RATE_LIMITED : DeliveryCode.PROVIDER_REJECTED);
}

async function sendMessage(runtime, phone, content, options) {
  const to = recipient(phone);
  if (!to) return deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.INVALID_RECIPIENT);
  if (!runtime.accessToken || !runtime.phoneNumberId) return deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.NOT_CONFIGURED);
  const result = await postWhatsappServiceMessage(runtime, to, content, options);
  return result.ok ? { status: DeliveryStatus.SENT, wamid: result.wamid } : failure(result);
}

// A plain text message; a link in it stays text, without a preview.
export function textMessageContent(text) {
  return { type: "text", text: { body: text, preview_url: false } };
}

export function sendWhatsappText(runtime, phone, text, { fetchImpl } = {}) {
  return sendMessage(runtime, phone, textMessageContent(text), { fetchImpl, timeoutMs: TEXT_TIMEOUT_MS });
}

// `kind` is the WhatsApp message type of the file (image or document); a document keeps its file name.
export function sendWhatsappMedia(runtime, phone, { kind, mediaId, filename, caption }, { fetchImpl } = {}) {
  const media = { id: mediaId, ...(caption ? { caption } : {}), ...(kind === "document" && filename ? { filename } : {}) };
  return sendMessage(runtime, phone, { type: kind, [kind]: media }, { fetchImpl, timeoutMs: TEXT_TIMEOUT_MS });
}

// Uploads a file to Meta, which answers with the id used to send it. The file itself is never kept by the system.
export async function uploadWhatsappMedia(runtime, { buffer, mimeType, filename }, { fetchImpl = globalThis.fetch } = {}) {
  if (!runtime.accessToken || !runtime.phoneNumberId) return deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.NOT_CONFIGURED);
  if (pilotRuntime(runtime) && confidentialText(filename)) return deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.WHATSAPP_PRIVATE_DATA);
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mimeType);
  form.append("file", new Blob([buffer], { type: mimeType }), filename);
  try {
    const response = await fetchImpl(`${graphApiBase(runtime)}/${runtime.phoneNumberId}/media`, {
      method: "POST", headers: { Authorization: `Bearer ${runtime.accessToken}` }, body: form, signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS),
    });
    const payload = response.ok ? await response.json().catch(() => null) : null;
    if (typeof payload?.id === "string" && payload.id) return { status: DeliveryStatus.SENT, mediaId: payload.id };
    return deliveryFailure(DeliveryStatus.FAILED, response.status === 429 ? DeliveryCode.RATE_LIMITED : DeliveryCode.PROVIDER_REJECTED);
  } catch (error) {
    return deliveryFailure(DeliveryStatus.FAILED, ["AbortError", "TimeoutError"].includes(error?.name) ? DeliveryCode.TIMEOUT : DeliveryCode.TRANSPORT_FAILED);
  }
}

// Tells Meta the message was read, so the citizen sees it. A failure changes nothing in the desk.
export async function markWhatsappRead(runtime, wamid, { fetchImpl } = {}) {
  if (!runtime.accessToken || !runtime.phoneNumberId || !wamid) return false;
  const result = await postWhatsappMessage(runtime, { messaging_product: "whatsapp", status: "read", message_id: wamid }, { fetchImpl, timeoutMs: TEXT_TIMEOUT_MS });
  return result.ok;
}

// Downloads a file received or sent through the number: Meta first answers where it is, then serves it with the same token.
export async function fetchWhatsappMedia(runtime, mediaId, { fetchImpl = globalThis.fetch } = {}) {
  if (!runtime.accessToken || !mediaId) return { ok: false, code: DeliveryCode.NOT_CONFIGURED };
  const headers = { Authorization: `Bearer ${runtime.accessToken}` };
  try {
    const described = await fetchImpl(`${graphApiBase(runtime)}/${encodeURIComponent(mediaId)}`, { headers, signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS) });
    const info = described.ok ? await described.json().catch(() => null) : null;
    if (typeof info?.url !== "string" || !info.url.startsWith("https://")) return { ok: false, code: DeliveryCode.PROVIDER_REJECTED };
    if (Number(info.file_size) > MAX_RECEIVED_MEDIA_BYTES) return { ok: false, tooLarge: true };
    const file = await fetchImpl(info.url, { headers, signal: AbortSignal.timeout(MEDIA_TIMEOUT_MS) });
    if (!file.ok) return { ok: false, code: DeliveryCode.PROVIDER_REJECTED };
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > MAX_RECEIVED_MEDIA_BYTES) return { ok: false, tooLarge: true };
    return { ok: true, buffer, mimeType: typeof info.mime_type === "string" ? info.mime_type : "" };
  } catch (error) {
    return { ok: false, code: ["AbortError", "TimeoutError"].includes(error?.name) ? DeliveryCode.TIMEOUT : DeliveryCode.TRANSPORT_FAILED };
  }
}
