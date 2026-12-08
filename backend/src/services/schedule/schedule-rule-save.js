import { httpError } from "../http-error.js";
import { updateConfigValueInTransaction } from "../../repositories/config-values.js";
import { readRuleScheduleDays, replaceScheduleDays } from "../../repositories/schedule-days.js";
import { loadScheduleReservations } from "../../repositories/schedule-availability.js";
import { loadFutureRuleVisits } from "../../repositories/adoption-visits.js";
import { scheduleReservationBookings } from "./schedule-booking.js";
import { AUDIT_ACTIONS } from "../audit.js";
import { mutateSchedule } from "./schedule-mutation.js";
import {
  SCHEDULE_RULES_KEY, ScheduleKind, SchedulePeriod, allocateScheduleBookings, buildScheduleOccurrences, matchesScheduleOccurrence, normalizeSlots,
  scheduleDate, scheduleKind, scheduleLocalDate, scheduleLocationAddress, scheduleMapUrl, scheduleRuleOccurrences,
} from "../../../../shared/schedule-contract.js";

const MAX_DATES = 1000;
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sab"];
const text = (value) => typeof value === "string" ? value.trim() : "";
const weekdayOf = (date) => new Date(`${scheduleDate(date)}T00:00:00Z`).getUTCDay();

function parseSlots(value) {
  const slots = normalizeSlots(value);
  if (!Array.isArray(value) || !slots.length || slots.length !== value.length || slots.reduce((count, slot) => count + slot.vacancies, 0) > 2147483647) {
    throw httpError(400, "Informe horários distintos, vagas inteiras e um fim posterior ao início da faixa.");
  }
  if (slots.some((slot, index) => slot.endTime && slots[index + 1]?.time < slot.endTime)) throw httpError(400, "As faixas de horário não podem se sobrepor.");
  return slots;
}

function locationFields(value) {
  const cep = value.locationCep;
  if (cep !== undefined && (typeof cep !== "string" || (cep && !/^\d{5}-?\d{3}$/.test(cep)))) {
    throw httpError(400, "Informe um CEP com oito dígitos para o local de atendimento.");
  }
  const addressUrl = scheduleMapUrl(value.addressUrl);
  if (text(value.addressUrl) && !addressUrl) throw httpError(400, "Informe um link do mapa começando com https:// ou http://.");
  return {
    locationName: text(value.locationName),
    locationAddress: text(value.locationAddress),
    ...(cep && { locationCep: cep.replace("-", "") }),
    addressUrl,
  };
}

async function ensureCampaignReservations(client, municipalityId, previous, next) {
  if (scheduleKind(previous?.kind) !== ScheduleKind.CAMPAIGN) return;
  const today = scheduleLocalDate();
  const stored = await readRuleScheduleDays(client, municipalityId, previous.id);
  const current = buildScheduleOccurrences(stored, [previous], today);
  const requests = await loadScheduleReservations(client, { municipalityId, dates: current.map(({ date }) => date) });
  if (!requests.length) return;
  const bookings = scheduleReservationBookings(requests).filter((booking) => !booking.occurrenceKey
    || current.some((day) => matchesScheduleOccurrence(day, booking.occurrenceKey)));
  const proposed = new Map(scheduleRuleOccurrences(next, { from: today }).map((day) => [day.date, day]));
  for (const day of allocateScheduleBookings(current, bookings)) {
    const future = proposed.get(day.date);
    const reserved = day.slots.filter((slot) => slot.remaining < slot.vacancies);
    if (reserved.some((slot) => !future || !future.active || next.kind !== ScheduleKind.CAMPAIGN || future.locationName !== day.locationName
      || !future.slots.some((item) => item.time === slot.time && item.vacancies >= slot.vacancies - slot.remaining))) {
      throw Object.assign(new Error(`A parada de ${day.date} tem reservas. Reagende os atendimentos antes de remover a parada ou reduzir as vagas.`), { status: 409 });
    }
  }
}

async function ensureAdoptionReservations(client, municipalityId, previous, next) {
  if (!previous || scheduleKind(previous.kind) !== ScheduleKind.REGULAR) return;
  const visits = await loadFutureRuleVisits(client, { municipalityId, ruleId: previous.id });
  if (!visits.length) return;
  const dates = [...new Set(visits.map(({ date }) => date))].sort();
  const from = dates[0];
  const to = dates.at(-1);
  const stored = await readRuleScheduleDays(client, municipalityId, previous.id);
  const current = buildScheduleOccurrences(stored, [previous], from, to);
  const proposed = scheduleRuleOccurrences(next, { from, to });
  const reservations = await loadScheduleReservations(client, { municipalityId, dates });
  const occupied = allocateScheduleBookings(current, scheduleReservationBookings(reservations));
  for (const visit of visits) {
    const before = occupied.find((day) => matchesScheduleOccurrence(day, visit.occurrenceKey) && scheduleDate(day.date) === visit.date);
    const after = proposed.find((day) => scheduleDate(day.date) === visit.date);
    const slot = before?.slots.find(({ time }) => time === visit.time);
    if (!after?.active || after.kind !== ScheduleKind.REGULAR || !slot || after.locationName !== visit.locationName
      || scheduleLocationAddress(after) !== visit.locationAddress
      || !after.slots.some(({ time, vacancies }) => time === visit.time && vacancies >= slot.vacancies - slot.remaining)) {
      throw Object.assign(new Error(`A agenda de ${visit.date} tem uma visita de adoção. Remarque a visita antes de alterar o horário, o local ou reduzir as vagas.`), { status: 409 });
    }
  }
}

function parseCampaign(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_DATES) throw httpError(400, "Informe as datas do mutirão.");
  const dates = new Set();
  return value.map((occurrence, index) => {
    const date = scheduleDate(occurrence?.date);
    const location = locationFields(occurrence || {});
    if (!date || !location.locationName || !location.locationAddress) throw httpError(400, "Informe a data, o bairro e o endereço de cada parada do Buscão.");
    if (dates.has(date)) throw httpError(400, "Cada ocorrência do mutirão precisa ter uma data diferente.");
    dates.add(date);
    return { id: text(occurrence.id) || String(index), date, ...location,
      ...(occurrence.slots !== undefined && { slots: parseSlots(occurrence.slots) }) };
  }).sort((left, right) => left.date.localeCompare(right.date));
}

function validateRule(input, id, municipalityId) {
  const description = text(input?.description);
  if (!id || !description) throw httpError(400, "Informe a descrição da agenda.");
  const { kind, period } = input;
  if (!Object.values(ScheduleKind).includes(kind) || !Object.values(SchedulePeriod).includes(period)) throw httpError(400, "Selecione o tipo e o período da agenda.");
  const rule = { id, description, municipalityId, active: input.active !== false, kind, period };
  if (kind === ScheduleKind.CAMPAIGN) {
    const occurrences = parseCampaign(input.occurrences);
    const slots = input.slots ? parseSlots(input.slots) : undefined;
    if (!slots && occurrences.some((day) => !day.slots)) throw httpError(400, "Informe as faixas padrão do Buscão.");
    return { ...rule, period: SchedulePeriod.SINGLE_DAY, start: occurrences[0].date, end: occurrences.at(-1).date,
      publicName: text(input.publicName).slice(0, 100), hideSoldOut: input.hideSoldOut === true, ...(slots && { slots }), occurrences };
  }

  const start = scheduleDate(input.start);
  const isRecurring = period === SchedulePeriod.RECURRING;
  const end = isRecurring ? scheduleDate(input.end) : start;
  if (!start || !end || end < start) throw httpError(400, "Informe um período válido. A data final deve ser igual ou posterior à inicial.");
  const weekdays = isRecurring ? input.weekdays : [weekdayOf(start)];
  if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw httpError(400, "Selecione os dias de atendimento.");
  }
  const repeatEvery = isRecurring ? Number(input.repeatEvery) : 1;
  if (!Number.isSafeInteger(repeatEvery) || repeatEvery < 1) throw httpError(400, "Informe um intervalo inteiro de semanas.");
  return { ...rule, start, end, weekdays: [...new Set(weekdays)], repeatEvery, ...locationFields(input), slots: parseSlots(input.slots) };
}

export async function saveScheduleRule({ input, id, municipalityId, editing, audit, transaction }) {
  const rule = validateRule(input, id, municipalityId);
  const occurrences = scheduleRuleOccurrences(rule, { limit: MAX_DATES + 1 });
  if (!occurrences.length) throw httpError(400, "O período informado não tem datas de atendimento.");
  if (occurrences.length > MAX_DATES) throw httpError(400, "A agenda excede o limite de datas por operação.");
  const days = occurrences.map((day) => ({
    date: day.date, weekday: WEEKDAYS[weekdayOf(day.date)], slots: day.slots, vacancies: day.vacancies,
    location_name: day.locationName, location_address: day.locationAddress, address_url: day.addressUrl,
    active: day.active, schedule_rule_id: id,
  }));

  async function persist(client) {
    let savedRule = rule;
    let retriedCreation = false;
    let previousRule;
    await updateConfigValueInTransaction(client, SCHEDULE_RULES_KEY, municipalityId, (value) => {
      const rules = Array.isArray(value) ? value : [];
      const previous = rules.find((item) => item?.id === id);
      previousRule = previous;
      if (editing && !previous) throw Object.assign(new Error("Agenda não encontrada neste município."), { status: 404 });
      if (!editing && previous) {
        savedRule = previous;
        retriedCreation = true;
        return undefined;
      }
      savedRule = { ...rule, createdAt: previous?.createdAt || new Date().toISOString() };
      return previous ? rules.map((item) => item === previous ? savedRule : item) : [savedRule, ...rules];
    }, { ...audit, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: SCHEDULE_RULES_KEY, changes: { ruleId: id } });
    if (!retriedCreation) {
      await ensureCampaignReservations(client, municipalityId, previousRule, savedRule);
      await ensureAdoptionReservations(client, municipalityId, previousRule, savedRule);
    }
    const savedDays = retriedCreation
      ? await readRuleScheduleDays(client, municipalityId, id)
      : await replaceScheduleDays(client, municipalityId, id, days);
    return { rule: savedRule, days: savedDays };
  }
  return transaction ? persist(transaction) : mutateSchedule({ municipalityId }, persist);
}
