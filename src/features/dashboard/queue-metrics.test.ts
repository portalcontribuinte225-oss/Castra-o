import { describe, expect, it } from "vitest";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { LEGACY_REJECTION_CANCEL_REASON, RequestKind, RequestStatus } from "../../../shared/request-contract.js";
import { RequestHistoryEvent } from "../../../shared/request-history-contract.js";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { DashboardPeriod, periodRange } from "./dashboard-period";
import { TEST_NOW, testRequest } from "./dashboard-test-requests";
import { periodTotals, queueAlerts, volumeParts } from "./overview-metrics";
import { conversionFunnel, queueAges, queueSnapshot, unsuccessfulOutcomes } from "./queue-metrics";

const range = periodRange(DashboardPeriod.LAST_30_DAYS, { from: "", to: "" }, TEST_NOW);

const completed = (day: string) => testRequest({ status: "REALIZADA", createdAt: "2026-11-01T09:00:00", preferredSchedule: day });
const noShow = (day: string) => testRequest({ status: "CANCELADA", preferredSchedule: day, workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON } });
const rejected = () => testRequest({ status: RequestStatus.REJECTED, updatedAt: "2026-11-12T10:00:00" });

describe("dashboard overview numbers", () => {
  it("counts the no-shows from their cancel reason and measures attendance against them only", () => {
    const requests = [completed("05/11/2026"), completed("06/11/2026"), completed("07/11/2026"), noShow("08/11/2026"), rejected()];
    const totals = periodTotals(requests, range);
    expect(totals.completed).toBe(3);
    expect(totals.attendanceRate).toBe(75);
  });

  it("dates a completion by its visit, so a request that arrived long ago still counts in the period of its visit", () => {
    const old = testRequest({ status: "REALIZADA", createdAt: "2026-05-01T09:00:00", preferredSchedule: "10/11/2026" });
    const totals = periodTotals([old], range);
    expect(totals.entries).toBe(0);
    expect(totals.completed).toBe(1);
    expect(totals.averageDaysToComplete).toBe(193);
  });

  it("uses the actual closure date and the appointment date for their respective indicators", () => {
    const selected = periodRange(DashboardPeriod.CUSTOM, { from: "2026-11-16", to: "2026-11-16" });
    const request = testRequest({ status: RequestStatus.COMPLETED, createdAt: "2026-11-10T08:00:00",
      preferredSchedule: "15/11/2026", rawHistory: [{ event: RequestHistoryEvent.ATTENDANCE_CLOSED,
        status: RequestStatus.COMPLETED, at: "2026-11-17T01:00:00Z" }] });
    expect(periodTotals([request], selected)).toMatchObject({ completed: 1, attendanceRate: null, averageDaysToComplete: 6 });
  });

  it("derives attendance from procedure appointments even when the request is still open", () => {
    const date = "10/11/2026";
    const request = testRequest({ status: RequestStatus.SCHEDULED, animals: [{ procedures: [
      { status: ProcedureStatus.DONE, schedule: { date, slotTime: "08:00" } },
      { status: ProcedureStatus.NO_SHOW, schedule: { date, slotTime: "10:00" } },
    ] }] });
    expect(periodTotals([request], range)).toMatchObject({ completed: 0, attendanceRate: 50 });
  });

  it("has no attendance when nobody was due to come", () => {
    expect(periodTotals([testRequest()], range).attendanceRate).toBeNull();
  });

  it("keeps administrative closures in the request totals and excludes them from attendance and waiting time", () => {
    const death = testRequest({ type: RequestKind.DEATH, status: RequestStatus.COMPLETED, updatedAt: "2026-11-12T10:00:00" });
    expect(periodTotals([death], range)).toEqual({ entries: 1, completed: 1, attendanceRate: null, averageDaysToComplete: null });
    expect(conversionFunnel([death], range)).toEqual([]);
  });

  it("splits the volume into today's queue and what ended in the period", () => {
    const requests = [testRequest(), testRequest({ status: "AGENDADA" }), completed("05/11/2026"), rejected()];
    expect(volumeParts(requests, range).map((part) => part.value)).toEqual([1, 1, 1, 0, 1]);
  });

  it("raises the alerts on today's queue whatever the period", () => {
    const requests = [
      testRequest({ createdAt: "2026-01-05T08:00:00" }),
      testRequest({ responsible: "Pessoa Teste", phone: "", createdAt: "2026-11-15T10:00:00" }),
      completed("05/11/2026"),
    ];
    expect(queueAlerts(requests, TEST_NOW).map((alert) => alert.value)).toEqual([1, 1, 1]);
  });
});

describe("dashboard queue", () => {
  it("bands the open requests by how long they have been waiting", () => {
    const requests = [
      testRequest({ createdAt: "2026-11-16T08:00:00" }),
      testRequest({ createdAt: "2026-11-12T08:00:00" }),
      testRequest({ createdAt: "2026-11-05T08:00:00" }),
      testRequest({ createdAt: "2026-10-01T08:00:00" }),
      completed("05/11/2026"),
    ];
    expect(queueAges(requests, TEST_NOW).map((band) => band.value)).toEqual([1, 1, 1, 1]);
  });

  it("shows how far the requests of the period got, a no-show counting as booked", () => {
    const requests = [testRequest(), testRequest({ status: "AGENDADA" }), testRequest({ status: "REALIZADA", preferredSchedule: "12/11/2026" }), noShow("13/11/2026")];
    expect(conversionFunnel(requests, range).map((stage) => stage.value)).toEqual([100, 75, 25]);
    expect(conversionFunnel([], range)).toEqual([]);
  });

  it("does not infer an appointment from a completed request with no booking", () => {
    const unscheduled = testRequest({ status: RequestStatus.COMPLETED });
    expect(conversionFunnel([unscheduled], range).map(({ value }) => value)).toEqual([100, 0, 100]);
  });

  it("sums up today's queue by stage and wait, the cancellations of the period and the rescheduled requests", () => {
    const requests = [
      testRequest({ createdAt: "2026-11-15T08:00:00" }),
      testRequest({ status: "AGENDADA", createdAt: "2026-11-07T08:00:00", tags: ["REAGENDADA"] }),
      rejected(),
      completed("05/11/2026"),
    ];
    expect(queueSnapshot(requests, range, TEST_NOW)).toEqual({ inAnalysis: 1, waitingProcedure: 1, averageWait: 6, oldestWait: 10, cancelled: 0, rescheduled: 1 });
  });

  it("tells rejections and no-shows from other cancellations", () => {
    const legacy = testRequest({ status: RequestStatus.CANCELLED, updatedAt: "2026-11-12T10:00:00", workflow_data: { cancelReason: LEGACY_REJECTION_CANCEL_REASON } });
    const requests = [rejected(), legacy, noShow("08/11/2026"), testRequest({ status: "CANCELADA", updatedAt: "2026-11-11T10:00:00" })];
    expect(unsuccessfulOutcomes(requests, range).map((cause) => cause.value)).toEqual([2, 1, 1]);
  });
});
