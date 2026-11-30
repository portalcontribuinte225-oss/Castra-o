import { pool } from "../../db/index.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { hasVisibleAttendance } from "../../repositories/whatsapp-attendances.js";
import { findMessage } from "../../repositories/whatsapp-messages.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { fetchWhatsappMedia } from "../whatsapp-cloud-messages.js";
import { visibilityScope } from "./attendance-access.js";

// Files the browser may open in the page. Anything else is downloaded as plain bytes, so a file sent by a citizen can never run as a
// page of the system.
const INLINE_TYPES = new Set([
  "image/jpeg", "image/png", "image/webp", "application/pdf",
  "audio/ogg", "audio/mpeg", "audio/aac", "audio/mp4", "audio/amr", "video/mp4", "video/3gpp",
]);

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function downloadName(message) {
  const name = String(message.filename || "").replace(/[^\w.\- ]/g, "").trim().slice(0, 120);
  return name || "arquivo";
}

// A file of a message, served only to who sees an attendance of that contact. Meta keeps files for a limited time; after that the
// file is simply not available.
export async function loadAttendanceMedia(actor, messageId, { database = pool, fetchMedia = fetchWhatsappMedia } = {}) {
  if (!isUuid(messageId)) throw httpError(404, "Arquivo não encontrado.");
  const message = await findMessage(database, { id: messageId, municipalityId: actor.municipalityId });
  if (!message?.media_id || !message.phone) throw httpError(404, "Arquivo não encontrado.");
  if (!(await hasVisibleAttendance(database, { municipalityId: actor.municipalityId, phone: message.phone, scope: visibilityScope(actor) }))) {
    throw httpError(404, "Arquivo não encontrado.");
  }
  const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(actor.municipalityId, database));
  const file = await fetchMedia(runtime, message.media_id);
  if (file.tooLarge) throw httpError(413, "O arquivo é grande demais para abrir aqui.");
  if (!file.ok) throw httpError(502, "O arquivo não está mais disponível no WhatsApp.");
  const declared = String(file.mimeType || message.mime_type || "").split(";")[0].trim().toLowerCase();
  const inline = INLINE_TYPES.has(declared);
  return {
    buffer: file.buffer,
    contentType: inline ? declared : "application/octet-stream",
    disposition: `${inline ? "inline" : "attachment"}; filename="${downloadName(message)}"`,
  };
}
