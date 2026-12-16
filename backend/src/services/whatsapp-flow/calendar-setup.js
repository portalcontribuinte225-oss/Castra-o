import { ATTENDANCE_SETTINGS_CONFIG_KEY } from "../../../../shared/attendance-settings-contract.js";
import { flowUnavailable } from "../whatsapp-webhook/protection-advisories.js";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pool } from "../../db/index.js";
import { readConfigValue, updateConfigValue } from "../../repositories/config-values.js";
import { getStartSender } from "../../repositories/whatsapp-start-replies.js";
import { httpError } from "../http-error.js";
import { readPublicUrl } from "../public-url.js";
import { getRuntimeConfig } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { chatConfigured } from "../whatsapp-chat/scope.js";
import { readStartSettings } from "../whatsapp-start/start-settings.js";
import { FLOW_ENDPOINT_PATH, isFlowId } from "./flow-contract.js";
import { deriveFlowPublicKey, readFlowCredentials } from "./flow-crypto.js";
import { sameKey } from "./flow-health.js";
import { createCalendarDraft, connectCalendarDraft, uploadCalendarDraft, readFlow, readNumberPublicKey, readTokenApp } from "./flow-meta.js";

const KEY = "whatsapp_chat_calendar";

async function senderFor(database, municipalityId) {
  const sender = await getStartSender(database, municipalityId);
  const config = sender?.value;
  if (!sender?.active || !config?.phoneNumberId || !chatConfigured({
    slug: sender.slug, wabaId: config.wabaId, start: readStartSettings(config.start),
  })) return null;
  return sender;
}

export async function calendarStatus(municipalityId, database = pool) {
  const sender = await senderFor(database, municipalityId);
  const config = sender?.value;
  if (!config) return { eligible: false, enabled: false };
  const calendar = await readConfigValue(KEY, municipalityId, database);
  const enabled = calendar?.enabled === true && calendar.phoneNumberId === config.phoneNumberId && isFlowId(calendar.id);
  if (enabled) {
    const settings = await readConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, database);
    if (flowUnavailable(settings?.whatsappProtection, calendar.id)) return { eligible: true, enabled: false };
  }
  return { eligible: true, enabled, ...(enabled ? { id: calendar.id, phoneNumberId: config.phoneNumberId } : {}) };
}

function requireSuccess(result, step) {
  if (!result.ok) {
    const detail = result.reason ? " Código " + result.reason + "." : "";
    throw httpError(502, "A Meta não confirmou " + step + "." + detail);
  }
}

async function checkDraft(runtime, id, options) {
  const result = await readFlow(runtime, id, options);
  requireSuccess(result, "a leitura da agenda");
  if (result.flow?.whatsapp_business_account?.id !== runtime.wabaId || result.flow.status !== "DRAFT") {
    throw httpError(409, "A agenda precisa estar em rascunho nesta conta.");
  }
  return result.flow;
}

// Server-owned draft only. Never replace START, publish a Flow, or sign a new number key here.
export async function setCalendar(municipalityId, enabled, { database = pool, env = process.env, fetchImpl, audit } = {}) {
  const sender = await senderFor(database, municipalityId);
  const config = sender?.value;
  if (!config) throw httpError(403, "Agenda de teste indisponível neste ambiente.");
  const runtime = getRuntimeConfig(config, env, sender.slug);
  const write = (change, log) => updateConfigValue(KEY, municipalityId, current => change(current || {}), { database, audit: log });
  if (!enabled) {
    await write(old => ({ id: old.id, enabled: false }), audit);
    return calendarStatus(municipalityId, database);
  }
  const { appSecret, ...keys } = readFlowCredentials(env);
  const url = readPublicUrl(env).url;
  const publicKey = deriveFlowPublicKey(keys);
  if (!isWhatsappReady(runtime) || !appSecret || !publicKey || !url?.startsWith("https://")) {
    throw httpError(409, "Confira a configuração do WhatsApp, as chaves e o endereço público.");
  }
  const endpoint = url.replace(/\/+$/, "") + FLOW_ENDPOINT_PATH;
  const options = { appSecret, fetchImpl };
  const asset = await readFile(new URL("../../../../flow/flow_agenda.json", import.meta.url), "utf8");
  const [number, app] = await Promise.all([readNumberPublicKey(runtime, options), readTokenApp(runtime, appSecret, options)]);
  if (!number.ok || !sameKey(number.key, publicKey) || !app.ok || !app.appId) {
    throw httpError(409, "Confira a chave do número e o aplicativo da Meta.");
  }
  // Serialize setup without holding a database connection during Graph calls.
  const lease = randomUUID();
  const claim = await write(old => {
    if (old.until > Date.now()) throw httpError(409, "Já existe uma ativação em andamento.");
    return { ...old, lease, until: Date.now() + 60000 };
  });
  let id = claim.id;
  const own = old => {
    if (old.lease !== lease) throw httpError(409, "A configuração da agenda mudou.");
    return { ...old, id };
  };
  try {
    if (!isFlowId(id)) {
      const result = await createCalendarDraft(runtime, "Aether Agenda " + lease.slice(0, 8), endpoint, options);
      requireSuccess(result, "a criação da agenda");
      if (!isFlowId(result.id)) throw httpError(502, "A Meta não retornou o ID da agenda.");
      id = result.id;
      await write(own);
    }
    const draft = await checkDraft(runtime, id, options);
    if (draft.application?.id && draft.application.id !== app.appId) throw httpError(409, "A agenda pertence a outro aplicativo.");
    if (!draft.application?.id || draft.endpoint_uri !== endpoint) {
      requireSuccess(await connectCalendarDraft(runtime, id, app.appId, endpoint, options), "o vínculo do aplicativo");
    }
    requireSuccess(await uploadCalendarDraft(runtime, id, asset, options), "a validação do calendário");
    const flow = await checkDraft(runtime, id, options);
    if (flow.application?.id !== app.appId || flow.endpoint_uri !== endpoint || flow.validation_errors?.length) {
      throw httpError(409, "Confira o aplicativo, o endereço e a validação do Flow na Meta.");
    }
    const blocked = flow.health_status?.entities?.some(item => item.entity_type !== "FLOW" && item.can_send_message === "BLOCKED");
    if (blocked) throw httpError(409, "A Meta indica um bloqueio de envio nesta conta.");
    if ((await senderFor(database, municipalityId))?.value?.phoneNumberId !== runtime.phoneNumberId) {
      throw httpError(409, "O número do WhatsApp mudou durante a ativação.");
    }
    await write(old => ({ id: own(old).id, enabled: true, phoneNumberId: runtime.phoneNumberId }), audit);
  } catch (error) {
    await write(old => old.lease === lease ? { id, enabled: false } : old);
    throw error;
  }
  return calendarStatus(municipalityId, database);
}
