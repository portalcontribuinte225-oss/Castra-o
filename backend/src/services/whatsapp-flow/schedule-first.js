import { DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE } from "../../../../shared/breed-options-contract.js";
import { FlowAction, FlowRequestAction, FlowScreen, NO_BREED_ID } from "./flow-contract.js";
import { neighborhoodField } from "./flow-catalog.js";
import { renderStart, renderUnavailable } from "./screen-start.js";
import { renderAnimalStep, chooseAnimalAction, returnToAnimals } from "./screen-animal.js";
import { renderSchedule } from "./screen-schedule.js";
import { renderPhoto } from "./screen-documents.js";
import { continueFromNotices } from "./screen-notices.js";

// Only sessions opened by the configured sender for this contract enter here.
// The screen names stay compatible with the existing review, documents and registration.
const animalActions = new Set([FlowAction.ANIMAL_PROCEDURES, FlowAction.ANIMAL_SPECIES, FlowAction.ANIMAL_SAVE]);

function adaptAnimal(payload) {
  const breed = payload.breedDescription;
  const undefinedBreed = breed === NO_BREED_ID;
  return {
    ...payload,
    breedType: undefinedBreed ? UNDEFINED_BREED_TYPE : breed ? DEFINED_BREED_TYPE : "",
    breedDescription: undefinedBreed ? "" : breed,
    breedDescription_texto: "",
    neighborhood_texto: "",
    hasChip: payload.hasChip === true || payload.hasChip === "true",
  };
}

export async function scheduleFirstAnswer(ctx, action, acao, { answer, chooseSchedule }) {
  const { progress, catalog, session } = ctx;
  if (action === FlowRequestAction.INIT) {
    if (!catalog.requestTypes.length || !catalog.species.length || !neighborhoodField(catalog).listed) {
      return renderUnavailable(catalog.municipality);
    }
    if (!session.screen || session.screen === FlowScreen.SCHEDULE) return renderSchedule(ctx);
  }
  if (action === FlowRequestAction.BACK) {
    const left = ctx.screen || session.screen;
    if (left === FlowScreen.ANIMAL) return renderSchedule(ctx);
    if (left === FlowScreen.START) return returnToAnimals(ctx);
  }
  if (action === FlowRequestAction.DATA_EXCHANGE) {
    if (acao === FlowAction.SCHEDULE_CONTINUE) return chooseSchedule(ctx, {}, () => renderAnimalStep(ctx));
    if (animalActions.has(acao)) ctx.payload = adaptAnimal(ctx.payload);
    if (acao === FlowAction.ANIMAL_LIST) {
      return chooseAnimalAction(ctx, { renderSchedule: () => renderStart(ctx) });
    }
    if (acao === FlowAction.NOTICES_CONTINUE) return continueFromNotices(ctx, { renderAnimalStep: renderPhoto });
    if (acao === FlowAction.ADDRESS_SKIP) return answer(ctx, action, FlowAction.ADDRESS_CONTINUE);
    if (acao === FlowAction.RESCHEDULE_CONTINUE && !progress.declarationAccepted) {
      return renderSchedule(ctx, { screenName: FlowScreen.RESCHEDULE, message: "Volte e aceite a declaração antes de enviar." });
    }
  }
  return answer(ctx, action, acao);
}
