import type { AnyRecord } from "../../types";
import { groupBy } from "../../group-by";
import { parseAnyDate } from "../../analytics";
import { getItemMunicipalityId } from "../../domain";
import { allocateScheduleBookings, buildScheduleOccurrences, requestScheduleBookings, ScheduleKind, scheduleDate, scheduleLocalDate, scheduleSlotTime } from "../../../shared/schedule-contract.js";
import { adoptionVisitBooking } from "../../../shared/adoption-contract.js";
import type { DashboardVisitReservation } from "./dashboard-adoption-data";
import type { ChartItem, MatrixData } from "./dashboard-data";
import { addDays, fromInputDate, isInRange, municipalDay, toInputDate, type PeriodRange } from "./dashboard-period";
import { WEEKDAY_NAMES, WEEKDAY_SHORT_NAMES, formatNumber, formatPercent, pluralize } from "./dashboard-format";
import { percent, sum } from "./metric-math";
import { appointmentOutcomes, arrivedInRange, createdDateOf, isProcedureRequestRecord } from "./request-outcome";

export interface SlotUsage {
  time: string;
  vacancies: number;
  used: number;
}

export interface DayUsage {
  date: Date;
  dateText: string;
  kind: typeof ScheduleKind[keyof typeof ScheduleKind];
  location: string;
  vacancies: number;
  used: number;
  slots: SlotUsage[];
}

export interface ScheduleSummary {
  days: number;
  vacancies: number;
  used: number;
  occupancy: number | null;
  freeAhead: number;
  nextOpenDay: { dateText: string; remaining: number } | null;
}

const NO_TIME_LABEL = "Sem horário";
const NO_LOCATION_LABEL = "Local não informado";
const DAY_HOURS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, "0")}h`);
// Monday first, as the agenda shows the week.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const HOUR_BAND = 2;

export function dayUsages(
  occurrences: ReturnType<typeof buildScheduleOccurrences>, requests: AnyRecord[],
  today = scheduleLocalDate(), reservations: DashboardVisitReservation[] = [],
): DayUsage[] {
  const requestsByMunicipality = groupBy(requests, getItemMunicipalityId);
  const reservationsByMunicipality = groupBy(reservations, (visit) => visit.municipalityId);
  const historyThrough = toInputDate(addDays(fromInputDate(today)!, -1));
  return [...groupBy(occurrences, (day) => day.municipalityId)].flatMap(([id, municipalityDays]) => {
    const bookings = [
      ...(requestsByMunicipality.get(id) || []).filter(isProcedureRequestRecord)
        .flatMap((request) => requestScheduleBookings(request, historyThrough)),
      ...(reservationsByMunicipality.get(id) || []).map((visit) => ({ ...adoptionVisitBooking(visit), count: visit.count })),
    ];
    const bookingsByDate = groupBy(bookings, (booking) => scheduleDate(booking.date));
    const allocated = [...groupBy(municipalityDays, (day) => day.date)].flatMap(([date, sameDate]) =>
      allocateScheduleBookings(sameDate, bookingsByDate.get(scheduleDate(date)) || []));
    return allocated.map((day) => ({
      date: parseAnyDate(day.date) as Date,
      dateText: day.date,
      kind: day.kind,
      location: String(day.locationName || "").trim(),
      vacancies: day.vacancies,
      used: day.vacancies - day.remaining,
      slots: day.slots.map((slot) => ({ time: slot.time, vacancies: slot.vacancies, used: slot.vacancies - slot.remaining })),
    }));
  }).sort((left, right) => left.date.getTime() - right.date.getTime());
}

export function daysInRange(usages: DayUsage[], range: PeriodRange): DayUsage[] {
  return usages.filter((usage) => isInRange(usage.date, range));
}

// The agenda days of the range that already came (today included): occupancy is measured on them only, since the days
// ahead are still being booked.
export function pastDaysInRange(usages: DayUsage[], range: PeriodRange, now: Date): DayUsage[] {
  const today = municipalDay(now);
  return daysInRange(usages, range).filter((usage) => usage.date <= today);
}

export function upcomingDays(usages: DayUsage[], now: Date): DayUsage[] {
  const today = municipalDay(now);
  return usages.filter((usage) => usage.date >= today);
}

// Capacity covers the period. Occupancy describes days up to today, and available places are bookable dates from today on.
export function scheduleSummary(usages: DayUsage[], range: PeriodRange, now: Date): ScheduleSummary {
  const inRange = daysInRange(usages, range);
  const history = pastDaysInRange(inRange, range, now);
  const used = sum(history.map((day) => day.used));
  const ahead = upcomingDays(inRange, now);
  const next = ahead.find((day) => day.vacancies > day.used);
  return {
    days: new Set(inRange.map((day) => day.dateText)).size,
    vacancies: sum(inRange.map((day) => day.vacancies)),
    used,
    occupancy: percent(used, sum(history.map((day) => day.vacancies))),
    freeAhead: sum(ahead.map((day) => day.vacancies - day.used)),
    nextOpenDay: next ? {
      dateText: next.dateText,
      remaining: sum(ahead.filter((day) => day.dateText === next.dateText).map((day) => day.vacancies - day.used)),
    } : null,
  };
}

export function scheduleCapacityByKind(usages: DayUsage[]) {
  const capacity = {
    [ScheduleKind.REGULAR]: { vacancies: 0, used: 0 },
    [ScheduleKind.CAMPAIGN]: { vacancies: 0, used: 0 },
  };
  for (const usage of usages) {
    const total = capacity[usage.kind];
    total.vacancies += usage.vacancies;
    total.used += usage.used;
  }
  return capacity;
}

interface OccupancyTotal {
  used: number;
  vacancies: number;
}

function vacanciesLabel({ used, vacancies }: OccupancyTotal): string {
  return `${formatNumber(used)} de ${formatNumber(vacancies)} vagas`;
}

function occupancyItem(label: string, total: OccupancyTotal) {
  return { label, value: percent(total.used, total.vacancies), detail: `Ocupadas: ${vacanciesLabel(total)}` };
}

function occupancyBy(usages: DayUsage[], keyOf: (slot: SlotUsage, day: DayUsage) => string): Map<string, OccupancyTotal> {
  const totals = new Map<string, OccupancyTotal>();
  usages.forEach((day) => day.slots.forEach((slot) => {
    const key = keyOf(slot, day);
    const total = totals.get(key) || { used: 0, vacancies: 0 };
    totals.set(key, { used: total.used + slot.used, vacancies: total.vacancies + slot.vacancies });
  }));
  return totals;
}

function scheduledHour(value: unknown): string {
  const time = scheduleSlotTime(String(value ?? "").trim());
  return time ? `${time.slice(0, 2)}h` : NO_TIME_LABEL;
}

export function occupancyByTime(usages: DayUsage[]) {
  const totals = occupancyBy(usages, (slot) => scheduledHour(slot.time));
  return DAY_HOURS.map((hour) => occupancyItem(hour, totals.get(hour) ?? { used: 0, vacancies: 0 }));
}

export function occupancyByWeekday(usages: DayUsage[]): ChartItem[] {
  const totals = occupancyBy(usages, (_slot, day) => String(day.date.getDay()));
  return WEEK_ORDER
    .flatMap((weekday) => {
      const total = totals.get(String(weekday));
      if (!total) return [];
      const item = occupancyItem(WEEKDAY_SHORT_NAMES[weekday], total);
      return [{ ...item, value: item.value ?? 0 }];
    });
}

// Only when the agenda uses more than one place; with a single place the chart would repeat the overall occupancy.
export function occupancyByLocation(usages: DayUsage[]) {
  const totals = occupancyBy(usages, (_slot, day) => day.location || NO_LOCATION_LABEL);
  if (totals.size < 2) return [];
  return [...totals]
    .sort(([leftName, left], [rightName, right]) =>
      right.used / (right.vacancies || 1) - left.used / (left.vacancies || 1) || leftName.localeCompare(rightName, "pt-BR"))
    .map(([location, total]) => {
      const item = occupancyItem(location, total);
      const value = item.value ?? 0;
      return { ...item, value, barLabel: `${formatPercent(value)} · ${vacanciesLabel(total)}` };
    });
}

interface VisitTotal {
  visits: number;
  noShows: number;
}

function noShowsItem(label: string, { visits, noShows }: VisitTotal) {
  const rate = percent(noShows, visits);
  const denominator = pluralize(visits, "agendamento com resultado", "agendamentos com resultado");
  return { label, value: noShows, detail: rate === null ? denominator : `${denominator} · Taxa de faltas: ${formatPercent(rate)}` };
}

export function noShowsByTime(requests: AnyRecord[], range: PeriodRange) {
  const totals = new Map<string, VisitTotal>();
  for (const { date, time, missed } of requests.flatMap(appointmentOutcomes)) {
    if (!isInRange(date, range)) continue;
    const hour = scheduledHour(time);
    const total = totals.get(hour) ?? { visits: 0, noShows: 0 };
    totals.set(hour, { visits: total.visits + 1, noShows: total.noShows + Number(missed) });
  }
  const withoutTime = totals.get(NO_TIME_LABEL);
  return {
    hours: DAY_HOURS.map((hour) => noShowsItem(hour, totals.get(hour) ?? { visits: 0, noShows: 0 })),
    withoutTime: withoutTime ? noShowsItem(NO_TIME_LABEL, withoutTime) : null,
    total: sum([...totals.values()].map(({ noShows }) => noShows)),
  };
}

const municipalHourFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" });

function createdHourOf(request: AnyRecord): number | null {
  const raw = request.createdAt || request.created_at;
  const text = String(raw || "");
  const local = text.match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?$/);
  if (local) return Number(local[1]);
  if (!(raw instanceof Date) && !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text)) return null;
  const moment = parseAnyDate(raw);
  return moment ? Number(municipalHourFormat.format(moment)) : null;
}

export function hourBandLabel(column: number): string {
  return `das ${column * HOUR_BAND}h às ${(column + 1) * HOUR_BAND}h`;
}

// When the requests of the period were registered: weekday by two-hour band.
export function entryMatrix(requests: AnyRecord[], range: PeriodRange): MatrixData {
  const columns = Array.from({ length: 24 / HOUR_BAND }, (_, column) => `${column * HOUR_BAND}h`);
  const counts = WEEK_ORDER.map(() => columns.map(() => 0));
  arrivedInRange(requests, range).forEach((request) => {
    const created = createdDateOf(request);
    const hour = createdHourOf(request);
    if (created && hour !== null && hour >= 0 && hour < 24) counts[WEEK_ORDER.indexOf(created.getDay())][Math.floor(hour / HOUR_BAND)] += 1;
  });
  return { columns, rows: WEEK_ORDER.map((weekday, row) => ({ label: WEEKDAY_NAMES[weekday], values: counts[row] })) };
}
