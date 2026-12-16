import { confidentialTemplate } from "./sensitive-content.js";
import { createHash, randomUUID } from "node:crypto";
import { DeliveryCode, DeliveryStatus } from "../../../../shared/notification-contract.js";
import { FUNDAI_SLUG } from "../../../../shared/adoption-contract.js";
import { pool, withTransaction } from "../../db/index.js";
import {
  lastPreference, lockPreference, protectionAccount, recentReservations, reserveNotice, savePreference,
} from "../../repositories/whatsapp-protection.js";
import { deliveryFailure } from "../notifications/delivery-result.js";
import { toE164Brazil } from "../whatsapp.js";
import { paused } from "../whatsapp-webhook/protection-alerts.js";
import { isFundaiAccount } from "./scope.js";

// Match the entire request. A cancellation of a visit or a question must never
// disable notices. An opt-in is deliberately limited to one explicit command.
const stop = new Set(["PARAR", "SAIR", "STOP", "REMOVER", "DESCADASTRAR", "DESCADASTRE ME", "ME DESCADASTRE",
  "TIRAR ME DA LISTA", "ME TIRE DA LISTA", "ME REMOVA DA LISTA", "NAO ME CONTATE MAIS"]);
const target = /^(?:AVISOS?|MENSAGE(?:M|NS)|NOTIFICACOES|NOTIFICACAO|LEMBRETES?|COMUNICADOS?|MSGS?)$/;
const refusals = [
  /^NAO (?:QUERO|DESEJO|ACEITO)(?: MAIS)?(?: (?:RECEBER|QUE (?:ME )?(?:ENVIEM|MANDEM)))? /,
  /^NAO (?:ME )?(?:ENVIEM?|MANDEM?|ENVIAR|MANDAR)(?: ME)?(?: MAIS)? /,
  /^(?:(?:QUERO|GOSTARIA DE|DESEJO|PODE|PODEM|PRECISO) )?(?:CANCELAR|CANCELEM?|SUSPENDER|SUSPENDAM?|BLOQUEAR|DESATIVAR|DESATIVEM?|REMOVER|PARAR|PAREM?|DESCADASTRAR)(?: DE (?:ME )?(?:RECEBER|MANDAR|ENVIAR))? /,
];

export function preferenceCommand(text) {
  if (typeof text !== "string" || text.length > 280) return null;
  const command = text.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  if (command === "RECEBER AVISOS") return text.includes("?") ? null : true;
  const request = command.replace(/^(?:OI|OLA|BOM DIA|BOA TARDE|BOA NOITE) /, "")
    .replace(/^(?:EU |POR FAVOR |POR GENTILEZA |PFV ){1,3}/, "")
    .replace(/(?: POR FAVOR| POR GENTILEZA| OBRIGAD[AO]| PFV){1,3}$/, "");
  if (stop.has(request)) return false;
  for (const refusal of refusals) {
    const prefix = refusal.exec(request);
    if (!prefix) continue;
    const subject = request.slice(prefix[0].length)
      .replace(/^(?:(?:OS|AS|ESSAS|ESSES|ESTES|ESTAS|NENHUMA|NENHUM|MAIS|MINHAS|MEUS|TODAS AS|TODOS OS) ){1,3}/, "")
      .replace(/ (?:DO|DE|NO|POR|PELO|VIA) (?:WHATSAPP|WHATS|ZAP|VOCES|SISTEMA)$/, "");
    if (target.test(subject)) return false;
  }
  return null;
}

export function preferenceReply(enabled) {
  return enabled
    ? "🔔 Avisos por WhatsApp reativados. Você pode receber atualizações dos pedidos em que escolheu Sim. Para cancelar, digite PARAR."
    : "🔕 Avisos por WhatsApp cancelados. Seus pedidos e vagas continuam iguais. Para voltar a receber, digite RECEBER AVISOS. Se estava preenchendo um pedido, pode continuar de onde parou.";
}

export function noticePhones(phone) {
  const raw = toE164Brazil(phone) || String(phone);
  if (/^55\d{2}9\d{8}$/.test(raw)) return [raw, raw.slice(0, 4) + raw.slice(5)];
  if (/^55\d{10}$/.test(raw)) return [raw.slice(0, 4) + "9" + raw.slice(4), raw];
  return [raw];
}

export async function noticePreference(client, municipalityId, phone) {
  return (await lastPreference(client, municipalityId, noticePhones(phone)))?.notice_consent;
}

// Only an explicit command changes the contact preference. Choosing "Sim" on one
// request must not undo PARAR. If timestamps tie, a refusal wins.
export async function changePreference(client, { municipalityId, phone, occurredAt }, enabled, now) {
  const phones = noticePhones(phone);
  await lockPreference(client, municipalityId, phones);
  const old = await lastPreference(client, municipalityId, phones);
  const at = occurredAt || now;
  const delta = at.getTime() - (old?.consent_at?.getTime() ?? 0);
  if (delta < 0 || (delta === 0 && enabled && old?.notice_consent === false)) return false;
  await savePreference(client, municipalityId, phones, at, enabled);
  return old?.notice_consent !== enabled || delta >= 5000;
}

export async function protectionFor(database, municipalityId, runtime) {
  if (!isFundaiAccount(runtime.wabaId)) return null;
  const account = await protectionAccount(database, FUNDAI_SLUG, runtime.wabaId);
  return account && String(account.id) === String(municipalityId) ? account.protection || {} : null;
}

// Local pilot thresholds, not Meta quotas. Only proactive messages reserve a slot.
// Never hold a transaction during an HTTP call. An uncertain send keeps its reservation.
export async function guardNotice({ municipalityId, runtime, phone, template, components, event, identity, requireConsent = false }, database = pool, { inTransaction = false } = {}) {
  const flags = await protectionFor(database, municipalityId, runtime);
  if (!flags) return null;
  const skip = code => deliveryFailure(DeliveryStatus.SKIPPED, code);
  if (template && confidentialTemplate(template, components)) return skip(DeliveryCode.WHATSAPP_PRIVATE_DATA);
  if (paused(flags, template)) return skip(DeliveryCode.WHATSAPP_PAUSED);
  const phones = noticePhones(phone);
  const digest = createHash("sha256").update(JSON.stringify([event, identity])).digest("hex");
  const reserve = async client => {
    await lockPreference(client, municipalityId, phones);
    const allowed = await noticePreference(client, municipalityId, phone);
    if (allowed === false) return skip(DeliveryCode.WHATSAPP_OPT_OUT);
    if (requireConsent && allowed !== true) return skip(DeliveryCode.WHATSAPP_NO_CONSENT);
    const { recent, duplicate } = await recentReservations(client, municipalityId, phones, digest);
    if (duplicate) return skip(DeliveryCode.WHATSAPP_DUPLICATE);
    if (recent >= 4) return skip(DeliveryCode.RATE_LIMITED);
    await reserveNotice(client, municipalityId, toE164Brazil(phone) || phone, digest + ":" + randomUUID());
    return null;
  };
  return inTransaction ? reserve(database) : withTransaction(reserve, database);
}
