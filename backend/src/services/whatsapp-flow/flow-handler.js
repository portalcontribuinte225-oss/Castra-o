import { loadMunicipalityIdentity } from "../../repositories/municipality-identity.js";
import { FlowAction, FlowRequestAction, FlowScreen } from "./flow-contract.js";
import { runInFlowSession } from "./flow-session.js";
import { continueFromStart, renderStart, renderUnavailable } from "./screen-start.js";
import { continueFromTutor, renderTutor } from "./screen-tutor.js";
import { continueFromContact, renderContact } from "./screen-contact.js";
import { continueFromAddress, findAddressByCep, renderAddress, skipAddress } from "./screen-address.js";
import { continueFromNotices, renderNotices } from "./screen-notices.js";
import { changeAnimalProcedures, changeAnimalSpecies, chooseAnimalAction, renderAnimalStep, returnToAnimals, saveAnimal } from "./screen-animal.js";
import { bookSchedule, changeScheduleDate, changeScheduleMonth, renderSchedule } from "./screen-schedule.js";
import { continueDocument, continueDocumentReview, continueFromPhoto, renderDocumentReview, renderPhoto, returnToDocument, skipDocument } from "./screen-documents.js";
import { renderDeclarationStep, renderDone, sendDeclaration, submitRequest } from "./screen-submit.js";

const SUBMIT_BUTTON = "Enviar solicitação";
const RESCHEDULE = { screenName: FlowScreen.RESCHEDULE, button: SUBMIT_BUTTON };
const steps = { renderTutor, renderNotices, renderAnimalStep, renderSchedule, renderDeclaration: renderDeclarationStep };

async function chooseSchedule(ctx, options, onBooked) {
  const result = await bookSchedule(ctx, options, { onUnavailable: () => renderUnavailable(ctx.catalog.municipality) });
  return result.booked ? onBooked() : result.response;
}

// What each screen's action does; each answers a screen (or { response, afterCommit } when it registers the request).
const ACTIONS = Object.freeze({
  [FlowAction.START_CONTINUE]: (ctx) => continueFromStart(ctx, steps),
  [FlowAction.TUTOR_CONTINUE]: continueFromTutor,
  [FlowAction.CONTACT_CONTINUE]: continueFromContact,
  [FlowAction.ADDRESS_FIND_CEP]: findAddressByCep,
  [FlowAction.ADDRESS_CONTINUE]: continueFromAddress,
  [FlowAction.ADDRESS_SKIP]: skipAddress,
  [FlowAction.NOTICES_CONTINUE]: (ctx) => continueFromNotices(ctx, steps),
  [FlowAction.ANIMAL_PROCEDURES]: (ctx) => changeAnimalProcedures(ctx),
  [FlowAction.ANIMAL_SPECIES]: (ctx) => changeAnimalSpecies(ctx),
  [FlowAction.ANIMAL_SAVE]: (ctx) => saveAnimal(ctx),
  [FlowAction.ANIMAL_LIST]: (ctx) => chooseAnimalAction(ctx, steps),
  [FlowAction.SCHEDULE_MONTH]: (ctx) => changeScheduleMonth(ctx),
  [FlowAction.SCHEDULE_DATE]: (ctx) => changeScheduleDate(ctx),
  [FlowAction.SCHEDULE_CONTINUE]: (ctx) => chooseSchedule(ctx, {}, () => renderPhoto(ctx)),
  [FlowAction.PHOTO_CONTINUE]: (ctx) => continueFromPhoto(ctx, steps),
  [FlowAction.DOCUMENT_CONTINUE]: (ctx) => continueDocument(ctx, steps),
  [FlowAction.DOCUMENT_SKIP]: (ctx) => skipDocument(ctx, steps),
  [FlowAction.DOCUMENT_REVIEW_CONTINUE]: (ctx) => continueDocumentReview(ctx, steps),
  [FlowAction.SUBMIT]: (ctx) => sendDeclaration(ctx),
  [FlowAction.RESCHEDULE_MONTH]: (ctx) => changeScheduleMonth(ctx, RESCHEDULE),
  [FlowAction.RESCHEDULE_DATE]: (ctx) => changeScheduleDate(ctx, RESCHEDULE),
  [FlowAction.RESCHEDULE_CONTINUE]: (ctx) => chooseSchedule(ctx, RESCHEDULE, () => submitRequest(ctx, FlowScreen.RESCHEDULE)),
});

// The arrow back on a screen with refresh_on_back: the Meta names the screen being left and shows the one the endpoint answers, which
// must be the screen before it (a route of the routing model, walked backwards), with its data up to date.
const BACK = Object.freeze({
  [FlowScreen.ANIMAL]: (ctx) => renderNotices(ctx),
  [FlowScreen.SCHEDULE]: returnToAnimals,
  [FlowScreen.DOCUMENT]: (ctx) => renderPhoto(ctx),
  [FlowScreen.DOCUMENT_REVIEW]: returnToDocument,
});

// Opening the Flow again goes on from the last screen answered.
const RESUME = Object.freeze({
  [FlowScreen.TUTOR]: renderTutor,
  [FlowScreen.CONTACT]: renderContact,
  [FlowScreen.ADDRESS]: renderAddress,
  [FlowScreen.NOTICES]: renderNotices,
  [FlowScreen.ANIMAL]: renderAnimalStep,
  [FlowScreen.SCHEDULE]: (ctx) => renderSchedule(ctx),
  [FlowScreen.PHOTO]: renderPhoto,
  [FlowScreen.DOCUMENT]: returnToDocument,
  [FlowScreen.DOCUMENT_REVIEW]: (ctx) => renderDocumentReview(ctx),
  [FlowScreen.DECLARATION]: renderDeclarationStep,
});

async function answer(ctx, action, acao) {
  if (action === FlowRequestAction.INIT) {
    if (!ctx.catalog.requestTypes.length) return renderUnavailable(ctx.catalog.municipality);
    return (RESUME[ctx.session.screen] || renderStart)(ctx);
  }
  // The screen being left may not come with the request: it is then the last one the endpoint answered.
  if (action === FlowRequestAction.BACK) {
    const left = ctx.screen || ctx.session.screen;
    return (BACK[left] || RESUME[left] || renderStart)(ctx);
  }
  const handle = ACTIONS[acao];
  return handle ? handle(ctx) : renderStart(ctx, "Não entendemos esta ação. Comece de novo por aqui.");
}

// One request of the Flow, already opened: the health check, the Meta's error notice, or a screen of the session's request.
export async function handleFlowPayload(payload, deps) {
  const { action, screen = "", data = {}, flow_token: token } = payload || {};
  if (action === FlowRequestAction.PING) return { data: { status: "active" } };
  if (data && typeof data === "object" && data.error) {
    console.warn("[whatsapp-flow] A Meta recusou uma resposta do endpoint:", String(screen), String(data.error).slice(0, 80));
    return { data: { acknowledged: true } };
  }
  return runInFlowSession(token, async (session, client) => {
    if (session.preview) {
      console.info("[whatsapp-flow] Prévia do Flow Builder:", String(action), String(screen || "-"));
      // The preview reopens with the same token: every opening starts over, and a finished one answers its test protocol.
      if (action === FlowRequestAction.INIT) Object.assign(session, { progress: {}, screen: "" });
      else if (session.progress.completed) return { response: renderDone(session.progress.previewProtocol) };
    }
    if (!session.preview && session.requestId) return { response: renderDone(session.protocol) };
    let catalog;
    try {
      catalog = await deps.loadCatalog(client, session.municipalityId);
    } catch (error) {
      if (error.status !== 400) throw error;
      const identity = await loadMunicipalityIdentity(session.municipalityId, client);
      return { response: renderUnavailable({ contact: [identity?.contact, identity?.email].filter(Boolean).join(" · ") }) };
    }
    const ctx = { session, client, catalog, progress: session.progress, payload: data && typeof data === "object" ? data : {}, screen, deps };
    const result = await answer(ctx, action, data?.acao);
    const { response, afterCommit } = result?.response ? result : { response: result };
    if (response.screen !== FlowScreen.DONE && response.screen !== FlowScreen.UNAVAILABLE) session.screen = response.screen;
    return { response, afterCommit };
  }, { database: deps.database, now: deps.now(), preview: deps.preview });
}
