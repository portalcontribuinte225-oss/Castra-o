import { AdoptionInterestStatus, AdoptionProcessAction, AdoptionStatus, formatAdoptionAgeMonths, parseAdoptionAgeMonths } from "../../../shared/adoption-contract.js";
import { isUuid } from "../repositories/request-tracking.js";
import { httpError } from "./http-error.js";

export function adoptionAgeFields(input) {
  if (!Object.hasOwn(input, "age_months")) {
    const age = typeof input.age === "string" ? input.age.trim() : "";
    return { age, age_months: parseAdoptionAgeMonths(age) };
  }
  const months = input.age_months;
  if (months !== null && (!Number.isInteger(months) || months < 0 || months > 1200)) throw httpError(400, "Informe uma idade aproximada em meses válida.");
  return { age: formatAdoptionAgeMonths(months), age_months: months };
}

export function adoptionProcessChange(adoption, { action, interestId, reason, actor, now = new Date() }) {
  const interests = Array.isArray(adoption.interests) ? adoption.interests : [];
  const available = !adoption.status || adoption.status === AdoptionStatus.AVAILABLE;
  const inProgress = adoption.status === AdoptionStatus.IN_PROGRESS;
  let selectedInterestId = adoption.selected_interest_id;
  let status;
  let updatedInterests = interests;
  let cancellationReason;

  if (action === AdoptionProcessAction.START) {
    if (!available) throw httpError(409, "Somente um animal disponível pode iniciar a adoção.");
    const selected = isUuid(interestId) && interests.find(({ id }) => id === interestId);
    if (!selected) throw httpError(400, "Selecione um interessado deste animal.");
    selectedInterestId = interestId;
    status = AdoptionStatus.IN_PROGRESS;
    updatedInterests = [selected];
  } else if (action === AdoptionProcessAction.CANCEL) {
    if (!inProgress) throw httpError(409, "O animal precisa estar em processo de adoção.");
    cancellationReason = typeof reason === "string" ? reason.trim() : "";
    if (!cancellationReason || cancellationReason.length > 2000) throw httpError(400, "Informe o motivo do cancelamento (até 2.000 caracteres).");
    selectedInterestId = null;
    status = AdoptionStatus.AVAILABLE;
  } else if (action === AdoptionProcessAction.COMPLETE) {
    if (!inProgress || !selectedInterestId || !interests.some(({ id }) => id === selectedInterestId)) {
      throw httpError(409, "Inicie a adoção e vincule um interessado antes de concluir.");
    }
    status = AdoptionStatus.ADOPTED;
    updatedInterests = interests.map((interest) => ({ ...interest,
      status: interest.id === selectedInterestId ? AdoptionInterestStatus.SELECTED : AdoptionInterestStatus.NOT_SELECTED,
    }));
  } else {
    throw httpError(400, "Ação de adoção inválida.");
  }

  const history = Array.isArray(adoption.process_history) ? adoption.process_history : [];
  return {
    status,
    selected_interest_id: selectedInterestId,
    process_history: JSON.stringify([...history, { action, at: now.toISOString(), userId: actor.id,
      userName: actor.name || "", interestId: selectedInterestId || adoption.selected_interest_id, ...(cancellationReason && { reason: cancellationReason }) }]),
    ...(updatedInterests !== interests && { interests: JSON.stringify(updatedInterests) }),
  };
}
