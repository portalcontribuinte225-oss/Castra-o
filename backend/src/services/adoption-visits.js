import { ACTIVE_ADOPTION_VISITS, AdoptionProcessAction, AdoptionStatus, AdoptionVisitEvent, AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { ScheduleKind, matchesScheduleOccurrence, scheduleDate, scheduleLocalDate, scheduleLocationAddress, scheduleSlotTime } from "../../../shared/schedule-contract.js";
import { findAdoptionVisit, insertAdoptionVisit, closeAdoptionVisit } from "../repositories/adoption-visits.js";
import { withAuthTransaction } from "../repositories/auth-users.js";
import { isUuid } from "../repositories/request-tracking.js";
import { adoptionProcessChange } from "./adoption-process.js";
import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";
import { getAvailability } from "./schedule/schedule-booking.js";
import { httpError } from "./http-error.js";

export async function lockAdoption(client, { municipalityId, adoptionId }) {
  const { rows } = await client.query("SELECT * FROM adoptions WHERE municipality_id=$1 AND id=$2 FOR UPDATE", [municipalityId, adoptionId]);
  if (!rows[0]) throw httpError(404, "Animal não encontrado.");
  return rows[0];
}

export async function bookAdoptionVisit({ municipalityId, adoptionId, body, actor }, database) {
  const { operationId, interestId, occurrenceKey, replacementId } = body;
  const date = scheduleDate(body.date);
  const time = scheduleSlotTime(body.time);
  if (!isUuid(operationId) || !isUuid(interestId) || (replacementId && !isUuid(replacementId))
    || !date || date < scheduleLocalDate() || !time || time !== body.time || typeof occurrenceKey !== "string" || !occurrenceKey) {
    throw httpError(400, "Selecione o interessado, a data, o local e o horário da visita.");
  }

  return withAuthTransaction(async (client) => {
    await lockMunicipalSchedule(client, municipalityId);
    const scope = { municipalityId, adoptionId };
    const adoption = await lockAdoption(client, scope);
    const repeated = await findAdoptionVisit(client, { ...scope, visitId: operationId });
    if (repeated) return { visit: repeated, created: false };
    const current = await findAdoptionVisit(client, scope);
    const active = current && ACTIVE_ADOPTION_VISITS.includes(current.status) ? current : null;
    if ((active?.id ?? null) !== (replacementId || null)) throw httpError(409, "A visita mudou. Atualize a ficha antes de marcar outro horário.");
    const continuing = adoption.status === AdoptionStatus.IN_PROGRESS;
    if (continuing && adoption.selected_interest_id !== interestId) throw httpError(409, "Cancele a seleção atual antes de escolher outro interessado.");
    const start = continuing ? null : adoptionProcessChange(adoption, { action: AdoptionProcessAction.START, interestId, actor });
    if (!adoption.interests?.some(({ id }) => id === interestId)) throw httpError(409, "Interessado indisponível.");

    const { days } = await getAvailability(client, { municipalityId, from: date, to: date, excludeVisitId: active?.id });
    const day = days.find((option) => option.kind === ScheduleKind.REGULAR && matchesScheduleOccurrence(option, occurrenceKey));
    if (!day?.slots.some((slot) => slot.time === time && slot.remaining > 0)) throw httpError(409, "O horário escolhido não tem mais vaga.");

    if (active) await closeAdoptionVisit(client, { ...scope, status: AdoptionVisitStatus.CANCELLED });
    const visit = await insertAdoptionVisit(client, { ...scope, id: operationId, interestId, day, time,
      locationAddress: scheduleLocationAddress(day), userId: actor.id });
    if (new Date(visit.visitAt).getTime() <= Date.now()) throw httpError(400, "Escolha um horário futuro para a visita.");
    const history = start ? JSON.parse(start.process_history) : adoption.process_history || [];
    history.push({ action: active ? AdoptionVisitEvent.RESCHEDULED : AdoptionVisitEvent.BOOKED, at: new Date().toISOString(),
      userId: actor.id, userName: actor.name || "", interestId, visitId: visit.id, date, time, locationName: day.locationName });
    await client.query("UPDATE adoptions SET status=$3, selected_interest_id=$4, process_history=$5::jsonb WHERE municipality_id=$1 AND id=$2",
      [municipalityId, adoptionId, AdoptionStatus.IN_PROGRESS, interestId, JSON.stringify(history)]);
    return { visit, created: true };
  }, database);
}
