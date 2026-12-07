import { expect, it } from "vitest";
import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { adoptionTimeline, adoptionTotal, adoptionVisitResults, adoptionWait } from "./adoption-metrics";
import { DashboardPeriod, SeriesGrouping, periodRange } from "./dashboard-period";

it("sums daily adoptions by week and weights the waiting time per adoption", () => {
  const range = periodRange(DashboardPeriod.CUSTOM, { from: "2026-11-09", to: "2026-11-22" });
  const adoptions = [
    { date: "2026-11-09", count: 2, waitingDays: 12, timedCount: 2 },
    { date: "2026-11-10", count: 3, waitingDays: 6, timedCount: 1 },
  ];
  expect(adoptionTotal(adoptions)).toBe(5);
  expect(adoptionWait(adoptions)).toBe(6);
  expect(adoptionWait([])).toBeNull();
  expect(adoptionTimeline(adoptions, range, SeriesGrouping.WEEK, new Date("2026-11-23T14:00:00Z"))).toEqual([
    { label: "09/11", adoptions: 5 }, { label: "16/11", adoptions: 0 },
  ]);
});

it("keeps confirmation and visit outcome separate and omits cancelled visits", () => {
  expect(adoptionVisitResults([
    { status: AdoptionVisitStatus.CONFIRMED, count: 1 },
    { status: AdoptionVisitStatus.NO_ADOPTION, count: 2 },
    { status: AdoptionVisitStatus.CANCELLED, count: 3 },
  ])).toEqual([
    { label: "Aguardando confirmação", value: 0 },
    { label: "Confirmada", value: 1 },
    { label: "Realizada com adoção", value: 0 },
    { label: "Realizada sem adoção", value: 2 },
  ]);
});
