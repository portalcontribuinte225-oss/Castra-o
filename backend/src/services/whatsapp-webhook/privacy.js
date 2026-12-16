import { hashFlowToken } from "../whatsapp-flow/flow-session.js";
import { findWhatsappMunicipality } from "../../repositories/whatsapp-events.js";
import { findOpenAttendanceId } from "../../repositories/whatsapp-attendances.js";
import { chatConfigured, isFundai, isFundaiAccount } from "../whatsapp-chat/scope.js";
import { readStartSettings } from "../whatsapp-start/start-settings.js";

export const hiddenNumber = "[número ocultado]";
// Mask CPF-like sequences conservatively, even when the check digits are invalid.
// Never scan routing identifiers, protocols with a slash, interactive IDs or tokens.
export function maskNumbers(text) {
  return typeof text === "string"
    ? text.replace(/(?<!\d)(?:\d{3}[. ]?\d{3}[. ]?\d{3}[-. ]?\d{2}|\d(?:[ -]?\d){12,18})(?!\d)/g, hiddenNumber)
    : text;
}

export function redactFields(value) {
  let changed = false;
  function mask(obj, key) {
    if (typeof obj?.[key] !== "string") return;
    const next = maskNumbers(obj[key]);
    if (next === obj[key]) return;
    obj[key] = next;
    changed = true;
  }
  if (Array.isArray(value?.contacts)) for (const contact of value.contacts) mask(contact?.profile, "name");
  if (Array.isArray(value?.messages)) for (const item of value.messages) {
    const flow = item?.interactive?.nfm_reply;
    if (typeof flow?.response_json === "string") {
      let params;
      try { params = JSON.parse(flow.response_json); } catch { /* Ignore malformed replies. */ }
      if (typeof params?.calendar_receipt === "string" && typeof params.flow_token === "string") {
        flow.response_json = JSON.stringify({ calendar_receipt: params.calendar_receipt, calendar_hash: hashFlowToken(params.flow_token) });
        changed = true;
      }
    }
    mask(item?.text, "body");
    for (const key of ["image", "document", "video", "audio"]) {
      mask(item?.[key], "caption");
      mask(item?.[key], "filename");
    }
  }
  return changed;
}

// Called only after validating the signature against the original bytes. For normal
// chat messages and all other accounts the queue keeps the exact original payload.
export async function privatePayload(database, raw) {
  let body;
  try { body = JSON.parse(raw.toString("utf8")); } catch { return raw; }
  if (body?.object !== "whatsapp_business_account" || !Array.isArray(body.entry)) return raw;
  let changed = false;
  for (const entry of body.entry) {
    if (!isFundaiAccount(entry?.id) || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (change?.field !== "messages") continue;
      const value = change.value;
      const id = value?.metadata?.phone_number_id;
      if (typeof id !== "string" || !Array.isArray(value.messages)) continue;
      const files = value.messages.filter(m => ["image", "document"].includes(m?.type) && m[m.type]?.id && typeof m.from === "string");
      const copy = structuredClone(value);
      const masked = redactFields(copy);
      if (!masked && !files.length) continue;
      const city = await findWhatsappMunicipality(database, id);
      if (!isFundai(city?.slug, city?.waba_id)) continue;
      if (masked) {
        redactFields(value);
        changed = true;
      }
      // The simplified intake accepts no files. Retain media only in a human conversation.
      if (!chatConfigured({ slug: city.slug, wabaId: city.waba_id, start: readStartSettings(city.start) })) continue;
      for (const file of files) {
        if (await findOpenAttendanceId(database, city.municipality_id, file.from)) continue;
        file[file.type] = { withheld: true };
        changed = true;
      }
    }
  }
  return changed ? Buffer.from(JSON.stringify(body)) : raw;
}
