import { createHash, randomBytes } from "node:crypto";
import { pool, withTransaction } from "../db/index.js";
import { claimAdoptionInvitation, findAdoptionVisit, readAdoptionInvitation, saveAdoptionInvitationResult } from "../repositories/adoption-visits.js";
import { ADOPTION_VISIT_CONFIRM_PATH, ADOPTION_VISIT_TEMPLATE_USE } from "../../../shared/adoption-contract.js";
import { DeliveryStatus, NotificationChannel } from "../../../shared/notification-contract.js";
import { isMobilePhone } from "../../../shared/phone-contract.js";
import { WhatsappTemplateField } from "../../../shared/whatsapp-templates-contract.js";
import { buildBodyComponents } from "./notifications/whatsapp-template-parameters.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig, toE164Brazil } from "./whatsapp.js";
import { isWhatsappReady } from "./whatsapp-credentials.js";
import { resolveActiveTemplate } from "./whatsapp-active-templates.js";
import { sendResolvedTemplate } from "./whatsapp-template-sender.js";
import { guardNotice, protectionFor } from "./whatsapp-chat/preferences.js";
import { checkAndConsumeQuota } from "./message-quota.js";
import { readPublicUrl } from "./public-url.js";
import { httpError } from "./http-error.js";

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export async function adoptionInvitationDetails(token, confirm, database = pool) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw httpError(404, "Este convite não está disponível.");
  const visit = await readAdoptionInvitation(database, hashToken(token), confirm);
  if (!visit) throw httpError(404, "Este convite expirou ou a visita foi alterada. Fale com a equipe de adoção.");
  return visit;
}

// A rejected retry must not invalidate the link already delivered to the citizen.
async function claimVisit(scope, runtime, database, token) {
  if (!await protectionFor(database, scope.municipalityId, runtime)) return claimAdoptionInvitation(database, scope);
  const resolved = await resolveActiveTemplate(scope.municipalityId, ADOPTION_VISIT_TEMPLATE_USE, database);
  return withTransaction(async client => {
    const visit = await claimAdoptionInvitation(client, scope);
    if (!visit) return null;
    const components = resolved.ok && invitationComponents(resolved.template, visit, readPublicUrl().url || "", token);
    const blocked = await guardNotice({
      municipalityId: scope.municipalityId, runtime, template: resolved.template, components, phone: visit.phone, event: ADOPTION_VISIT_TEMPLATE_USE,
      identity: [visit.id, visit.animalName, visit.date, visit.time, visit.locationName],
    }, client, { inTransaction: true });
    if (blocked) throw httpError(409, blocked.reason);
    if (!isMobilePhone(visit.phone) || !resolved.ok || !resolved.template.fields.includes(WhatsappTemplateField.VISIT_CONFIRMATION_URL)) {
      throw httpError(409, "Confira o celular e o modelo de convite de visita.");
    }
    return { ...visit, resolved, components };
  }, database);
}

function invitationComponents(template, visit, url, token) {
  return buildBodyComponents(template.fields, {
    animal_name: visit.animalName, schedule_date: visit.date, schedule_time: visit.time,
    schedule_location_name: visit.locationName, schedule_address: visit.locationAddress,
    visit_confirmation_url: `${url}${ADOPTION_VISIT_CONFIRM_PATH}#${token}`,
  });
}

async function dispatch(visit, token, database, runtime) {
  const municipalityId = visit.municipalityId;
  if (!isMobilePhone(visit.phone)) return { error: "O interessado precisa ter um celular válido." };
  const { url } = readPublicUrl();
  if (!url) return { error: "Configure o endereço público do sistema para enviar o convite." };
  if (!isWhatsappReady(runtime)) return { error: "O WhatsApp do município precisa estar configurado." };
  const resolved = visit.resolved || await resolveActiveTemplate(municipalityId, ADOPTION_VISIT_TEMPLATE_USE, database);
  if (!resolved.ok || !resolved.template.fields.includes(WhatsappTemplateField.VISIT_CONFIRMATION_URL)) {
    return { error: "Habilite um template de visita com o campo Link de confirmação da visita." };
  }
  const quota = await checkAndConsumeQuota(NotificationChannel.WHATSAPP, municipalityId, { database });
  if (!quota.allowed) return { error: "A cota de WhatsApp do município está indisponível." };
  const components = visit.components || invitationComponents(resolved.template, visit, url, token);
  const result = await sendResolvedTemplate({
    municipalityId, runtime, template: resolved.template, components, phone: toE164Brazil(visit.phone), components,
  });
  return result?.status === DeliveryStatus.SENT
    ? { sent: true, messageId: result.wamid }
    : { error: "Não foi possível enviar o convite pelo WhatsApp. Tente novamente pela ficha." };
}

export async function sendAdoptionInvitation(scope, database = pool) {
  const token = randomBytes(32).toString("base64url");
  const hash = hashToken(token);
  const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(scope.municipalityId, database));
  const visit = await claimVisit({ ...scope, hash }, runtime, database, token);
  if (!visit) throw httpError(409, "Confira se a visita ainda aguarda confirmação ou se há um envio em andamento.");
  let result;
  try {
    result = await dispatch(visit, token, database, runtime);
  } catch {
    result = { error: "Não foi possível enviar o convite. Tente novamente pela ficha." };
  }
  await saveAdoptionInvitationResult(database, { ...scope, hash, ...result });
  return findAdoptionVisit(database, scope);
}
