import crypto from "node:crypto";
import { pool } from "../../db/index.js";
import { assertActiveMunicipality, loadMunicipalityIdentity } from "../../repositories/municipality-identity.js";
import { deleteExpiredFlowSessions, deleteFlowSession, hasActiveFlowSession, insertFlowSession, lockFlowSession, saveFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { FLOW_SESSION_HOURS, FlowHttpStatus } from "./flow-contract.js";
import { BUILDER_PREVIEW_PHONE, isBuilderToken, isPreviewToken } from "./flow-builder-preview.js";

const BRAZIL_PREFIX = "55";
const invalid = (message) => Object.assign(new Error(message), { status: 400 });
const invalidSession = () => Object.assign(new Error("Sessão do Flow inválida ou vencida."), { status: FlowHttpStatus.INVALID_TOKEN });
const sessionExpiry = (now) => new Date(now.getTime() + FLOW_SESSION_HOURS * 3600 * 1000);

export const hashFlowToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// The phone of the conversation as the system keeps it: 11 digits with the area code and the 9, without the country code.
export function flowSessionPhone(value) {
  const digits = onlyPhoneDigits(value);
  const local = digits.length === 13 && digits.startsWith(BRAZIL_PREFIX) ? digits.slice(BRAZIL_PREFIX.length) : digits;
  return isMobilePhone(local) ? local : "";
}

export async function hasActiveContactFlow(client, { municipalityId, phone, now }) {
  const localPhone = flowSessionPhone(phone);
  return Boolean(localPhone && await hasActiveFlowSession(client, { municipalityId, phone: localPhone, now }));
}

// A session for one Flow sent to one phone of an active municipality. The token goes only to whoever creates it.
export async function createFlowSession({ municipalityId, phone, createdBy, simulated = false, database = pool, now = new Date() }) {
  const municipality = await assertActiveMunicipality(municipalityId, database);
  const sessionPhone = flowSessionPhone(phone);
  if (!sessionPhone) throw invalid("Informe o celular completo, com DDD e o 9.");
  await deleteExpiredFlowSessions(database, now, municipality.id);
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = sessionExpiry(now);
  await insertFlowSession(database, { tokenHash: hashFlowToken(token), municipalityId: municipality.id, phone: sessionPhone, createdBy, expiresAt, simulated });
  return { token, expiresAt };
}

// The session of a token of the Flow Builder's preview: created on its first request in the demonstration municipality, with the
// fictitious phone, and created again once it expires (the preview keeps its token). An unknown municipality opens nothing.
async function openPreviewSession(client, tokenHash, row, { municipalityId }, now) {
  if (row && new Date(row.expires_at) >= now) return row;
  if (!(await loadMunicipalityIdentity(municipalityId, client))) return null;
  if (row) await deleteFlowSession(client, tokenHash);
  await insertFlowSession(client, { tokenHash, municipalityId, phone: BUILDER_PREVIEW_PHONE, createdBy: null, expiresAt: sessionExpiry(now) });
  return lockFlowSession(client, tokenHash);
}

// Runs one request of the Flow inside a transaction that holds its session. `handle` answers { response, afterCommit? } and may change
// the session (progress, screen, the request it registered); what it changed is saved with the answer. An unknown or expired token is
// refused with the status the Meta expects, unless it is a token of the Flow Builder's preview and the preview is on.
export async function runInFlowSession(token, handle, { database = pool, now = new Date(), preview } = {}) {
  const previewSession = isPreviewToken(token, preview);
  if (isBuilderToken(token) && !previewSession) throw invalidSession();
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const tokenHash = token ? hashFlowToken(token) : "";
    let row = token ? await lockFlowSession(client, tokenHash) : null;
    if (previewSession) row = await openPreviewSession(client, tokenHash, row, preview, now);
    if (!row || new Date(row.expires_at) < now) throw invalidSession();
    const session = { tokenHash: row.token_hash, municipalityId: row.municipality_id, phone: row.phone, progress: row.progress || {},
      screen: row.screen || "", requestId: row.request_id || "", protocol: row.protocol || "",
      preview: previewSession, simulated: previewSession || row.simulated === true };
    const { response, afterCommit } = await handle(session, client);
    await saveFlowSession(client, session);
    await client.query("COMMIT");
    afterCommit?.();
    return response;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
