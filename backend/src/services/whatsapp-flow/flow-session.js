import crypto from "node:crypto";
import { pool } from "../../db/index.js";
import { assertActiveMunicipality } from "../../repositories/municipality-identity.js";
import { deleteExpiredFlowSessions, insertFlowSession, lockFlowSession, saveFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { FLOW_SESSION_HOURS, FlowHttpStatus } from "./flow-contract.js";

const BRAZIL_PREFIX = "55";
const invalid = (message) => Object.assign(new Error(message), { status: 400 });

export const hashFlowToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// The phone of the conversation as the system keeps it: 11 digits with the area code and the 9, without the country code.
export function flowSessionPhone(value) {
  const digits = onlyPhoneDigits(value);
  const local = digits.length === 13 && digits.startsWith(BRAZIL_PREFIX) ? digits.slice(BRAZIL_PREFIX.length) : digits;
  return isMobilePhone(local) ? local : "";
}

// A session for one Flow sent to one phone of an active municipality. The token goes only to whoever creates it.
export async function createFlowSession({ municipalityId, phone, createdBy, database = pool, now = new Date() }) {
  const municipality = await assertActiveMunicipality(municipalityId, database);
  const sessionPhone = flowSessionPhone(phone);
  if (!sessionPhone) throw invalid("Informe o celular completo, com DDD e o 9.");
  await deleteExpiredFlowSessions(database, now);
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + FLOW_SESSION_HOURS * 3600 * 1000);
  await insertFlowSession(database, { tokenHash: hashFlowToken(token), municipalityId: municipality.id, phone: sessionPhone, createdBy, expiresAt });
  return { token, expiresAt };
}

// Runs one request of the Flow inside a transaction that holds its session. `handle` answers { response, afterCommit? } and may change
// the session (progress, screen, the request it registered); what it changed is saved with the answer. An unknown or expired token is
// refused with the status the Meta expects.
export async function runInFlowSession(token, handle, { database = pool, now = new Date() } = {}) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const row = token ? await lockFlowSession(client, hashFlowToken(token)) : null;
    if (!row || new Date(row.expires_at) < now) {
      await client.query("ROLLBACK");
      throw Object.assign(new Error("Sessão do Flow inválida ou vencida."), { status: FlowHttpStatus.INVALID_TOKEN });
    }
    const session = { tokenHash: row.token_hash, municipalityId: row.municipality_id, phone: row.phone, progress: row.progress || {},
      screen: row.screen || "", requestId: row.request_id || "", protocol: row.protocol || "" };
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
