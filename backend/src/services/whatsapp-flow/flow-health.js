import { chatConfigured } from "../whatsapp-chat/scope.js";
import crypto from "node:crypto";
import { pool } from "../../db/index.js";
import { readPublicUrl } from "../public-url.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { readStartSettings } from "../whatsapp-start/start-settings.js";
import { assertActiveMunicipality } from "../../repositories/municipality-identity.js";
import { FUNDAI_FLOW_ID, FUNDAI_SLUG, FLOW_ENDPOINT_PATH, FLOW_PUBLISHED_STATUS } from "./flow-contract.js";
import { deriveFlowPublicKey, readFlowCredentials } from "./flow-crypto.js";
import { publishFlow, readFlow, readNumberPublicKey, readTokenApp, saveNumberPublicKey } from "./flow-meta.js";
import { httpError } from "../http-error.js";

// What the verification looks at, one line each on the screen.
export const FlowHealthCheck = Object.freeze({
  SCHEDULE_FIRST: "schedule_first",
  SERVER: "server",
  ACCOUNT: "account",
  NUMBER_KEY: "number_key",
  FLOW: "flow",
  PUBLISHED: "published",
  VALID: "valid",
  ENDPOINT: "endpoint",
  SENDING: "sending",
  APP: "app",
});

const SENDING_AVAILABLE = "AVAILABLE";

export function sameKey(first, second) {
  try {
    const der = (pem) => crypto.createPublicKey(pem).export({ type: "spki", format: "der" });
    return der(first).equals(der(second));
  } catch {
    return false;
  }
}

const withoutSlash = (value) => String(value || "").replace(/\/+$/, "");

async function loadContext(municipalityId, { database, env }) {
  const config = await getMunicipalityWhatsappConfig(municipalityId, database);
  const credentials = readFlowCredentials(env);
  return { config, runtime: getRuntimeConfig(config, env), credentials, publicKey: deriveFlowPublicKey(credentials) };
}

function flowItems(add, flow, { runtime, endpoint, app }) {
  add(FlowHealthCheck.FLOW, flow.whatsapp_business_account?.id === runtime.wabaId,
    "O Flow é da conta do WhatsApp Business do município.", "O Flow não é da conta do WhatsApp Business do município.");
  add(FlowHealthCheck.PUBLISHED, flow.status === FLOW_PUBLISHED_STATUS,
    "O Flow está publicado.", `O Flow está como ${String(flow.status || "desconhecido").toLowerCase()}. Publique-o na Meta.`);
  const errors = Array.isArray(flow.validation_errors) ? flow.validation_errors.length : 0;
  add(FlowHealthCheck.VALID, errors === 0, "O Flow não tem erros de validação.", `O Flow tem ${errors} erro(s) de validação no Flow Builder.`);
  if (!endpoint) add(FlowHealthCheck.ENDPOINT, false, "", "Cadastre APP_PUBLIC_URL no Render: sem ela não dá para conferir o endpoint.");
  else add(FlowHealthCheck.ENDPOINT, withoutSlash(flow.endpoint_uri) === endpoint,
    "O Flow aponta para o endpoint deste sistema.", `Na Meta, aponte o endpoint do Flow para ${endpoint}.`);
  const sending = flow.health_status?.can_send_message;
  add(FlowHealthCheck.SENDING, sending === SENDING_AVAILABLE,
    "A Meta libera o envio do Flow.", sending ? `A Meta marca o envio do Flow como ${String(sending).toLowerCase()}. Veja a saúde do Flow na Meta.` : "A Meta não informou a saúde do Flow.");
  if (!app.ok) add(FlowHealthCheck.APP, false, "", "O App Secret do servidor não é do app do token do WhatsApp.");
  else add(FlowHealthCheck.APP, flow.application?.id === app.appId,
    "O Flow está ligado ao app do token e do App Secret.", "Ligue o Flow ao mesmo app do token e do App Secret na Meta.");
}

// Everything the Flow needs to open in the WhatsApp of a citizen, checked with the Meta: the keys of the server, the key of the number,
// the Flow (account, status, validation, endpoint, sending) and the app. Each line is ok, to fix (false) or not checked (null).
export async function checkFlowHealth({ municipalityId, flowId = "" }, { database = pool, env = process.env, fetchImpl } = {}) {
  const { config, runtime, credentials, publicKey } = await loadContext(municipalityId, { database, env });
  const items = [];
  const add = (check, ok, okMessage, fixMessage) => items.push({ check, ok, message: ok ? okMessage : fixMessage });
  add(FlowHealthCheck.SERVER, Boolean(credentials.appSecret && publicKey),
    "O App Secret e a chave privada do Flow estão no servidor.", "Cadastre WHATSAPP_APP_SECRET e WHATSAPP_FLOW_PRIVATE_KEY no Render.");
  if (!isWhatsappReady(runtime) || !runtime.wabaId) {
    add(FlowHealthCheck.ACCOUNT, false, "", "Configure a conta, o número e a key do token do WhatsApp do município.");
    return { items, canRegisterKey: false };
  }
  const target = flowId || readStartSettings(config.start)?.flowId || "";
  if (target === FUNDAI_FLOW_ID) {
    const municipality = await assertActiveMunicipality(municipalityId, database);
    const chat = chatConfigured({ slug: municipality.slug, wabaId: runtime.wabaId, start: readStartSettings(config.start) });
    add(FlowHealthCheck.SCHEDULE_FIRST, municipality.slug === FUNDAI_SLUG,
      chat ? "Cadastro por conversa ativo em Padrão (FUNDAI). Deixe o ID vazio para usar o WhatsApp sem Flow." : "Agenda primeiro habilitada para Padrão (FUNDAI).", "Este formulário é exclusivo de Padrão (FUNDAI).");
  }
  const options = { fetchImpl };
  const [numberKey, found, app] = await Promise.all([
    readNumberPublicKey(runtime, options),
    target ? readFlow(runtime, target, options) : { ok: false, flow: null },
    readTokenApp(runtime, credentials.appSecret, options),
  ]);
  const keyMatches = Boolean(publicKey && numberKey.key && sameKey(numberKey.key, publicKey));
  if (!numberKey.ok) items.push({ check: FlowHealthCheck.NUMBER_KEY, ok: null, message: "Não foi possível consultar a chave do número na Meta." });
  else add(FlowHealthCheck.NUMBER_KEY, keyMatches, "A chave cadastrada no número é a do servidor.",
    numberKey.key ? "A chave cadastrada no número não é a do servidor. Cadastre a chave no número." : "O número ainda não tem chave. Cadastre a chave no número.");
  if (!target) add(FlowHealthCheck.FLOW, false, "", "Informe o ID do Flow.");
  else if (!found.ok) add(FlowHealthCheck.FLOW, false, "", "A Meta não encontrou esse Flow com o token do município. Confira o ID.");
  else {
    const publicUrl = readPublicUrl(env).url;
    flowItems(add, found.flow, { runtime, endpoint: publicUrl ? `${withoutSlash(publicUrl)}${FLOW_ENDPOINT_PATH}` : "", app });
  }
  return { items, canRegisterKey: Boolean(publicKey && numberKey.ok && !keyMatches) };
}

// Sends the server's public key to the number, so the WhatsApp app closes the Flow's requests with it.
export async function registerFlowKey({ municipalityId }, { database = pool, env = process.env, fetchImpl } = {}) {
  const { runtime, publicKey } = await loadContext(municipalityId, { database, env });
  if (!publicKey) throw httpError(409, "A chave privada do Flow não está disponível no servidor.");
  if (!isWhatsappReady(runtime)) throw httpError(409, "Configure o número e a key do token do WhatsApp do município.");
  const saved = await saveNumberPublicKey(runtime, publicKey, { fetchImpl });
  if (!saved.ok) throw httpError(502, "A Meta não aceitou a chave. Confira as permissões do token.");
  return { phoneNumberId: runtime.phoneNumberId };
}

// Publishing freezes an asset. The master must confirm this exact asset and its current checks must pass.
export async function publishFundaiFlow({ municipalityId, flowId }, options = {}) {
  if (flowId !== FUNDAI_FLOW_ID) throw httpError(400, "Flow não habilitado para publicação.");
  const { database = pool, env = process.env, fetchImpl } = options;
  const health = await checkFlowHealth({ municipalityId, flowId }, options);
  const ready = (key) => health.items.some((item) => item.check === key && item.ok === true);
  if (!ready(FlowHealthCheck.SCHEDULE_FIRST) || !ready(FlowHealthCheck.FLOW) ||
      health.items.some((item) => item.check !== FlowHealthCheck.PUBLISHED && item.ok !== true)) {
    throw httpError(409, "Confira as pendências do Flow antes de publicar.");
  }
  if (ready(FlowHealthCheck.PUBLISHED)) return health;
  const { runtime, credentials } = await loadContext(municipalityId, { database, env });
  const current = await readFlow(runtime, flowId, { fetchImpl });
  if (!current.ok || current.flow?.status !== "DRAFT" || current.flow.whatsapp_business_account?.id !== runtime.wabaId) {
    throw httpError(409, "Confirme se o formulário ainda é um rascunho desta conta.");
  }
  const result = await publishFlow(runtime, flowId, { fetchImpl, appSecret: credentials.appSecret });
  if (!result.published) {
    const reason = [result.code, result.subcode].filter(Boolean).join("/");
    throw httpError(502, reason ? `A Meta não confirmou a publicação. Código ${reason}.` : "Publicação sem confirmação. Verifique o Flow antes de tentar novamente.");
  }
  return checkFlowHealth({ municipalityId, flowId }, options);
}
