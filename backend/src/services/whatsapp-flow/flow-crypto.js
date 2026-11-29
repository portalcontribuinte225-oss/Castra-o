import crypto from "node:crypto";
import { ServerCredential } from "../../../../shared/server-credential-contract.js";
import { readServerCredential } from "../server-credentials.js";
import { FlowHttpStatus } from "./flow-contract.js";

const GCM_TAG_BYTES = 16;
const PEM_PATTERN = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]+-----END [A-Z ]*PRIVATE KEY-----/;

const flowError = (status) => Object.assign(new Error("Requisição do Flow recusada."), { status });

// The App Secret signs every request; the private key opens them. Both live only in the server's variables.
export function readFlowCredentials(env = process.env) {
  const appSecret = readServerCredential(ServerCredential.WHATSAPP_APP_SECRET, (value) => value.length >= 16, env).value;
  // A PEM kept in one line of a variable has its line breaks written as \n.
  const pem = readServerCredential(ServerCredential.WHATSAPP_FLOW_PRIVATE_KEY, (value) => PEM_PATTERN.test(value.replace(/\\n/g, "\n")), env).value
    .replace(/\\n/g, "\n");
  const passphrase = String(env?.[ServerCredential.WHATSAPP_FLOW_PRIVATE_KEY_PASSPHRASE] ?? "");
  return { appSecret, privateKey: pem, passphrase };
}

// X-Hub-Signature-256: the HMAC-SHA256 of the raw body with the App Secret, compared in constant time.
export function verifyFlowSignature(rawBody, header, appSecret) {
  const match = /^sha256=([0-9a-f]{64})$/i.exec(String(header || ""));
  if (!match || !appSecret) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(match[1], "hex"));
}

// Opens a request: the AES key with the RSA private key (OAEP, SHA-256), the payload with AES-GCM (the tag at the end).
export function decryptFlowRequest(body, { privateKey, passphrase }) {
  try {
    const key = crypto.createPrivateKey({ key: privateKey, ...(passphrase ? { passphrase } : {}) });
    const aesKey = crypto.privateDecrypt({ key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
      Buffer.from(String(body.encrypted_aes_key), "base64"));
    const data = Buffer.from(String(body.encrypted_flow_data), "base64");
    const iv = Buffer.from(String(body.initial_vector), "base64");
    const decipher = crypto.createDecipheriv(`aes-${aesKey.length * 8}-gcm`, aesKey, iv);
    decipher.setAuthTag(data.subarray(-GCM_TAG_BYTES));
    const text = Buffer.concat([decipher.update(data.subarray(0, -GCM_TAG_BYTES)), decipher.final()]).toString("utf8");
    return { payload: JSON.parse(text), aesKey, iv };
  } catch {
    throw flowError(FlowHttpStatus.DECRYPTION_FAILED);
  }
}

// Closes an answer with the same key and the IV with every bit flipped, the tag appended, in Base64.
export function encryptFlowResponse(response, { aesKey, iv }) {
  const flipped = Buffer.from(iv.map((byte) => ~byte & 0xff));
  const cipher = crypto.createCipheriv(`aes-${aesKey.length * 8}-gcm`, aesKey, flipped);
  return Buffer.concat([cipher.update(JSON.stringify(response), "utf8"), cipher.final(), cipher.getAuthTag()]).toString("base64");
}
