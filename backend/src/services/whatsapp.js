import { confidentialMessage } from "./whatsapp-chat/sensitive-content.js";
import { isFundai, isFundaiAccount } from "./whatsapp-chat/pilot.js";
import { calendarRejection } from "./whatsapp-chat/calendar-delivery.js";
import { pool } from "../db/index.js";
import { DeliveryStatus, DeliveryCode } from "../../../shared/notification-contract.js";
import { deliveryFailure } from "./notifications/delivery-result.js";
import { readWhatsappToken } from "./whatsapp-credentials.js";

const WHATSAPP_CONFIG_KEY = "whatsapp";
export const GRAPH_API_BASE = "https://graph.facebook.com/v21.0";

// Never derive the tenant from a saved JSON property or a client-supplied setting.
const tenantSlug = Symbol("whatsappTenant");
export const pilotRuntime = runtime => runtime?.pilot === true && isFundaiAccount(runtime.wabaId);
export const graphApiBase = runtime => pilotRuntime(runtime)
  ? "https://graph.facebook.com/v27.0" : GRAPH_API_BASE;

// Meta error codes that say the template itself cannot be sent; the value is the status cached for it.
const TEMPLATE_ERROR_STATUS = Object.freeze({ 132001: "NOT_FOUND", 132015: "PAUSED", 132016: "DISABLED", 132000: "", 132012: "" });

export function toE164Brazil(value = "") {
  const digits = String(value || "").replace(/\D/g, "");
  if (/^\d{10,11}$/.test(digits)) return `55${digits}`;
  return /^55\d{10,11}$/.test(digits) ? digits : "";
}

export async function getMunicipalityWhatsappConfig(municipalityId, database = pool) {
  if (!municipalityId) return {};
  const { rows } = await database.query(
    `SELECT slug, (SELECT value FROM config WHERE key=$1 AND municipality_id=$2) AS value
       FROM municipalities WHERE id=$2`,
    [WHATSAPP_CONFIG_KEY, municipalityId],
  );
  const value = rows[0]?.value;
  return value && typeof value === "object" && !Array.isArray(value) ? { ...value, [tenantSlug]: rows[0].slug } : {};
}

// The only place that hands out a token: the one in the variable the municipality chose, read from the environment.
export function getRuntimeConfig(config = {}, env = process.env, slug = config[tenantSlug]) {
  return {
    ...(isFundai(slug, config.wabaId) && { pilot: true }),
    provider: config.provider || "cloud_api",
    accessToken: readWhatsappToken(config.tokenVariable, env).token,
    phoneNumberId: String(config.phoneNumberId || ""),
    wabaId: String(config.wabaId || ""),
  };
}

async function readJson(response) {
  try {
    return typeof response.json === "function" ? await response.json() : null;
  } catch {
    return null;
  }
}

// Posts one message to the Cloud API. Success carries the Meta id of the message (the `wamid`, "" when the answer has none); a
// refusal carries Meta's error code; a connection failure, the delivery code that explains it.
export async function postWhatsappMessage(config, body, { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) {
  try {
    if (pilotRuntime(config) && confidentialMessage(body)) {
      return { ok: false, transportCode: DeliveryCode.WHATSAPP_PRIVATE_DATA };
    }
    const response = await fetchImpl(`${graphApiBase(config)}/${config.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload = await readJson(response);
    if (!response.ok) {
      const result = { ok: false, httpStatus: response.status, errorCode: Number(payload?.error?.code) };
      if (body.interactive?.type === "flow" && body.interactive.action?.parameters?.mode === "draft") {
        result.calendar = calendarRejection(response.status, payload?.error);
      }
      return result;
    }
    const wamid = payload?.messages?.[0]?.id;
    return { ok: true, wamid: typeof wamid === "string" ? wamid : "" };
  } catch (error) {
    return { ok: false, transportCode: ["AbortError", "TimeoutError"].includes(error?.name) ? DeliveryCode.TIMEOUT : DeliveryCode.TRANSPORT_FAILED };
  }
}

export function postWhatsappServiceMessage(config, phone, content, options) {
  return postWhatsappMessage(config, { messaging_product: "whatsapp", recipient_type: "individual", to: phone, ...content }, options);
}

export async function sendWhatsappTemplateComponents(config, phone, components, options = {}) {
  const to = toE164Brazil(phone);
  if (!to) return deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.INVALID_RECIPIENT);
  if (!config.accessToken || !config.phoneNumberId || !config.templateName || !config.languageCode) {
    return deliveryFailure(DeliveryStatus.SKIPPED, DeliveryCode.NOT_CONFIGURED);
  }
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: config.templateName,
      language: { code: config.languageCode },
      components,
    },
  };
  const result = await postWhatsappMessage(config, body, options);
  if (result.transportCode === DeliveryCode.WHATSAPP_PRIVATE_DATA) return deliveryFailure(DeliveryStatus.SKIPPED, result.transportCode);
  if (result.transportCode) return deliveryFailure(DeliveryStatus.FAILED, result.transportCode);
  if (!result.ok) {
    if (Object.hasOwn(TEMPLATE_ERROR_STATUS, result.errorCode)) {
      return { ...deliveryFailure(DeliveryStatus.FAILED, DeliveryCode.TEMPLATE_UNAVAILABLE), templateStatus: TEMPLATE_ERROR_STATUS[result.errorCode] };
    }
    return deliveryFailure(DeliveryStatus.FAILED, result.httpStatus === 429 ? DeliveryCode.RATE_LIMITED : DeliveryCode.PROVIDER_REJECTED);
  }
  return { status: DeliveryStatus.SENT, wamid: result.wamid };
}
