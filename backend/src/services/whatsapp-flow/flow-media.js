import crypto from "node:crypto";
import { decodeDocumentContent, sniffContentType } from "../documents/document-content.js";
import { FlowDeadline } from "./flow-contract.js";

const HMAC_BYTES = 10;
// The largest file the Flow's pickers send (25 MiB); anything bigger is refused before it is read.
const MAX_FLOW_FILE_BYTES = 25 * 1024 * 1024;

export const FlowMediaIssue = Object.freeze({ UNAVAILABLE: "unavailable", INVALID: "invalid" });
const mediaError = (issue, { cause, status } = {}) => Object.assign(new Error("Arquivo do Flow recusado.", { cause }), { issue, status });
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("base64");

// A file picked in the Flow, as the Meta describes it: downloaded from its CDN, checked (hash, HMAC) and opened with AES-256-CBC.
export async function readFlowMedia(item, { fetchImpl = globalThis.fetch, timeoutMs = FlowDeadline.MEDIA_MS } = {}) {
  const metadata = item?.encryption_metadata || {};
  let url;
  try { url = new URL(String(item?.cdn_url || "")); } catch { throw mediaError(FlowMediaIssue.INVALID); }
  if (url.protocol !== "https:") throw mediaError(FlowMediaIssue.INVALID);
  let encrypted;
  try {
    const response = await fetchImpl(url.href, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw mediaError(FlowMediaIssue.UNAVAILABLE, { status: response.status });
    encrypted = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    throw error.issue ? error : mediaError(FlowMediaIssue.UNAVAILABLE, { cause: error });
  }
  try {
    if (encrypted.length <= HMAC_BYTES || encrypted.length > MAX_FLOW_FILE_BYTES + HMAC_BYTES + 16) throw new Error("size");
    if (sha256(encrypted) !== metadata.encrypted_hash) throw new Error("hash");
    const iv = Buffer.from(String(metadata.iv), "base64");
    const ciphertext = encrypted.subarray(0, -HMAC_BYTES);
    const mac = crypto.createHmac("sha256", Buffer.from(String(metadata.hmac_key), "base64")).update(iv).update(ciphertext).digest().subarray(0, HMAC_BYTES);
    if (!crypto.timingSafeEqual(mac, encrypted.subarray(-HMAC_BYTES))) throw new Error("hmac");
    const decipher = crypto.createDecipheriv("aes-256-cbc", Buffer.from(String(metadata.encryption_key), "base64"), iv);
    const bytes = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    if (sha256(bytes) !== metadata.plaintext_hash) throw new Error("plaintext");
    return { fileName: String(item.file_name || "documento").replace(/[\r\n\\/]/g, "_").slice(0, 180), bytes };
  } catch {
    throw mediaError(FlowMediaIssue.INVALID);
  }
}

// The file as an attachment of the site: a data URL of its real type, checked against what the document accepts (type and size).
// Answers the upload or the reason it is refused, in the words the server already uses.
export function flowFileAsUpload({ fileName, bytes }, definition) {
  const fileType = sniffContentType(bytes);
  if (!fileType) return { error: "Envie um arquivo PDF ou imagem válido." };
  try {
    const content = decodeDocumentContent({ dataUrl: `data:${fileType};base64,${bytes.toString("base64")}` }, definition);
    return { upload: { documentId: definition.id, documentName: definition.name || "Documento", fileName, fileType: content.contentType,
      fileSize: content.size, dataUrl: content.dataUrl } };
  } catch (error) {
    return { error: error.message };
  }
}
