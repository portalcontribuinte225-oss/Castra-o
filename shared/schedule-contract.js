import { RequestStatus, requestStatusOf } from "./request-contract.js";
import { NO_SHOW_CANCEL_REASON } from "./notification-contract.js";
import { ProcedureStatus, hasStoredProcedures, holdsSchedulePlace, scheduleFromRequest } from "./request-procedure-contract.js";

const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
const SLOT_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const localDateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export const SCHEDULE_RULES_KEY = "castragestao:schedule-rules";
export const ScheduleKind = Object.freeze({ REGULAR: "regular", CAMPAIGN: "campaign" });
export const SchedulePeriod = Object.freeze({ SINGLE_DAY: "single_day", RECURRING: "recurring" });

export function scheduleLocalDate(now = new Date()) {
  const parts = localDateFormat.formatToParts(now);
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function scheduleDate(value) {
  const input = String(value || "");
  const match = input.match(/^(\d{4})-(\d{2})-(\d{2})$/) || input.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return "";
  const [year, month, day] = input.includes("-") ? match.slice(1).map(Number) : [Number(match[3]), Number(match[2]), Number(match[1])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day || year < 2000 || year > 2200) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
export function displayScheduleDate(value) {
  const iso = scheduleDate(value);
  return iso ? iso.split("-").reverse().join("/") : "";
}

export function scheduleSlotTime(value) {
  const time = String(value || "").slice(0, 5);
  return SLOT_TIME.test(time) ? time : "";
}

export function procedureScheduleSelection(schedule) {
  const date = scheduleDate(schedule?.date);
  const { occurrenceKey, slotTime: time } = schedule || {};
  return date && typeof occurrenceKey === "string" && occurrenceKey.trim() && typeof time === "string" && SLOT_TIME.test(time)
    ? { date, occurrenceKey, time } : null;
}

export function procedureGroupScheduleSelection(schedules) {
  const [first, ...rest] = schedules;
  const selection = procedureScheduleSelection(first);
  if (!selection) return null;
  return rest.every(({ date, occurrenceKey, slotTime }) =>
    scheduleDate(date) === selection.date && occurrenceKey === selection.occurrenceKey && slotTime === selection.time) ? selection : null;
}

export function normalizeSlots(slots, time = "08:00", vacancies = 0) {
  const source = Array.isArray(slots) && slots.length ? slots : [{ time, vacancies }];
  const seen = new Set();
  return source.filter((slot) => slot && typeof slot.time === "string" && SLOT_TIME.test(slot.time)
      && Number.isSafeInteger(Number(slot.vacancies)) && Number(slot.vacancies) > 0
      && (slot.endTime === undefined || slot.endTime === "" || (typeof slot.endTime === "string" && SLOT_TIME.test(slot.endTime) && slot.endTime > slot.time)))
    .filter((slot) => { if (seen.has(slot.time)) return false; seen.add(slot.time); return true; })
    .map((slot) => ({ time: slot.time, vacancies: Number(slot.vacancies), ...(slot.endTime && { endTime: slot.endTime }) }))
    .sort((a, b) => a.time.localeCompare(b.time));
}

export function scheduleSlotLabel(slot) {
  return slot?.endTime ? `${slot.time}–${slot.endTime}` : slot?.time || "";
}

export function scheduleLocationAddress({ locationAddress = "", locationCep = "" } = {}) {
  const cep = typeof locationCep === "string" && /^\d{8}$/.test(locationCep) ? `CEP ${locationCep.slice(0, 5)}-${locationCep.slice(5)}` : "";
  return [locationAddress, cep].filter(Boolean).join(" · ");
}

export function scheduleMapUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
export function resizeScheduleSlots(slots, total, time = "08:00") {
  const current = normalizeSlots(slots);
  if (!total) return [];
  if (!current.length) return normalizeSlots([], time, total);
  let remaining = total;
  return current.map((slot, index) => {
    const vacancies = index === current.length - 1 ? remaining : Math.min(slot.vacancies, remaining);
    remaining -= vacancies;
    return { ...slot, vacancies };
  }).filter((slot) => slot.vacancies > 0);
}
function municipalityOf(value) {
  return value.municipalityId || value.municipality_id || "";
}

export function scheduleKind(value) {
  if (value === ScheduleKind.REGULAR || value === ScheduleKind.CAMPAIGN) return value;
  const name = String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return name === ScheduleKind.CAMPAIGN || name === "mutirao" ? ScheduleKind.CAMPAIGN : ScheduleKind.REGULAR;
}

export function normalizeScheduleRule(input, municipalityId = municipalityOf(input)) {
  const { unavailable, type, ...rule } = input;
  const kind = scheduleKind(rule.kind);
  const period = kind === ScheduleKind.CAMPAIGN || rule.period === SchedulePeriod.SINGLE_DAY || type === "Dia específico"
    ? SchedulePeriod.SINGLE_DAY : SchedulePeriod.RECURRING;
  return { ...rule, kind, period, municipalityId, active: rule.active !== false && !unavailable };
}

function occurrence(value, key, fallback = {}) {
  const date = scheduleDate(value.date || value.start);
  if (!date) return null;
  const slots = normalizeSlots(value.slots || fallback.slots, value.startTime || value.start_time || value.time || fallback.time, value.vacancies ?? fallback.vacancies);
  const locationCep = value.locationCep || fallback.locationCep;
  return {
    id: value.id || key, occurrenceKey: key, date: displayScheduleDate(date), active: value.active !== false && fallback.active !== false,
    slots, vacancies: slots.reduce((sum, slot) => sum + slot.vacancies, 0), startTime: slots[0]?.time || "",
    municipalityId: municipalityOf(value) || municipalityOf(fallback),
    scheduleRuleId: value.schedule_rule_id || value.scheduleRuleId || fallback.scheduleRuleId || fallback.id || "",
    kind: scheduleKind(value.kind || fallback.kind), locationName: value.location_name || value.locationName || fallback.locationName || "",
    locationAddress: value.location_address || value.locationAddress || fallback.locationAddress || "", addressUrl: scheduleMapUrl(value.address_url || value.addressUrl || fallback.addressUrl),
    ...(fallback.publicName && { publicName: fallback.publicName }),
    ...(fallback.hideSoldOut === true && { hideSoldOut: true }),
    ...(locationCep && { locationCep }),
  };
}

const inRange = (date, from, to) => date && (!from || date >= from) && (!to || date <= to);
const midnight = (date) => Date.parse(`${date}T00:00:00Z`);
const ruleDayKey = (ruleId, date) => `rule:${ruleId}:${date}`;

export function scheduleRuleOccurrences(rule, { from = "", to = "", limit = Infinity } = {}) {
  const result = [];
  if (rule.kind === ScheduleKind.CAMPAIGN && Array.isArray(rule.occurrences) && rule.occurrences.length) {
    for (const [index, item] of rule.occurrences.entries()) {
      const date = scheduleDate(item?.date || item?.start);
      if (inRange(date, from, to)) result.push(occurrence(item, `rule:${rule.id}:${item.id || index}:${date}`, rule));
      if (result.length === limit) break;
    }
    return result;
  }

  const first = scheduleDate(rule.start);
  if (!first) return result;
  if (rule.period === SchedulePeriod.SINGLE_DAY) {
    if (inRange(first, from, to)) result.push(occurrence({ ...rule, date: first }, ruleDayKey(rule.id, first), rule));
    return result;
  }
  const last = scheduleDate(rule.end || first);
  const repeatEvery = Number(rule.repeatEvery ?? 1);
  if (!last || !Number.isSafeInteger(repeatEvery) || repeatEvery < 1 || !Array.isArray(rule.weekdays)) return result;
  const anchor = midnight(first);
  const firstWeekday = new Date(anchor).getUTCDay();
  const weekdays = [...new Set(rule.weekdays)].filter((day) => Number.isInteger(day) && day >= 0 && day < 7);
  const offsets = weekdays.map((day) => ((day - firstWeekday + 7) % 7) * DAY_MS).sort((a, b) => a - b);
  if (!offsets.length) return result;
  const start = midnight(from && from > first ? from : first);
  const end = midnight(to && to < last ? to : last);
  const interval = repeatEvery * WEEK_MS;
  for (let week = anchor + Math.floor((start - anchor) / interval) * interval; week <= end; week += interval) {
    for (const offset of offsets) {
      const instant = week + offset;
      if (instant < start || instant > end) continue;
      const date = new Date(instant).toISOString().slice(0, 10);
      result.push(occurrence({ ...rule, date }, ruleDayKey(rule.id, date), rule));
      if (result.length === limit) return result;
    }
  }
  return result;
}

function addToGroup(groups, key, value) {
  if (groups.has(key)) groups.get(key).push(value);
  else groups.set(key, [value]);
}

export function buildScheduleOccurrences(stored, rules, from = "", to = "") {
  const days = Array.isArray(stored) ? stored : [];
  const definitions = Array.isArray(rules) ? rules.filter((rule) => rule?.id) : [];
  const municipalities = new Set([...days, ...definitions].filter(Boolean).map(municipalityOf).filter(Boolean));
  // Older municipality-scoped callers can pass rows that omit their scope.
  const defaultMunicipality = municipalities.size === 1 ? [...municipalities][0] : "";
  const ruleKey = (value, id) => JSON.stringify([municipalityOf(value) || defaultMunicipality, id]);
  const dateKey = (key, date) => `${key}:${date}`;
  const rulesById = new Map();
  const generated = new Map();
  for (const input of definitions) {
    const rule = normalizeScheduleRule(input, municipalityOf(input) || defaultMunicipality);
    const key = ruleKey(rule, rule.id);
    rulesById.set(key, rule);
    if (!rule.active) continue;
    for (const day of scheduleRuleOccurrences(rule, { from, to })) {
      if (day.active) addToGroup(generated, dateKey(key, scheduleDate(day.date)), day);
    }
  }

  const storedByDate = new Map();
  days.forEach((value, index) => {
    const date = scheduleDate(value?.date);
    if (!inRange(date, from, to)) return;
    const id = value.schedule_rule_id || value.scheduleRuleId || "";
    const key = ruleKey(value, id);
    const rule = rulesById.get(key);
    const group = dateKey(key, date);
    const definitionsForDate = generated.get(group) || [];
    const exact = definitionsForDate.length === 1 ? definitionsForDate[0] : undefined;
    const fallback = { ...rule, ...exact, municipalityId: municipalityOf(value) || municipalityOf(rule || {}) || defaultMunicipality };
    const day = occurrence(value, `day:${value.id || `${date}:${index}`}`, fallback);
    addToGroup(storedByDate, group, { day, ruleOccurrenceKey: exact?.occurrenceKey });
  });

  const result = [];
  for (const [key, group] of storedByDate) {
    // A stored day overrides only occurrences of its own rule and municipality.
    generated.delete(key);
    for (const { day, ruleOccurrenceKey } of group) {
      if (!day.active) continue;
      // Older reservations can reference a rule before it has any stored days.
      if (group.length === 1 && ruleOccurrenceKey) day.ruleOccurrenceKey = ruleOccurrenceKey;
      result.push(day);
    }
  }
  for (const group of generated.values()) result.push(...group);
  return result.sort((a, b) => scheduleDate(a.date).localeCompare(scheduleDate(b.date)) || a.occurrenceKey.localeCompare(b.occurrenceKey));
}

export function matchesScheduleOccurrence(day, key) {
  if (!key) return false;
  if (day.occurrenceKey === key || day.ruleOccurrenceKey === key) return true;
  // A rule that used a single date before it had a list of campaign dates used this key.
  return Boolean(day.ruleOccurrenceKey && key === ruleDayKey(day.scheduleRuleId, scheduleDate(day.date)));
}

export function requestAppointment(request, occurrences = []) {
  const schedule = scheduleFromRequest(request);
  return appointmentFromSchedule(schedule, occurrences, municipalityOf(request), request?.scheduleTime || request?.schedule_time || "");
}

export function appointmentFromSchedule(schedule, occurrences = [], municipalityId = "", time = "") {
  if (!schedule) return null;
  const date = scheduleDate(schedule.date);
  const day = occurrences.find((item) => scheduleDate(item.date) === date
    && (!municipalityId || item.municipalityId === municipalityId) && matchesScheduleOccurrence(item, schedule.occurrenceKey));
  const slot = day?.slots.find(({ time }) => time === schedule.slotTime);
  return {
    date: displayScheduleDate(schedule.date), kind: schedule.kind || day?.kind || ScheduleKind.REGULAR,
    publicName: schedule.publicName || day?.publicName || "", locationName: schedule.locationName || day?.locationName || "",
    address: schedule.address || scheduleLocationAddress(day), addressUrl: scheduleMapUrl(schedule.addressUrl || day?.addressUrl),
    time: schedule.slotTime || time, endTime: schedule.endTime || slot?.endTime || "",
  };
}
// The places a request holds in the agenda. With procedures stored, each date, location and time of a procedure that holds a place
// counts each animal once. Reports can include completed visits and no-shows through a given date.
export function requestScheduleBookings(request, historyThrough = "") {
  const status = requestStatusOf(request);
  if (status === RequestStatus.REJECTED) return [];
  const isHistorical = (value) => {
    const date = scheduleDate(value);
    return Boolean(historyThrough && date && date <= historyThrough);
  };
  if (hasStoredProcedures(request)) {
    const groups = new Map();
    (request.animals || []).forEach((animal, index) => {
      for (const procedure of Array.isArray(animal?.procedures) ? animal.procedures : []) {
        const pastVisit = (procedure?.status === ProcedureStatus.DONE || procedure?.status === ProcedureStatus.NO_SHOW)
          && isHistorical(procedure.schedule?.date);
        if (!holdsSchedulePlace(procedure) && !pastVisit) continue;
        const { date, occurrenceKey = "", slotTime = "" } = procedure.schedule;
        const key = JSON.stringify([scheduleDate(date), occurrenceKey, slotTime]);
        const group = groups.get(key) || { date, occurrenceKey, slotTime, animals: new Set() };
        group.animals.add(index);
        groups.set(key, group);
      }
    });
    return [...groups.values()].map(({ animals, ...booking }) => ({ ...booking, count: animals.size, exactSlot: true }));
  }
  const schedule = scheduleFromRequest(request);
  if (!schedule) return [];
  const workflow = request.workflow_data || request.workflowData || {};
  if (status === RequestStatus.CANCELLED && !(isHistorical(schedule.date) && String(workflow.cancelReason || "").trim() === NO_SHOW_CANCEL_REASON)) return [];
  return [{ date: schedule.date, occurrenceKey: schedule.occurrenceKey, slotTime: schedule.slotTime || request.scheduleSlotTime || "",
    count: Math.max(Array.isArray(request.animals) ? request.animals.length : 0, 1) }];
}
export function allocateScheduleBookings(days, bookings) {
  const output = days.map((day) => ({ ...day, slots: day.slots.map((slot) => ({ ...slot, remaining: slot.vacancies })) }));
  for (const booking of bookings) {
    const date = scheduleDate(booking.date);
    const matches = output.filter((day) => scheduleDate(day.date) === date);
    const exact = matches.filter((day) => matchesScheduleOccurrence(day, booking.occurrenceKey));
    // A booking without an occurrence the agenda still has takes a place in every location of its date, to stay on the safe side.
    const targets = exact.length || booking.requireOccurrence ? exact : matches;
    for (const day of targets) {
      let count = booking.count;
      const slot = day.slots.find((candidate) => candidate.time === booking.slotTime);
      if (booking.requireOccurrence && !slot) continue;
      if (slot) {
        const used = Math.min(slot.remaining, count); slot.remaining -= used; count -= used;
        if (booking.exactSlot && exact.length) continue;
      }
      for (const candidate of day.slots.filter((candidate) => candidate !== slot)) {
        const used = Math.min(candidate.remaining, count); candidate.remaining -= used; count -= used;
      }
    }
  }
  return output.map((day) => ({ ...day, remaining: day.slots.reduce((sum, slot) => sum + slot.remaining, 0) }));
}
export function allocateScheduleAvailability(days, requests) {
  return allocateScheduleBookings(days, requests.flatMap((request) => requestScheduleBookings(request)));
}
