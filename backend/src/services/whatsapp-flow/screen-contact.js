import { MOBILE_PHONE_MESSAGE, isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { isEmailAddress } from "../../../../shared/notification-contract.js";
import { FlowScreen } from "./flow-contract.js";
import { NEXT_BUTTON, fieldError, notice, screen, text } from "./flow-response.js";
import { flowSessionPhone } from "./flow-session.js";
import { renderAddress } from "./screen-address.js";

export function renderContact({ progress, session }, { message = "", errors = {} } = {}) {
  const tutor = progress.tutor || {};
  return screen(FlowScreen.CONTACT, {
    ...notice(message),
    botao: NEXT_BUTTON,
    init_phone: tutor.phone || flowSessionPhone(session.phone),
    init_email: tutor.email,
    err_phone: fieldError(errors.phone),
    err_email: fieldError(errors.email),
  });
}

export function contactIssues(contact = {}) {
  const issues = [];
  if (!isMobilePhone(contact.phone)) issues.push({ field: "phone", short: "Celular com DDD e o 9", message: MOBILE_PHONE_MESSAGE });
  if (contact.email && !isEmailAddress(contact.email)) issues.push({ field: "email", short: "E-mail inválido", message: "Informe um e-mail válido." });
  return issues;
}

export function continueFromContact(ctx) {
  const { progress, payload } = ctx;
  const contact = { phone: flowSessionPhone(payload.phone) || onlyPhoneDigits(payload.phone), email: text(payload.email) };
  progress.tutor = { ...progress.tutor, ...contact };

  const issues = contactIssues(contact);
  if (issues.length) {
    const errors = Object.fromEntries(issues.map(({ field, short }) => [field, short]));
    return renderContact(ctx, { message: issues[0].message, errors });
  }
  return renderAddress(ctx);
}
