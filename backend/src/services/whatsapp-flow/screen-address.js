import { CepLookupStatus } from "../cep-lookup.js";
import { matchNeighborhood, neighborhoodField } from "./flow-catalog.js";
import { FlowScreen } from "./flow-contract.js";
import { NEXT_BUTTON, fieldError, notice, screen, text } from "./flow-response.js";
import { renderNotices } from "./screen-notices.js";

const CEP_ISSUE = { message: "Informe um CEP com 8 dígitos.", cepError: "CEP com 8 dígitos" };
const cepDigits = (value) => value.replace(/\D/g, "");

function readAddress(payload) {
  return {
    cep: text(payload.cep),
    address: text(payload.address),
    neighborhood: text(payload.neighborhood) || text(payload.neighborhood_texto),
    city: text(payload.city),
    state: text(payload.state).toUpperCase(),
  };
}

export function renderAddress({ catalog, progress }, { message = "", cepError = "" } = {}) {
  const tutor = progress.tutor || {};
  const field = neighborhoodField(catalog);
  return screen(FlowScreen.ADDRESS, {
    ...notice(message),
    botao: NEXT_BUTTON,
    init_cep: tutor.cep,
    init_address: tutor.address,
    init_neighborhood: field.listed ? matchNeighborhood(catalog, tutor.neighborhood) : "",
    init_neighborhood_texto: field.listed ? "" : tutor.neighborhood,
    init_city: tutor.city,
    init_state: tutor.state,
    bairros: field.options,
    bairro_lista_visivel: field.listed,
    bairro_texto_visivel: !field.listed,
    err_cep: fieldError(cepError),
  });
}

export function addressIssue(catalog, { cep, address, neighborhood, city, state } = {}) {
  if (cep && cepDigits(cep).length !== 8) return CEP_ISSUE;
  if (state && !/^[A-Z]{2}$/.test(state)) return { message: "Informe a UF com duas letras." };
  if (address?.length > 200) return { message: "Endereço muito longo." };
  if (city?.length > 120) return { message: "Cidade muito longa." };
  if (neighborhood?.length > 120) return { message: "Bairro muito longo." };
  if (neighborhood && catalog.neighborhoodNames.length && !matchNeighborhood(catalog, neighborhood)) {
    return { message: "Escolha um bairro da lista." };
  }
}

export async function findAddressByCep(ctx) {
  const { catalog, progress, payload, deps } = ctx;
  const address = readAddress(payload);
  const cep = cepDigits(address.cep);
  progress.tutor = { ...progress.tutor, ...address };
  if (cep.length !== 8) return renderAddress(ctx, CEP_ISSUE);

  const found = await deps.lookupCep(cep);
  if (found.status === CepLookupStatus.NOT_FOUND) {
    return renderAddress(ctx, { message: "CEP não encontrado. Preencha o endereço.", cepError: "CEP não encontrado" });
  }
  if (found.status !== CepLookupStatus.FOUND) {
    return renderAddress(ctx, { message: "Não conseguimos buscar o CEP agora. Preencha o endereço ou toque em Buscar endereço de novo." });
  }

  const { address: result } = found;
  const neighborhood = catalog.neighborhoodNames.length ? matchNeighborhood(catalog, result.neighborhood) : result.neighborhood;
  Object.assign(progress.tutor, {
    cep,
    address: address.address || result.address,
    neighborhood: neighborhood || address.neighborhood,
    city: result.city || address.city,
    state: result.state || address.state,
  });
  return renderAddress(ctx, { message: "Confira o endereço e complete com o número." });
}

export function continueFromAddress(ctx) {
  const { catalog, progress, payload } = ctx;
  const address = readAddress(payload);
  if (progress.scheduleFirst && !matchNeighborhood(catalog, address.neighborhood)) {
    progress.tutor = { ...progress.tutor, ...address };
    return renderAddress(ctx, { message: "Selecione o bairro do tutor." });
  }
  const issue = addressIssue(catalog, address);
  progress.tutor = { ...progress.tutor, ...address };
  if (issue) return renderAddress(ctx, issue);

  progress.tutor.cep = cepDigits(address.cep);
  if (address.neighborhood && catalog.neighborhoodNames.length) {
    progress.tutor.neighborhood = matchNeighborhood(catalog, address.neighborhood);
  }
  return renderNotices(ctx);
}

export function skipAddress(ctx) {
  const { progress } = ctx;
  progress.tutor = { ...progress.tutor, ...readAddress({}) };
  return renderNotices(ctx);
}
