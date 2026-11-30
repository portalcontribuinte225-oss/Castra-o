import { isValidCpf } from "../../utils.js";
import { validateTutorName } from "../../../../shared/tutor-identity-contract.js";
import { FlowScreen } from "./flow-contract.js";
import { NEXT_BUTTON, fieldError, notice, screen, text } from "./flow-response.js";
import { renderContact } from "./screen-contact.js";

export function renderTutor({ progress }, { message = "", errors = {} } = {}) {
  const tutor = progress.tutor || {};
  return screen(FlowScreen.TUTOR, {
    ...notice(message),
    botao: NEXT_BUTTON,
    init_tutor: tutor.tutor,
    init_cpf: tutor.cpf,
    err_tutor: fieldError(errors.tutor),
    err_cpf: fieldError(errors.cpf),
  });
}

export function tutorIssues(tutor = {}) {
  const issues = [];
  const nameIssue = validateTutorName(tutor.tutor);
  if (nameIssue) issues.push({ field: "tutor", short: "Nome com 2 a 160 letras", message: nameIssue });
  if (!isValidCpf(tutor.cpf)) issues.push({ field: "cpf", short: "CPF inválido", message: "Informe um CPF válido." });
  return issues;
}

export function continueFromTutor(ctx) {
  const { progress, payload } = ctx;
  const identity = { tutor: text(payload.tutor), cpf: String(payload.cpf ?? "").replace(/\D/g, "") };
  progress.tutor = { ...progress.tutor, ...identity };

  const issues = tutorIssues(identity);
  if (issues.length) {
    const errors = Object.fromEntries(issues.map(({ field, short }) => [field, short]));
    return renderTutor(ctx, { message: issues[0].message, errors });
  }
  return renderContact(ctx);
}
