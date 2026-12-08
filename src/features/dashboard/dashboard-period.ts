import { scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";

export enum DashboardTab {
  OVERVIEW = "overview",
  QUEUE = "queue",
  SCHEDULE = "schedule",
  NEIGHBORHOODS = "neighborhoods",
  TEAM = "team",
  ANIMALS = "animals",
  ADOPTION = "adoption",
}

export enum SeriesGrouping {
  DAY = "day",
  WEEK = "week",
  MONTH = "month",
  YEAR = "year",
}

// A span of time from `start` (inclusive) to `end` (exclusive).
export interface PeriodRange {
  start?: Date;
  end?: Date;
}

// The two days typed in the period fields, as the date inputs give them ("yyyy-mm-dd").
export interface TypedRange {
  from: string;
  to: string;
}

const DAY_MS = 86400000;

export function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

// Whole calendar days from one date to another; negative when the second comes first.
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY_MS);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function toInputDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromInputDate(text: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

export function municipalDay(date: Date): Date {
  return fromInputDate(scheduleLocalDate(date))!;
}

export function periodRange({ from, to }: TypedRange): PeriodRange | null {
  if ((from && scheduleDate(from) !== from) || (to && scheduleDate(to) !== to) || (from && to && from > to)) {
    return null;
  }
  const start = fromInputDate(from);
  const last = fromInputDate(to);
  return { start: start ?? undefined, end: last ? addDays(last, 1) : undefined };
}

export function observedPeriod(range: PeriodRange, now: Date): PeriodRange {
  const tomorrow = addDays(municipalDay(now), 1);
  return { start: range.start, end: range.end && range.end < tomorrow ? range.end : tomorrow };
}

// Compare a complete historical interval with the same number of preceding days.
export function previousPeriodRange({ start, end }: PeriodRange, now: Date): PeriodRange | null {
  if (!start || !end || end > addDays(municipalDay(now), 1)) return null;
  return { start: addDays(start, -daysBetween(start, end)), end: start };
}

export function isInRange(date: Date | null, { start, end }: PeriodRange): boolean {
  return date !== null && (!start || date >= start) && (!end || date < end);
}

export function seriesGrouping(first: Date, last: Date): SeriesGrouping {
  const days = daysBetween(first, last) + 1;
  if (days <= 31) return SeriesGrouping.DAY;
  if (days <= 120) return SeriesGrouping.WEEK;
  return days <= 1096 ? SeriesGrouping.MONTH : SeriesGrouping.YEAR;
}
