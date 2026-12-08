import { buildScheduleOccurrences, allocateScheduleBookings, requestScheduleBookings, matchesScheduleOccurrence, ScheduleKind, scheduleKind, scheduleDate, displayScheduleDate, scheduleLocalDate, scheduleLocationAddress } from "../../../../shared/schedule-contract.js";
import { adoptionVisitBooking } from "../../../../shared/adoption-contract.js";
import { RequestStatus, isProcedureRequest, requestStatusOf } from "../../../../shared/request-contract.js";
import { appointmentNumberOfAnimals, hasStoredProcedures } from "../../../../shared/request-procedure-contract.js";
import { loadScheduleAvailability, loadScheduleCalendar, loadScheduleReservations } from "../../repositories/schedule-availability.js";
import { isInternalUser } from "../../tenant.js";

export const REQUEST_SCHEDULE_COLUMNS = Object.freeze([
  "schedule_date", "schedule_location_name", "schedule_address", "schedule_address_url", "schedule_municipality",
]);

const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
export function availabilityRange(input = {}, now = new Date()) {
  const from = input.from ? scheduleDate(input.from) : scheduleLocalDate(now);
  if (!from) fail("Informe um período válido de até 93 dias.", 400);
  const to = input.to ? scheduleDate(input.to) : new Date(Date.parse(`${from}T00:00:00Z`) + 92 * 86400000).toISOString().slice(0, 10);
  if (!from || !to || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 93) fail("Informe um período válido de até 93 dias.", 400);
  return { from, to };
}
export const scheduleReservationBookings = (rows) => rows.flatMap((row) => row.visit_occurrence_key
  ? [adoptionVisitBooking({ date: row.schedule_date, occurrenceKey: row.visit_occurrence_key, time: row.visit_time })]
  : requestScheduleBookings(row));

export async function getAvailability(database, { municipalityId, from, to, excludeId }) {
  const source = await loadScheduleAvailability(database, { municipalityId, from, to, excludeId });
  return { days: allocateScheduleBookings(buildScheduleOccurrences(source.days, source.rules, from, to), scheduleReservationBookings(source.requests)), from, to };
}
export async function getCampaignAvailability(database, { municipalityId, from = scheduleLocalDate(), excludeId }) {
  const { days, rules } = await loadScheduleCalendar(database, municipalityId);
  const campaigns = rules.filter((rule) => scheduleKind(rule.kind) === ScheduleKind.CAMPAIGN);
  const ruleIds = new Set(campaigns.map(({ id }) => id));
  const stops = buildScheduleOccurrences(days.filter((day) => ruleIds.has(day.schedule_rule_id)), campaigns, from);
  if (!stops.length) return { days: [] };
  const dates = new Set(stops.map(({ date }) => date));
  const calendar = buildScheduleOccurrences(days, rules, from, scheduleDate(stops.at(-1).date)).filter(({ date }) => dates.has(date));
  const requests = await loadScheduleReservations(database, { municipalityId, dates: stops.map(({ date }) => date), excludeId });
  return { days: allocateScheduleBookings(calendar, scheduleReservationBookings(requests)).filter(({ kind }) => kind === ScheduleKind.CAMPAIGN) };
}
export async function reserveRequestSchedule(client, { body, municipalityId, user, internal = isInternalUser(user), excludeId, requiredScheduleKind, now = new Date() }) {
  const type = body.request_type ?? body.requestType ?? body.type;
  if ([RequestStatus.CANCELLED, RequestStatus.REJECTED].includes(requestStatusOf(body))) return body;
  const workflow = { ...(body.workflow_data || body.workflowData || {}) };
  // The agenda is a fixed step of every procedure. Staff may register an unscheduled visit; public omission never grants that privilege.
  const required = !internal || Boolean(body.schedule_date || body.preferredSchedule || body.appointment);
  if (!required || !isProcedureRequest(type)) {
    for (const key of ["scheduleOccurrenceKey", "scheduleSlotTime", "scheduleTime", "scheduleKind", "scheduleEndTime", "schedulePublicName"]) delete workflow[key];
    return { ...body, schedule_date: null, preferredSchedule: "", appointment: "", scheduleLocationName: "", schedule_location_name: "",
      scheduleAddress: "", schedule_address: "", scheduleAddressUrl: "", schedule_address_url: "", scheduleMunicipality: "", schedule_municipality: "",
      scheduleOccurrenceKey: "", scheduleSlotTime: "", scheduleTime: "", workflow_data: workflow };
  }
  const date = scheduleDate(body.schedule_date || body.preferredSchedule || body.appointment);
  if (!date || date < scheduleLocalDate(now)) fail("Escolha uma data disponível na agenda.", 400);
  const { days } = await getAvailability(client, { municipalityId, from: date, to: date, excludeId });
  const candidates = days.filter((day) => !workflow.scheduleOccurrenceKey || matchesScheduleOccurrence(day, workflow.scheduleOccurrenceKey));
  if (candidates.length !== 1) fail("A ocorrência da agenda mudou. Escolha a data e o local novamente.");
  const day = candidates[0];
  if (requiredScheduleKind && day.kind !== requiredScheduleKind) fail("Escolha um horário da Agenda Normal.");
  const count = Math.max(Array.isArray(body.animals) ? body.animals.length : 0, 1);
  const time = workflow.scheduleSlotTime || workflow.scheduleTime || body.scheduleSlotTime || body.scheduleTime;
  const slot = time ? day.slots.find((item) => item.time === time) : day.slots.find((item) => item.remaining >= count);
  if (!slot || slot.remaining < count) fail("As vagas desse horário se esgotaram. Escolha outro horário.");
  return {
    ...body, schedule_date: displayScheduleDate(date), preferredSchedule: displayScheduleDate(date),
    schedule_location_name: day.locationName, schedule_address: scheduleLocationAddress(day), schedule_address_url: day.addressUrl,
    schedule_municipality: body.municipality || "", workflow_data: { ...workflow, scheduleOccurrenceKey: day.occurrenceKey,
      scheduleSlotTime: slot.time, scheduleTime: slot.time, scheduleEndTime: slot.endTime || "", scheduleKind: day.kind,
      schedulePublicName: day.publicName || "" },
  };
}
// Check the whole open group under the municipal lock. The process's own places are excluded from occupancy.
export async function checkProcedureSchedule(client, { request, animals, selection, now }) {
  if (!selection) return { error: "A reserva atual não identifica um único horário.", status: 409 };
  const { date } = selection;
  if (date < scheduleLocalDate(now)) return { error: "A data do horário escolhido já passou.", status: 400 };
  const { days } = await getAvailability(client, { municipalityId: request.municipality_id, from: date, to: date, excludeId: request.id });
  const day = days.find((item) => matchesScheduleOccurrence(item, selection.occurrenceKey));
  if (!day) return { error: "A data ou o local do horário reservado não está mais na agenda.", status: 409 };
  const slot = day.slots.find((item) => item.time === selection.time);
  if (!slot) return { error: "Esse horário não existe mais na agenda.", status: 409 };
  if (slot.remaining < appointmentNumberOfAnimals(animals)) return { error: "Esse horário não tem vagas suficientes para os animais do processo.", status: 409 };
  return { schedule: { date: displayScheduleDate(date), occurrenceKey: day.occurrenceKey, slotTime: selection.time,
    endTime: slot.endTime || "", kind: day.kind, publicName: day.publicName || "",
    locationName: day.locationName, address: scheduleLocationAddress(day), addressUrl: day.addressUrl } };
}

function procedureBookingSignature(request) {
  return requestScheduleBookings(request).map(({ date, occurrenceKey, slotTime, count }) =>
    JSON.stringify([scheduleDate(date), occurrenceKey, slotTime, count])).sort().join("\n");
}

export function bookingChanged(previous, next) {
  const before = previous.workflow_data || {}, after = next.workflow_data || {};
  return previous.schedule_date !== next.schedule_date
    || previous.request_type !== next.request_type
    || ((hasStoredProcedures(previous) || hasStoredProcedures(next)) && procedureBookingSignature(previous) !== procedureBookingSignature(next))
    || before.scheduleOccurrenceKey !== after.scheduleOccurrenceKey
    || (before.scheduleSlotTime || before.scheduleTime) !== (after.scheduleSlotTime || after.scheduleTime)
    || before.scheduleTime !== after.scheduleTime
    || Math.max(previous.animals?.length || 0, 1) !== Math.max(next.animals?.length || 0, 1)
    || (previous.status === RequestStatus.CANCELLED && next.status !== RequestStatus.CANCELLED);
}
