import { randomUUID } from "node:crypto";
import { declarationIntro, renderDeclaration as declarationContent, DECLARATION_TITLE, RECOMMENDATIONS_TITLE } from "../../../../shared/request-declaration-contract.js";
import { RequestOrigin } from "../../../../shared/request-contract.js";
import { AnimalTutorship, isAnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { FlowScreen, MAX_TEXT_BODY, NoticesAnswer } from "./flow-contract.js";
import { notice, retryOptions, screen } from "./flow-response.js";
import { documentDefinitions, missingRequiredDocuments } from "./flow-progress.js";
import { buildFlowRequestBody } from "./flow-request-payload.js";
import { bookingStillOpen, renderSchedule } from "./screen-schedule.js";
import { tutorIssues } from "./screen-tutor.js";
import { contactIssues } from "./screen-contact.js";
import { addressIssue } from "./screen-address.js";
import { BUILDER_PREVIEW_PROTOCOL_PREFIX } from "./flow-builder-preview.js";

const SUBMIT_BUTTON = "Enviar solicitação";
const TEXT_BUTTON = "Concordo e enviar";
const RESCHEDULE_NOTICE = "As vagas desse horário se esgotaram. Escolha outra data; o resto da solicitação está mantido.";
const BACK_HINT = "Toque na seta ← até lá para corrigir.";
const clip = (value) => (value.length > MAX_TEXT_BODY ? `${value.slice(0, MAX_TEXT_BODY - 1)}…` : value);

function declarationText({ catalog, progress }) {
  const { groups, recommendations } = declarationContent({ municipalityName: catalog.municipality.name });
  let clause = 0;
  const lines = [`**${DECLARATION_TITLE}**`, declarationIntro(progress.tutor?.tutor || ""),
    ...groups.flatMap(({ title, items }) => [`**${title}**`, ...items.map((item) => `${String(++clause).padStart(2, "0")}. ${item}`)]),
    `**${RECOMMENDATIONS_TITLE}**`, ...recommendations];
  return clip(lines.join("\n\n"));
}

function summary({ catalog, progress }) {
  const names = (animal) => catalog.requestTypes.filter((type) => (animal.requestTypeIds || []).includes(type.id)).map((type) => type.name).join(", ");
  const booking = progress.booking || {};
  const sent = Object.keys(progress.documents || {}).length;
  return clip([
    progress.tutorship === AnimalTutorship.WITHOUT_TUTOR ? "**Tutor:** o animal não tem tutor" : `**Tutor:** ${progress.tutor?.tutor || "-"}`,
    `**Animais:**\n${(progress.animals || []).map((animal, index) => `${index + 1}. ${animal.name || `Animal ${index + 1}`} · ${animal.species} · ${names(animal)}`).join("\n")}`,
    `**Data:** ${booking.date || "-"}${booking.slotTime ? ` às ${booking.slotTime}` : ""}${booking.locationName ? ` · ${booking.locationName}` : ""}`,
    `**Documentos enviados:** ${sent}`,
  ].join("\n\n"));
}

export function renderDeclarationStep(ctx, { message = "", button = SUBMIT_BUTTON } = {}) {
  return screen(FlowScreen.DECLARATION, { ...notice(message), resumo: summary(ctx), declaracao_texto: declarationText(ctx), botao: button });
}

function renderDeclarationText(ctx, { message = "", button = TEXT_BUTTON } = {}) {
  return screen(FlowScreen.DECLARATION_TEXT, { ...notice(message), texto: declarationText(ctx), botao: button });
}

export function renderDone(protocol) {
  const label = String(protocol).startsWith(BUILDER_PREVIEW_PROTOCOL_PREFIX) ? "Protocolo de teste" : "Protocolo oficial";
  return screen(FlowScreen.DONE, { protocolo: protocol, protocolo_texto: `${label}: ${protocol}` });
}

// What the request still misses, and on which screen it is answered (the screens recheck their own fields).
function missingStep({ catalog, progress }) {
  if (!isAnimalTutorship(progress.tutorship)) return "a primeira tela";
  if (progress.tutorship === AnimalTutorship.WITH_TUTOR) {
    if (tutorIssues(progress.tutor).length) return "Sobre você";
    if (contactIssues(progress.tutor).length) return "Contato";
    if (addressIssue(catalog, progress.tutor)) return "Endereço";
  }
  if (![NoticesAnswer.YES, NoticesAnswer.NO].includes(progress.notify)) return "Avisos";
  if (!(progress.animals || []).length) return "Animais";
  if (!progress.booking) return "Agenda";
  if (missingRequiredDocuments(documentDefinitions(catalog, progress), progress).length) return "Documentos";
  return "";
}

// Sends the request through the site's own registration, inside the session's transaction. The same session never registers twice.
// Answers from the screen it was sent from: a pending item reloads it (never an earlier screen), a full agenda goes to REAGENDAR.
// A Flow Builder preview completes only its session after the screen and schedule checks.
export async function submitRequest(ctx, origin) {
  const { client, catalog, progress, session, deps } = ctx;
  if (!session.preview && session.requestId) return { response: renderDone(session.protocol) };
  const reload = (options) => (origin === FlowScreen.DECLARATION_TEXT ? renderDeclarationText(ctx, options)
    : origin === FlowScreen.RESCHEDULE ? renderSchedule(ctx, { screenName: FlowScreen.RESCHEDULE, button: SUBMIT_BUTTON, ...options })
    : renderDeclarationStep(ctx, options));
  const missing = missingStep(ctx);
  if (missing) return { response: await reload({ message: `Falta completar: ${missing}. ${BACK_HINT}` }) };
  if (!(await bookingStillOpen(ctx))) {
    return { response: await renderSchedule(ctx, { screenName: FlowScreen.RESCHEDULE, button: SUBMIT_BUTTON, message: RESCHEDULE_NOTICE }) };
  }
  if (session.preview) {
    const previewProtocol = `${BUILDER_PREVIEW_PROTOCOL_PREFIX}${randomUUID()}`;
    session.progress = { completed: true, previewProtocol };
    return { response: renderDone(previewProtocol) };
  }
  await client.query("SAVEPOINT flow_request");
  try {
    const request = await deps.createRequest(client, { body: buildFlowRequestBody(ctx), user: null, municipalityId: catalog.municipalityId, origin: RequestOrigin.WHATSAPP });
    await client.query("RELEASE SAVEPOINT flow_request");
    session.requestId = request.id;
    session.protocol = request.protocol;
    // The files are now the request's; the session keeps only that it is done.
    session.progress = { completed: true };
    return { response: renderDone(request.protocol), afterCommit: () => deps.notifyRegistered(request) };
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT flow_request");
    if (error.status === 409) {
      return { response: await renderSchedule(ctx, { screenName: FlowScreen.RESCHEDULE, button: SUBMIT_BUTTON, message: error.message || RESCHEDULE_NOTICE }) };
    }
    if (error.status && error.status < 500) return { response: await reload({ message: `${error.message} ${BACK_HINT}` }) };
    return { response: await reload(retryOptions({ ...ctx, screen: origin }, "request_creation_failed", error)) };
  }
}

// "Enviar solicitação" on the declaration (its OptIn) or "Concordo e enviar" on its full text.
export async function sendDeclaration(ctx) {
  const { progress, payload, session } = ctx;
  const origin = ctx.screen || session.screen;
  const accepted = payload.declarationAccepted === true || payload.declarationAccepted === "true";
  if (!accepted) {
    return { response: origin === FlowScreen.DECLARATION_TEXT ? renderDeclarationText(ctx, { message: "Leia e aceite a declaração para encerrar o cadastro." })
      : renderDeclarationStep(ctx, { message: "Leia e aceite a declaração para encerrar o cadastro." }) };
  }
  progress.declarationAccepted = true;
  return submitRequest(ctx, origin === FlowScreen.DECLARATION_TEXT ? FlowScreen.DECLARATION_TEXT : FlowScreen.DECLARATION);
}
