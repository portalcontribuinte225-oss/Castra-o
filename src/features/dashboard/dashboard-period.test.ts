import { describe, expect, it } from "vitest";
import {
  SeriesGrouping,
  daysBetween,
  isInRange,
  periodRange,
  previousPeriodRange,
  seriesGrouping,
} from "./dashboard-period";
import { averageSeries, countSeries, showSeriesMarker } from "./time-series";
import { TEST_NOW } from "./dashboard-test-requests";

const NOTHING_TYPED = { from: "", to: "" };

describe("dashboard period", () => {
  it("uses open limits independently and includes both days when dates are entered", () => {
    const from = "2026-03-01";
    const to = "2026-03-31";
    const before = new Date(2026, 1, 28, 23, 59);
    const first = new Date(2026, 2, 1);
    const last = new Date(2026, 2, 31, 23, 59);
    const after = new Date(2026, 3, 1);
    const dates = [before, first, last, after];
    const included = (range: { from: string; to: string }) => dates.filter((date) => isInRange(date, periodRange(range)!));
    expect(included(NOTHING_TYPED)).toEqual(dates);
    expect(included({ from, to: "" })).toEqual([first, last, after]);
    expect(included({ from: "", to })).toEqual([before, first, last]);
    expect(included({ from, to })).toEqual([first, last]);
    expect(included({ from, to: from })).toEqual([first]);
    expect(isInRange(null, periodRange(NOTHING_TYPED)!)).toBe(false);
    expect(periodRange({ from: to, to: from })).toBeNull();
    expect(periodRange({ from: "2026-02-30", to: "" })).toBeNull();
  });

  it("compares only two explicit historical limits, using the São Paulo day", () => {
    const now = new Date("2026-11-18T01:00:00Z");
    const current = periodRange({ from: "2026-11-10", to: "2026-11-17" })!;
    expect(previousPeriodRange(current, now)).toEqual({ start: new Date(2026, 10, 2), end: new Date(2026, 10, 10) });
    expect(previousPeriodRange(periodRange({ from: "2026-11-10", to: "" })!, now)).toBeNull();
    expect(previousPeriodRange(periodRange({ from: "", to: "2026-11-17" })!, now)).toBeNull();
    expect(previousPeriodRange(periodRange({ from: "2026-11-10", to: "2026-11-18" })!, now)).toBeNull();
  });

  it("uses broader buckets as the chart domain gets longer", () => {
    const start = new Date(2026, 0, 1);
    expect(seriesGrouping(start, new Date(2026, 0, 31))).toBe(SeriesGrouping.DAY);
    expect(seriesGrouping(start, new Date(2026, 3, 30))).toBe(SeriesGrouping.WEEK);
    expect(seriesGrouping(start, new Date(2026, 4, 1))).toBe(SeriesGrouping.MONTH);
    expect(seriesGrouping(start, new Date(2030, 0, 1))).toBe(SeriesGrouping.YEAR);
  });

  it("counts whole calendar days", () => {
    expect(daysBetween(new Date(2026, 10, 10, 23, 0), new Date(2026, 10, 11, 1, 0))).toBe(1);
    expect(daysBetween(new Date(2026, 10, 11), new Date(2026, 10, 10))).toBe(-1);
  });
});

describe("dashboard time series", () => {
  it("lists the months in calendar order, with zero where nothing happened, whatever the order of the records", () => {
    const range = periodRange({ from: "2026-07-01", to: "2026-11-30" })!;
    const dates = [new Date(2026, 6, 20), new Date(2026, 10, 3), new Date(2026, 7, 20), new Date(2026, 10, 1), null];
    expect(countSeries({ entries: dates }, range, TEST_NOW)).toEqual([
      { label: "jul/26", entries: 1 },
      { label: "ago/26", entries: 1 },
      { label: "set/26", entries: 0 },
      { label: "out/26", entries: 0 },
      { label: "nov/26", entries: 2 },
    ]);
  });

  it("stops a typed range that ended in the past at its last day", () => {
    const range = periodRange({ from: "2026-03-01", to: "2026-03-03" })!;
    expect(countSeries({ entries: [new Date(2026, 2, 2, 10)] }, range, TEST_NOW)).toEqual([
      { label: "01/03", entries: 0 },
      { label: "02/03", entries: 1 },
      { label: "03/03", entries: 0 },
    ]);
  });

  it("starts the weeks on Monday and keeps every week of the period", () => {
    const range = { start: new Date(2026, 9, 12), end: new Date(2026, 10, 18) };
    const points = countSeries({ entries: [new Date(2026, 10, 15), new Date(2026, 10, 16)] }, range, TEST_NOW);
    expect(points.map((point) => point.label)).toEqual(["12/10", "19/10", "26/10", "02/11", "09/11", "16/11"]);
    expect(points.map((point) => point.entries)).toEqual([0, 0, 0, 0, 1, 1]);
  });

  it("leaves a gap, not a zero, where an average has nothing to average", () => {
    const range = { start: new Date(2026, 10, 15), end: new Date(2026, 10, 18) };
    const points = averageSeries({ days: [{ date: new Date(2026, 10, 15), value: 4 }, { date: new Date(2026, 10, 15), value: 6 }] }, range, TEST_NOW);
    expect(points.map((point) => point.days)).toEqual([5, null, null]);
  });

  it("uses the event domain with no limits and leaves a future-only realized series empty", () => {
    const dates = [new Date(2026, 10, 12), new Date(2026, 10, 14), new Date(2026, 11, 18)];
    expect(countSeries({ entries: dates }, periodRange(NOTHING_TYPED)!, TEST_NOW)).toEqual([
      { label: "12/11", entries: 1 }, { label: "13/11", entries: 0 }, { label: "14/11", entries: 1 },
    ]);
    expect(countSeries({ entries: dates }, periodRange({ from: "2026-12-01", to: "" })!, TEST_NOW)).toEqual([]);
  });

  it("marks an isolated measurement even in a long series", () => {
    const points = Array.from({ length: 20 }, (_, i) => ({ label: String(i), days: i === 8 ? 0 : null }));
    expect(points.flatMap((_, index) => showSeriesMarker(points, "days", index) ? [index] : [])).toEqual([8]);
  });
});
