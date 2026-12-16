import { AnimalTutorship, isAnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { FlowScreen } from "./flow-contract.js";
import { NEXT_BUTTON, notice, screen, shownText } from "./flow-response.js";

export function renderStart({ catalog, progress }, message = "") {
  const name = catalog.municipality.name;
  return screen(FlowScreen.START, {
    intro: progress?.scheduleFirst ? "Informe quem cuida dos animais." : name ? `Prefeitura de ${name}. Em poucos passos você solicita o procedimento para o seu animal.`
      : "Em poucos passos você solicita o procedimento para o seu animal.",
    ...notice(message),
    botao: NEXT_BUTTON,
  });
}

// The end of the Flow when the municipality cannot receive requests here: what happened and whom to talk to.
export function renderUnavailable(municipality = {}) {
  return screen(FlowScreen.UNAVAILABLE, {
    mensagem: "No momento não é possível solicitar procedimentos por aqui.",
    contato_texto: shownText(municipality.contact ? `Fale com a prefeitura: ${municipality.contact}` : "Procure a prefeitura do seu município."),
  });
}

// "Esse animal tem alguém que cuida dele?": a new answer starts the notices over; without a tutor nothing about one is kept.
export function continueFromStart(ctx, { renderTutor, renderNotices }) {
  const { progress, payload } = ctx;
  const tutorship = payload.tutorship;
  if (!isAnimalTutorship(tutorship)) return renderStart(ctx, "Informe se o animal tem alguém que cuida dele.");
  if (progress.tutorship && progress.tutorship !== tutorship) {
    progress.notify = "";
    progress.contacts = {};
  }
  progress.tutorship = tutorship;
  if (tutorship === AnimalTutorship.WITHOUT_TUTOR) {
    progress.tutor = {};
    return renderNotices(ctx);
  }
  return renderTutor(ctx);
}
