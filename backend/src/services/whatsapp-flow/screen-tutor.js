import { isValidCpf } from "../../utils.js";
import { normalizeNeighborhoodName } from "../neighborhood-defaults.js";
import { CepLookupStatus } from "../cep-lookup.js";
import { validateTutorName } from "../../../../shared/tutor-identity-contract.js";
import { MOBILE_PHONE_MESSAGE, isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { isEmailAddress } from "../../../../shared/notification-contract.js";
import { FlowScreen } from "./flow-contract.js";
import { flowSessionPhone } from "./flow-session.js";
import { neighborhoodField } from "./flow-catalog.js";
import { fieldError, notice, screen, text } from "./flow-response.js";

const MAX_NEIGHBORHOOD = 120;
const digits = (value) => String(value ?? "").replace(/\D/g, "");

// The registered name a typed neighborhood matches, ignoring case and accents, or "".
export function matchNeighborhood(catalog, value) {
  const key = normalizeNeighborhoodName(value);
  return key ? catalog.neighborhoodNames.find((name) => normalizeNeighborhoodName(name) === key) || "" : "";
}

function readTutor(payload) {
  return {
    tutor: text(payload.tutor), cpf: digits(payload.cpf), phone: flowSessionPhone(payload.phone) || onlyPhoneDigits(payload.phone), email: text(payload.email),
    cep: digits(payload.cep), address: text(payload.address), neighborhood: text(payload.neighborhood) || text(payload.neighborhood_texto),
    city: text(payload.city), state: text(payload.state).toUpperCase(),
  };
}

export function renderTutor({ catalog, progress, session }, { message = "", errors = {} } = {}) {
  const tutor = progress.tutor || {};
  const field = neighborhoodField(catalog);
  const listedValue = field.listed ? matchNeighborhood(catalog, tutor.neighborhood) : "";
  return screen(FlowScreen.TUTOR, {
    ...notice(message),
    init_tutor: tutor.tutor || "", init_cpf: tutor.cpf || "", init_phone: tutor.phone || session.phone || "", init_email: tutor.email || "",
    init_cep: tutor.cep || "", init_address: tutor.address || "", init_neighborhood: listedValue,
    init_neighborhood_texto: field.listed ? "" : tutor.neighborhood || "", init_city: tutor.city || "", init_state: tutor.state || "",
    bairros: field.options, bairro_lista_visivel: field.listed, bairro_texto_visivel: !field.listed,
    err_tutor: fieldError(errors.tutor), err_cpf: fieldError(errors.cpf), err_phone: fieldError(errors.phone),
    err_email: fieldError(errors.email), err_cep: fieldError(errors.cep),
    botao: "Continuar",
  });
}

// "Buscar endereço": the CEP fills the street (only an empty one), the neighborhood (as registered), the city and the UF.
export async function findTutorCep(ctx) {
  const { catalog, progress, payload, deps } = ctx;
  const tutor = readTutor(payload);
  progress.tutor = tutor;
  if (tutor.cep.length !== 8) return renderTutor(ctx, { message: "Informe um CEP com 8 dígitos.", errors: { cep: "CEP com 8 dígitos" } });
  const found = await deps.lookupCep(tutor.cep);
  if (found.status === CepLookupStatus.NOT_FOUND) {
    return renderTutor(ctx, { message: "CEP não encontrado. Preencha o endereço.", errors: { cep: "CEP não encontrado" } });
  }
  if (found.status !== CepLookupStatus.FOUND) {
    return renderTutor(ctx, { message: "Não conseguimos buscar o CEP agora. Preencha o endereço ou toque em Buscar endereço de novo." });
  }
  const { address } = found;
  progress.tutor = {
    ...tutor,
    address: tutor.address || address.address,
    neighborhood: (catalog.neighborhoodNames.length ? matchNeighborhood(catalog, address.neighborhood) : address.neighborhood) || tutor.neighborhood,
    city: address.city || tutor.city,
    state: address.state || tutor.state,
  };
  return renderTutor(ctx, { message: "Confira o endereço e complete com o número." });
}

// The same rules as the site's tutor step; each issue marks its field and the first one is told in full.
export function tutorIssues(catalog, tutor) {
  const issues = [];
  const nameIssue = validateTutorName(tutor.tutor);
  if (nameIssue) issues.push({ field: "tutor", short: "Nome com 2 a 160 letras", message: nameIssue });
  if (!isValidCpf(tutor.cpf)) issues.push({ field: "cpf", short: "CPF inválido", message: "Informe um CPF válido." });
  if (!isMobilePhone(tutor.phone)) issues.push({ field: "phone", short: "Celular com DDD e o 9", message: MOBILE_PHONE_MESSAGE });
  if (tutor.email && !isEmailAddress(tutor.email)) issues.push({ field: "email", short: "E-mail inválido", message: "Informe um e-mail válido." });
  if (tutor.cep && tutor.cep.length !== 8) issues.push({ field: "cep", short: "CEP com 8 dígitos", message: "Informe um CEP com 8 dígitos." });
  if (tutor.state && !/^[A-Z]{2}$/.test(tutor.state)) issues.push({ field: "state", message: "Informe a UF com duas letras." });
  if (tutor.neighborhood.length > MAX_NEIGHBORHOOD) issues.push({ field: "neighborhood", message: "Bairro muito longo." });
  else if (tutor.neighborhood && catalog.neighborhoodNames.length && !matchNeighborhood(catalog, tutor.neighborhood)) {
    issues.push({ field: "neighborhood", message: "Escolha um bairro da lista." });
  }
  return issues;
}

export function continueFromTutor(ctx, { renderNotices }) {
  const { catalog, progress, payload } = ctx;
  const tutor = readTutor(payload);
  const issues = tutorIssues(catalog, tutor);
  progress.tutor = tutor;
  if (issues.length) {
    return renderTutor(ctx, { message: issues[0].message, errors: Object.fromEntries(issues.filter((issue) => issue.short).map((issue) => [issue.field, issue.short])) });
  }
  if (tutor.neighborhood && catalog.neighborhoodNames.length) progress.tutor.neighborhood = matchNeighborhood(catalog, tutor.neighborhood);
  return renderNotices(ctx);
}
