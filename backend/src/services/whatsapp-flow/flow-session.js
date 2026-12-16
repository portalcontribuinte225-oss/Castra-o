import crypto from "node:crypto";
import { pool } from "../../db/index.js";
import { assertActiveMunicipality } from "../../repositories/municipality-identity.js";
import { deleteExpiredFlowSessions, deleteUnfinishedContactSessions, insertFlowSession, lockFlowSession, saveFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { FUNDAI_FLOW_ID, FUNDAI_SLUG, FLOW_SESSION_HOURS, FlowHttpStatus, FlowRefusal } from "./flow-contract.js";

const BRAZIL_PREFIX = "55";
const invalid = (message) => Object.assign(new Error(message), { status: 400 });
const invalidSession = (reason) => Object.assign(new Error("Sessão do Flow inválida ou vencida."), { status: FlowHttpStatus.INVALID_TOKEN, reason });
const sessionExpiry = (now) => new Date(now.getTime() + FLOW_SESSION_HOURS * 3600 * 1000);

export const hashFlowToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// The phone of the conversation as the system keeps it: 11 digits with the area code and the 9, without the country code.
export function flowSessionPhone(value) {
  const digits = onlyPhoneDigits(value);
  const local = digits.length === 13 && digits.startsWith(BRAZIL_PREFIX) ? digits.slice(BRAZIL_PREFIX.length) : digits;
  return isMobilePhone(local) ? local : "";
}

// A session for one Flow the START sends to one phone of an active municipality. The token goes only into that message, and it
// replaces the unfinished form of the same contact: only the newest one opens.
export async function createFlowSession({ municipalityId, phone, flowId, database = pool, now = new Date() }) {
  const municipality = await assertActiveMunicipality(municipalityId, database);
  const scheduleFirst = flowId === FUNDAI_FLOW_ID;
  if (scheduleFirst && municipality.slug !== FUNDAI_SLUG) throw invalid("O formulário não pertence a este município.");
  const sessionPhone = flowSessionPhone(phone);
  if (!sessionPhone) throw invalid("Informe o celular completo, com DDD e o 9.");
  await deleteExpiredFlowSessions(database, now, municipality.id);
  await deleteUnfinishedContactSessions(database, { municipalityId: municipality.id, phone: sessionPhone });
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = sessionExpiry(now);
  await insertFlowSession(database, { tokenHash: hashFlowToken(token), municipalityId: municipality.id, phone: sessionPhone, expiresAt, scheduleFirst });
  return { token, expiresAt };
}

// Runs one request of the Flow inside a transaction that holds its session. `handle` answers { response, afterCommit? } and may change
// the session (progress, screen, the request it registered); what it changed is saved with the answer. An unknown or expired token is
// refused with the status the Meta expects, and with the reason for the log.
export async function runInFlowSession(token, handle, { database = pool, now = new Date() } = {}) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const row = token ? await lockFlowSession(client, hashFlowToken(token)) : null;
    if (!row) throw invalidSession(FlowRefusal.TOKEN_UNKNOWN);
    if (new Date(row.expires_at) < now) throw invalidSession(FlowRefusal.TOKEN_EXPIRED);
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
