import type { AnyRecord } from "../../types";
import { groupBy } from "../../group-by";
import { parseAnyDate } from "../../analytics";
import { getItemMunicipalityId } from "../../domain";
import { allocateScheduleBookings, buildScheduleOccurrences, requestScheduleBookings, ScheduleKind, scheduleDate, scheduleLocalDate, scheduleSlotTime } from "../../../shared/schedule-contract.js";
import { adoptionVisitBooking } from "../../../shared/adoption-contract.js";
import type { DashboardVisitReservation } from "./dashboard-adoption-data";
import type { ChartItem, MatrixData } from "./dashboard-data";
import { addDays, fromInputDate, isInRange, toInputDate, type PeriodRange } from "./dashboard-period";
import { WEEKDAY_NAMES, WEEKDAY_SHORT_NAMES, formatNumber, formatPercent, pluralize } from "./dashboard-format";
import { percent, sum } from "./metric-math";
import { arrivedInRange, closedInRange, isCompletedRequest, isNoShowRequest, isProcedureRequestRecord } from "./request-outcome";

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

function scheduleToday(now: Date): Date {
  return fromInputDate(scheduleLocalDate(now))!;
}

export function daysInRange(usages: DayUsage[], range: PeriodRange): DayUsage[] {
  return usages.filter((usage) => isInRange(usage.date, range));
}

// The agenda days of the range that already came (today included): occupancy is measured on them only, since the days
// ahead are still being booked.
export function pastDaysInRange(usages: DayUsage[], range: PeriodRange, now: Date): DayUsage[] {
  const today = scheduleToday(now);
  return daysInRange(usages, range).filter((usage) => usage.date <= today);
}

// The agenda days of the period that already came and their places; from today on, the places still free and the next
// day that has one.
export function scheduleSummary(usages: DayUsage[], range: PeriodRange, now: Date): ScheduleSummary {
  const inRange = pastDaysInRange(usages, range, now);
  const vacancies = sum(inRange.map((day) => day.vacancies));
  const used = sum(inRange.map((day) => day.used));
  const today = scheduleToday(now);
  const ahead = usages.filter((day) => day.date >= today);
  const next = ahead.find((day) => day.vacancies > day.used);
  return {
    days: new Set(inRange.map((day) => day.dateText)).size,
    vacancies,
    used,
    occupancy: percent(used, vacancies),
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

// How many booked tutors did not come to their visit in the period.
export function noShowCount(requests: AnyRecord[], range: PeriodRange): number {
  return closedInRange(requests, range).filter(isNoShowRequest).length;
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
  for (const request of closedInRange(requests, range)) {
    if (!isProcedureRequestRecord(request)) continue;
    const noShow = isNoShowRequest(request);
    if (!noShow && !isCompletedRequest(request)) continue;
    const hour = scheduledHour(request.scheduleSlotTime);
    const total = totals.get(hour) ?? { visits: 0, noShows: 0 };
    totals.set(hour, { visits: total.visits + 1, noShows: total.noShows + Number(noShow) });
  }
  const withoutTime = totals.get(NO_TIME_LABEL);
  return {
    hours: DAY_HOURS.map((hour) => noShowsItem(hour, totals.get(hour) ?? { visits: 0, noShows: 0 })),
    withoutTime: withoutTime ? noShowsItem(NO_TIME_LABEL, withoutTime) : null,
  };
}

// The moment a request was registered, only when the stored value carries a time: a bare date would pile every older
// request at midnight.
function createdMomentOf(request: AnyRecord): Date | null {
  const raw = request.createdAt || request.created_at;
  if (raw instanceof Date) return raw;
  const text = String(raw || "");
  return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text) ? parseAnyDate(text) : null;
}

export function hourBandLabel(column: number): string {
  return `das ${column * HOUR_BAND}h às ${(column + 1) * HOUR_BAND}h`;
}

// When the requests of the period were registered: weekday by two-hour band.
export function entryMatrix(requests: AnyRecord[], range: PeriodRange): MatrixData {
  const columns = Array.from({ length: 24 / HOUR_BAND }, (_, column) => `${column * HOUR_BAND}h`);
  const counts = WEEK_ORDER.map(() => columns.map(() => 0));
  arrivedInRange(requests, range).forEach((request) => {
    const created = createdMomentOf(request);
    if (created) counts[WEEK_ORDER.indexOf(created.getDay())][Math.floor(created.getHours() / HOUR_BAND)] += 1;
  });
  return { columns, rows: WEEK_ORDER.map((weekday, row) => ({ label: WEEKDAY_NAMES[weekday], values: counts[row] })) };
}
