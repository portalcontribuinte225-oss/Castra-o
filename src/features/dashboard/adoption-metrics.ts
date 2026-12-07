import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { adoptionVisitLabels } from "../adoption/adoption-visit-data";
import type { DashboardAdoption } from "./dashboard-adoption-data";
import { fromInputDate, type PeriodRange, type SeriesGrouping } from "./dashboard-period";
import { sum } from "./metric-math";
import { sumSeries } from "./time-series";

const VISIT_RESULTS = [
  AdoptionVisitStatus.PENDING, AdoptionVisitStatus.CONFIRMED,
  AdoptionVisitStatus.COMPLETED, AdoptionVisitStatus.NO_ADOPTION,
] as const;

export function adoptionTotal(adoptions: DashboardAdoption["adoptions"]) {
  return sum(adoptions.map(({ count }) => count));
}

export function adoptionTimeline(adoptions: DashboardAdoption["adoptions"], range: PeriodRange, grouping: SeriesGrouping, now: Date) {
  const today = fromInputDate(scheduleLocalDate(now))!;
  return sumSeries({ adoptions: adoptions.map(({ date, count }) => ({ date: fromInputDate(date), value: count })) }, range, grouping, today);
}

export function adoptionWait(adoptions: DashboardAdoption["adoptions"]) {
  const timed = sum(adoptions.map(({ timedCount }) => timedCount));
  return timed ? Math.round(sum(adoptions.map(({ waitingDays }) => waitingDays)) / timed) : null;
}

export function adoptionVisitResults(visits: DashboardAdoption["visits"]) {
  const counts = new Map(visits.map(({ status, count }) => [status, count]));
  return VISIT_RESULTS.map((status) => ({
    label: status === AdoptionVisitStatus.COMPLETED ? "Realizada com adoção" : adoptionVisitLabels[status],
    value: counts.get(status) ?? 0,
  }));
}
