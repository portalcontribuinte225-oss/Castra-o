import { followUpContacts, isEmailAddress } from "../../../../shared/notification-contract.js";
import { MOBILE_PHONE_MESSAGE, isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { FlowScreen, NoticesAnswer } from "./flow-contract.js";
import { NEXT_BUTTON, fieldError, notice, screen, text } from "./flow-response.js";
import { flowSessionPhone } from "./flow-session.js";

const NO_CHANNEL_TEXT = "Este município ainda não envia avisos por celular e nenhum e-mail foi informado. Toque na seta ← e informe um e-mail, ou escolha Não precisa.";
const NO_PHONE_CHANNEL_TEXT = "Este município ainda não envia avisos por celular. Informe um e-mail para receber os avisos.";

const withoutTutor = (progress) => progress.tutorship === AnimalTutorship.WITHOUT_TUTOR;

export function renderNotices({ progress, session }, { message = "", errors = {} } = {}) {
  const semTutor = withoutTutor(progress);
  const contacts = (semTutor ? progress.contacts : progress.tutor) || {};
  return screen(FlowScreen.NOTICES, {
    ...notice(message),
    sem_tutor: semTutor,
    quer_avisos: progress.notify === NoticesAnswer.YES,
    init_notify: progress.notify || "",
    init_contato_phone: contacts.phone || (semTutor ? session.phone : ""),
    init_contato_email: contacts.email || "",
    err_contato_phone: fieldError(errors.phone),
    err_contato_email: fieldError(errors.email),
    botao: NEXT_BUTTON,
  });
}

// "Quer receber avisos sobre esta solicitação?": a yes needs a contact the municipality can reach (the tutor's, or one typed here
// without a tutor); a no sends no contact with the request.
export function continueFromNotices(ctx, { renderAnimalStep }) {
  const { catalog, progress, payload } = ctx;
  const answer = payload.notify;
  const typed = { phone: flowSessionPhone(payload.phone) || onlyPhoneDigits(payload.phone), email: text(payload.email) };
  if (withoutTutor(progress)) progress.contacts = typed;
  if (![NoticesAnswer.YES, NoticesAnswer.NO].includes(answer)) {
    return renderNotices(ctx, { message: "Informe se quer receber avisos sobre a solicitação." });
  }
  progress.notify = answer;
  if (answer === NoticesAnswer.YES) {
    const contacts = withoutTutor(progress) ? typed : { phone: progress.tutor?.phone || "", email: progress.tutor?.email || "" };
    const errors = {};
    if (withoutTutor(progress)) {
      if (typed.email && !isEmailAddress(typed.email)) errors.email = "E-mail inválido";
      if (typed.phone && catalog.phoneEnabled && !isMobilePhone(typed.phone)) errors.phone = "Celular com DDD e o 9";
    }
    if (errors.phone || errors.email) return renderNotices(ctx, { message: errors.phone ? MOBILE_PHONE_MESSAGE : "Informe um e-mail válido.", errors });
    const reachable = followUpContacts(contacts, { phoneEnabled: catalog.phoneEnabled });
    if (!reachable.email && !reachable.phone) {
      const message = !withoutTutor(progress) ? NO_CHANNEL_TEXT : catalog.phoneEnabled ? "Informe ao menos um contato válido." : NO_PHONE_CHANNEL_TEXT;
      return renderNotices(ctx, { message });
    }
  }
  return renderAnimalStep(ctx);
}
