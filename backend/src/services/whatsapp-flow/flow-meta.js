import crypto from "node:crypto";
import { graphApiBase } from "../whatsapp.js";

const META_TIMEOUT_MS = 5000;
const FLOW_FIELDS = "id,status,endpoint_uri,validation_errors,health_status,application,whatsapp_business_account";

// One call to the Graph API with the municipality's token. With the App Secret it also proves the secret belongs to the token's app
// (appsecret_proof). The answer stays here: callers read only the fields they need, and nothing of it reaches a screen as it came.
async function graph(runtime, path, { method = "GET", query = {}, form, json, multipart, appSecret, fetchImpl = globalThis.fetch } = {}) {
  const params = new URLSearchParams(query);
  if (appSecret) params.set("appsecret_proof", crypto.createHmac("sha256", appSecret).update(runtime.accessToken).digest("hex"));
  const search = params.toString();
  try {
    const response = await fetchImpl(`${graphApiBase(runtime)}/${path}${search ? `?${search}` : ""}`, {
      method,
      headers: { Authorization: `Bearer ${runtime.accessToken}`,
        ...(form || json ? { "Content-Type": json ? "application/json" : "application/x-www-form-urlencoded" } : {}) },
      ...(json ? { body: JSON.stringify(json) } : {}),
      ...(multipart ? { body: multipart } : {}),
      ...(form ? { body: new URLSearchParams(form).toString() } : {}),
      signal: AbortSignal.timeout(META_TIMEOUT_MS),
      redirect: "error",
    });
    const payload = await response.json().catch(() => null);
    return { ok: response.ok, payload };
  } catch {
    return { ok: false, payload: null };
  }
}

// The public key the Meta keeps for the number, which the WhatsApp app uses to close what it sends to the endpoint.
export async function readNumberPublicKey(runtime, options) {
  const { ok, payload } = await graph(runtime, `${encodeURIComponent(runtime.phoneNumberId)}/whatsapp_business_encryption`, options);
  const entry = Array.isArray(payload?.data) ? payload.data[0] : null;
  return { ok, key: typeof entry?.business_public_key === "string" ? entry.business_public_key : "" };
}

export async function saveNumberPublicKey(runtime, publicKey, options) {
  const { ok } = await graph(runtime, `${encodeURIComponent(runtime.phoneNumberId)}/whatsapp_business_encryption`, {
    ...options, method: "POST", form: { business_public_key: publicKey },
  });
  return { ok };
}

export async function readFlow(runtime, flowId, options) {
  const { ok, payload } = await graph(runtime, encodeURIComponent(flowId), { ...options, query: { fields: FLOW_FIELDS } });
  return { ok: ok && payload?.id === flowId, flow: ok ? payload : null };
}

// The app of the token, read with the App Secret: a secret of another app makes the Meta refuse the call.
export async function readTokenApp(runtime, appSecret, options) {
  if (!appSecret) return { ok: false, appId: "" };
  const { ok, payload } = await graph(runtime, "app", { ...options, query: { fields: "id" }, appSecret });
  return { ok: ok && typeof payload?.id === "string", appId: typeof payload?.id === "string" ? payload.id : "" };
}

// Only the publication result and numeric Graph errors may leave this adapter.
export async function publishFlow(runtime, flowId, options) {
  const { ok, payload } = await graph(runtime, `${encodeURIComponent(flowId)}/publish`, { ...options, method: "POST" });
  const code = Number.isSafeInteger(payload?.error?.code) ? payload.error.code : null;
  const subcode = Number.isSafeInteger(payload?.error?.error_subcode) ? payload.error.error_subcode : null;
  return { published: ok && payload?.success === true, code, subcode };
}

// This adapter never publishes a calendar. Only an error code or a schema location may reach the administrator.
async function calendarWrite(runtime, path, body, options) {
  const { ok, payload } = await graph(runtime, path, { ...options, method: "POST", ...body });
  const issue = payload?.validation_errors?.[0];
  const code = [payload?.error?.code, payload?.error?.error_subcode].filter(Number.isSafeInteger).join("/");
  const location = [issue?.error_type, issue?.line_start, issue?.column_start].filter(v => /^[A-Z_0-9]+$/.test(String(v))).join(" ");
  return { ok: ok && !issue && Boolean(payload?.id || payload?.success === true), id: payload?.id, reason: location || code };
}

export function createCalendarDraft(runtime, name, endpoint, options) {
  return calendarWrite(runtime, encodeURIComponent(runtime.wabaId) + "/flows", {
    json: { name, categories: ["APPOINTMENT_BOOKING"], endpoint_uri: endpoint },
  }, options);
}

export function connectCalendarDraft(runtime, id, applicationId, endpoint, options) {
  return calendarWrite(runtime, encodeURIComponent(id), { json: { application_id: applicationId, endpoint_uri: endpoint } }, options);
}

export function uploadCalendarDraft(runtime, id, json, options) {
  const multipart = new FormData();
  multipart.set("name", "flow.json");
  multipart.set("asset_type", "FLOW_JSON");
  multipart.set("file", new Blob([json], { type: "application/json" }), "flow.json");
  return calendarWrite(runtime, encodeURIComponent(id) + "/assets", { multipart }, options);
}
