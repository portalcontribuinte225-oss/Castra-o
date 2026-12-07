import { updateConfigValueInTransaction } from "../../repositories/config-values.js";
import { readRuleScheduleDays, replaceScheduleDays } from "../../repositories/schedule-days.js";
import { AUDIT_ACTIONS } from "../audit.js";
import { mutateSchedule } from "./schedule-mutation.js";
import {
  SCHEDULE_RULES_KEY, ScheduleKind, SchedulePeriod, normalizeSlots, scheduleDate, scheduleRuleOccurrences,
} from "../../../../shared/schedule-contract.js";

const MAX_DATES = 1000;
const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sab"];
const text = (value) => typeof value === "string" ? value.trim() : "";
const invalid = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
const weekdayOf = (date) => new Date(`${scheduleDate(date)}T00:00:00Z`).getUTCDay();

function parseSlots(value) {
  const slots = normalizeSlots(value);
  if (!Array.isArray(value) || !slots.length || slots.length !== value.length || slots.reduce((count, slot) => count + slot.vacancies, 0) > 2147483647) {
    invalid("Informe horários distintos, vagas inteiras e um fim posterior ao início da faixa.");
  }
  if (slots.some((slot, index) => slot.endTime && slots[index + 1]?.time < slot.endTime)) invalid("As faixas de horário não podem se sobrepor.");
  return slots;
}

function locationFields(value) {
  const cep = value.locationCep;
  if (cep !== undefined && (typeof cep !== "string" || (cep && !/^\d{5}-?\d{3}$/.test(cep)))) {
    invalid("Informe um CEP com oito dígitos para o local de atendimento.");
  }
  return {
    locationName: text(value.locationName),
    locationAddress: text(value.locationAddress),
    ...(cep && { locationCep: cep.replace("-", "") }),
    addressUrl: text(value.addressUrl),
  };
}

function parseCampaign(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_DATES) invalid("Informe as datas do mutirão.");
  const dates = new Set();
  return value.map((occurrence, index) => {
    const date = scheduleDate(occurrence?.date);
    const location = locationFields(occurrence || {});
    if (!date || !location.locationName) invalid("Informe a data e o local de cada ocorrência do mutirão.");
    if (dates.has(date)) invalid("Cada ocorrência do mutirão precisa ter uma data diferente.");
    dates.add(date);
    return { id: text(occurrence.id) || String(index), date, ...location, slots: parseSlots(occurrence.slots) };
  }).sort((left, right) => left.date.localeCompare(right.date));
}

function validateRule(input, id, municipalityId) {
  const description = text(input?.description);
  if (!id || !description) invalid("Informe a descrição da agenda.");
  const { kind, period } = input;
  if (!Object.values(ScheduleKind).includes(kind) || !Object.values(SchedulePeriod).includes(period)) invalid("Selecione o tipo e o período da agenda.");
  const rule = { id, description, municipalityId, active: input.active !== false, kind, period };
  if (kind === ScheduleKind.CAMPAIGN) {
    const occurrences = parseCampaign(input.occurrences);
    return { ...rule, period: SchedulePeriod.SINGLE_DAY, start: occurrences[0].date, end: occurrences.at(-1).date, occurrences };
  }

  const start = scheduleDate(input.start);
  const isRecurring = period === SchedulePeriod.RECURRING;
  const end = isRecurring ? scheduleDate(input.end) : start;
  if (!start || !end || end < start) invalid("Informe um período válido. A data final deve ser igual ou posterior à inicial.");
  const weekdays = isRecurring ? input.weekdays : [weekdayOf(start)];
  if (!Array.isArray(weekdays) || !weekdays.length || weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    invalid("Selecione os dias de atendimento.");
  }
  const repeatEvery = isRecurring ? Number(input.repeatEvery) : 1;
  if (!Number.isSafeInteger(repeatEvery) || repeatEvery < 1) invalid("Informe um intervalo inteiro de semanas.");
  return { ...rule, start, end, weekdays: [...new Set(weekdays)], repeatEvery, ...locationFields(input), slots: parseSlots(input.slots) };
}

export async function saveScheduleRule({ input, id, municipalityId, editing, audit, transaction }) {
  const rule = validateRule(input, id, municipalityId);
  const occurrences = scheduleRuleOccurrences(rule, { limit: MAX_DATES + 1 });
  if (!occurrences.length) invalid("O período informado não tem datas de atendimento.");
  if (occurrences.length > MAX_DATES) invalid("A agenda excede o limite de datas por operação.");
  const days = occurrences.map((day) => ({
    date: day.date, weekday: WEEKDAYS[weekdayOf(day.date)], slots: day.slots, vacancies: day.vacancies,
    location_name: day.locationName, location_address: day.locationAddress, address_url: day.addressUrl,
    active: day.active, schedule_rule_id: id,
  }));

  async function persist(client) {
    let savedRule = rule;
    let retriedCreation = false;
    await updateConfigValueInTransaction(client, SCHEDULE_RULES_KEY, municipalityId, (value) => {
      const rules = Array.isArray(value) ? value : [];
      const previous = rules.find((item) => item?.id === id);
      if (editing && !previous) throw Object.assign(new Error("Agenda não encontrada neste município."), { status: 404 });
      if (!editing && previous) {
        savedRule = previous;
        retriedCreation = true;
        return undefined;
      }
      savedRule = { ...rule, createdAt: previous?.createdAt || new Date().toISOString() };
      return previous ? rules.map((item) => item === previous ? savedRule : item) : [savedRule, ...rules];
    }, { ...audit, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: SCHEDULE_RULES_KEY, changes: { ruleId: id } });
    const savedDays = retriedCreation
      ? await readRuleScheduleDays(client, municipalityId, id)
      : await replaceScheduleDays(client, municipalityId, id, days);
    return { rule: savedRule, days: savedDays };
  }
  return transaction ? persist(transaction) : mutateSchedule({ municipalityId }, persist);
}
