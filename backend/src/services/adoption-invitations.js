import { createHash, randomBytes } from "node:crypto";
import { pool } from "../db/index.js";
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

async function dispatch(visit, token, database) {
  const municipalityId = visit.municipalityId;
  if (!isMobilePhone(visit.phone)) return { error: "O interessado precisa ter um celular válido." };
  const { url } = readPublicUrl();
  if (!url) return { error: "Configure o endereço público do sistema para enviar o convite." };
  const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(municipalityId, database));
  if (!isWhatsappReady(runtime)) return { error: "O WhatsApp do município precisa estar configurado." };
  const resolved = await resolveActiveTemplate(municipalityId, ADOPTION_VISIT_TEMPLATE_USE, database);
  if (!resolved.ok || !resolved.template.fields.includes(WhatsappTemplateField.VISIT_CONFIRMATION_URL)) {
    return { error: "Habilite um template de visita com o campo Link de confirmação da visita." };
  }
  const quota = await checkAndConsumeQuota(NotificationChannel.WHATSAPP, municipalityId, { database });
  if (!quota.allowed) return { error: "A cota de WhatsApp do município está indisponível." };
  const components = buildBodyComponents(resolved.template.fields, {
    animal_name: visit.animalName, schedule_date: visit.date, schedule_time: visit.time,
    schedule_location_name: visit.locationName, schedule_address: visit.locationAddress,
    visit_confirmation_url: `${url}${ADOPTION_VISIT_CONFIRM_PATH}#${token}`,
  });
  const result = await sendResolvedTemplate({
    municipalityId, runtime, template: resolved.template, phone: toE164Brazil(visit.phone), components,
  });
  return result?.status === DeliveryStatus.SENT
    ? { sent: true, messageId: result.wamid }
    : { error: "Não foi possível enviar o convite pelo WhatsApp. Tente novamente pela ficha." };
}

export async function sendAdoptionInvitation(scope, database = pool) {
  const token = randomBytes(32).toString("base64url");
  const hash = hashToken(token);
  const visit = await claimAdoptionInvitation(database, { ...scope, hash });
  if (!visit) throw httpError(409, "Confira se a visita ainda aguarda confirmação ou se há um envio em andamento.");
  let result;
  try {
    result = await dispatch(visit, token, database);
  } catch {
    result = { error: "Não foi possível enviar o convite. Tente novamente pela ficha." };
  }
  await saveAdoptionInvitationResult(database, { ...scope, hash, ...result });
  return findAdoptionVisit(database, scope);
}
