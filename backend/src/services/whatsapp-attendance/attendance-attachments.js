import { ATTENDANCE_ATTACHMENT_MAX_BYTES, ATTENDANCE_ATTACHMENT_TYPES } from "../../../../shared/whatsapp-attendance-contract.js";

const CAPTION_MAX_LENGTH = 1024;
const FILENAME_MAX_LENGTH = 120;
// The first bytes each accepted type must start with: the type the screen declares is never trusted on its own.
const SIGNATURES = Object.freeze({
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d],
});
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function cleanFilename(value, mimeType) {
  const base = String(value || "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"]/g, "").trim().slice(0, FILENAME_MAX_LENGTH);
  return base || (mimeType === "application/pdf" ? "documento.pdf" : "imagem");
}

// A file sent from the desk: JPG, PNG or PDF up to the size limit, given as base64 (a data URL is accepted). Answers the bytes ready
// for Meta, or the reason the file was refused.
export function readAttendanceAttachment(body = {}) {
  const mimeType = String(body.mimeType || "");
  const kind = ATTENDANCE_ATTACHMENT_TYPES[mimeType];
  if (!kind) return { error: "Envie uma imagem JPG ou PNG, ou um PDF." };
  const encoded = String(body.data || "").replace(/^data:[^;,]+;base64,/, "").replace(/\s/g, "");
  if (!encoded || !BASE64.test(encoded) || encoded.length > Math.ceil(ATTENDANCE_ATTACHMENT_MAX_BYTES / 3) * 4) {
    return { error: "Envie um arquivo de até 5 MB." };
  }
  const buffer = Buffer.from(encoded, "base64");
  if (!buffer.length || buffer.length > ATTENDANCE_ATTACHMENT_MAX_BYTES) return { error: "Envie um arquivo de até 5 MB." };
  if (!SIGNATURES[mimeType].every((byte, index) => buffer[index] === byte)) return { error: "O conteúdo do arquivo não corresponde ao tipo informado." };
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  if (caption.length > CAPTION_MAX_LENGTH) return { error: `Escreva a legenda com até ${CAPTION_MAX_LENGTH} caracteres.` };
  return { kind, mimeType, buffer, filename: cleanFilename(body.filename, mimeType), caption };
}
