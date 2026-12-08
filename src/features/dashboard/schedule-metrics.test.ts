import { describe, expect, it } from "vitest";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { LEGACY_REJECTION_CANCEL_REASON, RequestStatus } from "../../../shared/request-contract.js";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { buildScheduleOccurrences, ScheduleKind, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { agendaDayCapacity } from "../agenda/agenda-data";
import type { AnyRecord } from "../../types";
import type { DashboardVisitReservation } from "./dashboard-adoption-data";
import { periodRange } from "./dashboard-period";
import { TEST_NOW, testRequest } from "./dashboard-test-requests";
import { dayUsages, entryMatrix, noShowsByTime, occupancyByLocation, occupancyByTime, occupancyByWeekday, scheduleCapacityByKind, scheduleSummary } from "./schedule-metrics";

const range = periodRange({ from: "2026-10-18", to: "2026-11-30" })!;

const agendaDay = (date: string, slots: { time: string; vacancies: number }[], locationName = "Clínica Teste") =>
  ({ id: `${date}:${locationName}`, date, slots, locationName, active: true });
const twoAnimals = [{ name: "A" }, { name: "B" }];

function usageFor(days: AnyRecord[], requests: AnyRecord[], rules: AnyRecord[] = [], now = TEST_NOW, reservations: DashboardVisitReservation[] = []) {
  return dayUsages(buildScheduleOccurrences(days, rules), requests, scheduleLocalDate(now), reservations);
}

describe("dashboard agenda", () => {
  it("fills the places by animal and by time, with the agenda's own rule, counting no-shows and freeing other cancellations", () => {
    const days = [agendaDay("10/11/2026", [{ time: "08:00", vacancies: 4 }, { time: "10:00", vacancies: 2 }])];
    const requests = [
      testRequest({ status: "AGENDADA", preferredSchedule: "10/11/2026", scheduleSlotTime: "08:00", animals: twoAnimals }),
      testRequest({ status: "CANCELADA", preferredSchedule: "10/11/2026", scheduleSlotTime: "10:00", workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON } }),
      testRequest({ status: "CANCELADA", preferredSchedule: "10/11/2026", scheduleSlotTime: "10:00" }),
    ];
    const [usage] = usageFor(days, requests);
    expect(usage.used).toBe(3);
    expect(usage.slots.map((slot) => slot.used)).toEqual([2, 1]);
    const byTime = occupancyByTime([usage]);
    expect(byTime[8].value).toBe(50);
    expect(byTime[10].value).toBe(50);
  });

  it("weights slots within each hour by capacity across days and distinguishes zero occupancy from no schedule", () => {
    const days = [
      agendaDay("10/11/2026", [{ time: "08:00", vacancies: 2 }, { time: "08:45", vacancies: 5 }]),
      agendaDay("11/11/2026", [{ time: "08:15", vacancies: 3 }, { time: "09:00", vacancies: 4 }]),
    ];
    const requests = [testRequest({ status: "AGENDADA", preferredSchedule: "10/11/2026", scheduleSlotTime: "08:00", animals: twoAnimals })];
    const byTime = occupancyByTime(usageFor(days, requests));

    expect(byTime).toHaveLength(24);
    expect(byTime[0]).toMatchObject({ label: "00h", value: null });
    expect(byTime[8]).toEqual({ label: "08h", value: 20, detail: "Ocupadas: 2 de 10 vagas" });
    expect(byTime[9]).toEqual({ label: "09h", value: 0, detail: "Ocupadas: 0 de 4 vagas" });
    expect(byTime[23]).toMatchObject({ label: "23h", value: null });
  });

  it("measures the occupancy on the days that already came and finds the places still free from today on", () => {
    const days = [
      agendaDay("10/11/2026", [{ time: "08:00", vacancies: 2 }]),
      agendaDay("20/11/2026", [{ time: "08:00", vacancies: 1 }]),
      agendaDay("25/11/2026", [{ time: "08:00", vacancies: 3 }]),
    ];
    const requests = [
      testRequest({ status: "AGENDADA", preferredSchedule: "10/11/2026" }),
      testRequest({ status: "AGENDADA", preferredSchedule: "20/11/2026" }),
    ];
    const summary = scheduleSummary(usageFor(days, requests), range, TEST_NOW);
    expect(summary).toMatchObject({ days: 3, vacancies: 6, used: 1, occupancy: 50, freeAhead: 3 });
    expect(summary.nextOpenDay).toEqual({ dateText: "25/11/2026", remaining: 3 });
    const futureOnly = periodRange({ from: "2026-11-20", to: "2026-11-20" })!;
    expect(scheduleSummary(usageFor(days, requests), futureOnly, TEST_NOW)).toMatchObject({
      days: 1, vacancies: 1, used: 0, occupancy: null, freeAhead: 0, nextOpenDay: null,
    });
    const pastOnly = periodRange({ from: "", to: "2026-11-17" })!;
    expect(scheduleSummary(usageFor(days, requests), pastOnly, TEST_NOW)).toMatchObject({
      days: 1, vacancies: 2, freeAhead: 0, nextOpenDay: null,
    });
  });

  it("keeps both locations and sums their places while counting each calendar day once", () => {
    const past = [
      agendaDay("10/11/2026", [{ time: "08:00", vacancies: 4 }], "Unidade A"),
      agendaDay("10/11/2026", [{ time: "09:00", vacancies: 7 }], "Unidade B"),
    ];
    const future = [
      agendaDay("25/11/2026", [{ time: "08:00", vacancies: 3 }], "Unidade A"),
      agendaDay("25/11/2026", [{ time: "09:00", vacancies: 2 }], "Unidade B"),
    ];
    const usages = usageFor([...past, ...future], []);
    expect(usages).toHaveLength(4);
    expect(scheduleSummary(usages, range, TEST_NOW)).toMatchObject({
      days: 2, vacancies: 16, nextOpenDay: { dateText: "25/11/2026", remaining: 5 },
    });
  });

  it("isolates bookings by municipality and excludes current and legacy rejections", () => {
    const day = agendaDay("10/11/2026", [{ time: "08:00", vacancies: 4 }]);
    const days = [{ ...day, municipalityId: "first" }, { ...day, municipalityId: "second" }];
    const booking = { municipalityId: "first", preferredSchedule: day.date, scheduleSlotTime: "08:00" };
    const requests = [
      testRequest({ ...booking, status: RequestStatus.SCHEDULED }),
      testRequest({ ...booking, status: RequestStatus.REJECTED }),
      testRequest({ ...booking, status: RequestStatus.CANCELLED, workflow_data: { cancelReason: LEGACY_REJECTION_CANCEL_REASON } }),
    ];
    expect(usageFor(days, requests).map(({ used }) => used)).toEqual([1, 0]);
  });

  it("reads configured occurrences and counts procedures on their own dates", () => {
    const rule = { id: "weekly", start: "10/11/2026", end: "11/11/2026", weekdays: [2, 3], slots: [{ time: "08:00", vacancies: 2 }] };
    const request = testRequest({ status: RequestStatus.SCHEDULED, preferredSchedule: "10/11/2026", animals: [{
      procedures: [
        { status: ProcedureStatus.DONE, schedule: { date: "10/11/2026", occurrenceKey: "rule:weekly:2026-11-10", slotTime: "08:00" } },
        { status: ProcedureStatus.SCHEDULED, schedule: { date: "11/11/2026", occurrenceKey: "rule:weekly:2026-11-11", slotTime: "08:00" } },
      ],
    }] });
    expect(usageFor([], [request], [rule]).map(({ dateText, used }) => [dateText, used])).toEqual([
      ["10/11/2026", 1],
      ["11/11/2026", 1],
    ]);
  });

  it("groups the occupancy by weekday, Monday first, and by place only when there is more than one", () => {
    const monday = agendaDay("16/11/2026", [{ time: "08:00", vacancies: 2 }], "Clínica A");
    const saturday = agendaDay("14/11/2026", [{ time: "08:00", vacancies: 2 }], "Clínica B");
    const usages = usageFor([monday, saturday], [testRequest({ status: "AGENDADA", preferredSchedule: "16/11/2026" })]);
    expect(occupancyByWeekday(usages).map((item) => [item.label, item.value])).toEqual([["Seg", 50], ["Sáb", 0]]);
    expect(occupancyByLocation(usages)).toHaveLength(2);
    expect(occupancyByLocation(usageFor([monday], []))).toEqual([]);
  });

  it("ranks units by their occupancy rate, breaking ties by name, and displays capacity", () => {
    const usages = usageFor([
      agendaDay("10/11/2026", [{ time: "08:00", vacancies: 10 }], "Unidade Z"),
      agendaDay("11/11/2026", [{ time: "08:00", vacancies: 4 }], "Unidade B"),
      agendaDay("12/11/2026", [{ time: "08:00", vacancies: 2 }], "Unidade A"),
    ], [
      testRequest({ status: "AGENDADA", preferredSchedule: "10/11/2026", animals: twoAnimals }),
      testRequest({ status: "AGENDADA", preferredSchedule: "11/11/2026", animals: twoAnimals }),
      testRequest({ status: "AGENDADA", preferredSchedule: "12/11/2026" }),
    ], [], TEST_NOW);
    expect(occupancyByLocation(usages).map(({ label, barLabel }) => [label, barLabel])).toEqual([
      ["Unidade A", "50% · 1 de 2 vagas"],
      ["Unidade B", "50% · 2 de 4 vagas"],
      ["Unidade Z", "20% · 2 de 10 vagas"],
    ]);
  });

  it("shows Normal and BusCão separately and matches the Agenda after an adoption visit is moved", () => {
    const municipalityId = "town";
    const date = "2026-11-12";
    const future = "2026-11-25";
    const days = [
      { ...agendaDay(date, [{ time: "08:00", vacancies: 3 }, { time: "09:00", vacancies: 2 }]), id: "normal", municipalityId },
      { ...agendaDay(date, [{ time: "08:00", vacancies: 4 }]), id: "campaign", kind: ScheduleKind.CAMPAIGN, municipalityId },
      { ...agendaDay(future, [{ time: "08:00", vacancies: 1 }]), id: "future", municipalityId },
    ];
    const requests = [testRequest({ municipalityId, status: RequestStatus.SCHEDULED, preferredSchedule: date,
      workflow_data: { scheduleOccurrenceKey: "day:campaign", scheduleSlotTime: "08:00" } })];
    const baseVisit = {
      municipalityId, adoptionId: "adoption", interestId: "interest", visitAt: "", locationName: "", locationAddress: "",
      invitationStatus: null, invitationError: null,
    };
    const visits = [
      { ...baseVisit, id: "cancelled", date, occurrenceKey: "day:normal", time: "08:00", status: AdoptionVisitStatus.CANCELLED },
      { ...baseVisit, id: "replacement", date, occurrenceKey: "day:normal", time: "09:00", status: AdoptionVisitStatus.COMPLETED },
      { ...baseVisit, id: "future", date: future, occurrenceKey: "day:future", time: "08:00", status: AdoptionVisitStatus.PENDING },
    ];
    const reservations = visits.slice(1).map(({ municipalityId, date, occurrenceKey, time }) => ({ municipalityId, date, occurrenceKey, time, count: 1 }));
    const usages = usageFor(days, requests, [], TEST_NOW, reservations);
    expect(scheduleCapacityByKind(usages.filter((usage) => usage.dateText === "12/11/2026"))).toEqual({
      [ScheduleKind.REGULAR]: { vacancies: 5, used: 1 },
      [ScheduleKind.CAMPAIGN]: { vacancies: 4, used: 1 },
    });
    const calendar = agendaDayCapacity(days, [], requests, { from: date, to: future }, scheduleLocalDate(TEST_NOW), visits);
    const normal = calendar.get(date)?.find(({ kind }) => kind === ScheduleKind.REGULAR);
    expect(normal?.slots.map(({ remaining }) => remaining)).toEqual([3, 1]);
    expect(usages.find(({ kind, dateText }) => kind === ScheduleKind.REGULAR && dateText === "12/11/2026")?.slots.map(({ used }) => used)).toEqual([0, 1]);
    expect(scheduleSummary(usages, range, TEST_NOW).freeAhead).toBe(0);
  });

  it("counts no-shows by scheduled hour and request, with completed visits in the denominator", () => {
    const noShow = { status: "CANCELADA", preferredSchedule: "10/11/2026", workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON } };
    const requests = [
      testRequest({ status: "REALIZADA", preferredSchedule: "10/11/2026", scheduleSlotTime: "08:00" }),
      testRequest({ ...noShow, scheduleSlotTime: "08:45", animals: twoAnimals, updatedAt: "2026-11-16T15:00:00" }),
      testRequest({ ...noShow, scheduleSlotTime: "00:00" }),
      testRequest({ ...noShow, scheduleSlotTime: "25:00" }),
      testRequest({ ...noShow, scheduleSlotTime: "08:15", preferredSchedule: "10/10/2026" }),
      testRequest({ status: "CANCELADA", preferredSchedule: "10/11/2026", scheduleSlotTime: "08:15" }),
      testRequest({ status: "REALIZADA", preferredSchedule: "11/11/2026" }),
    ];
    const { hours, withoutTime, total } = noShowsByTime(requests, range);

    expect(hours).toHaveLength(24);
    expect(hours[0]).toMatchObject({ label: "00h", value: 1 });
    expect(hours[8]).toEqual({ label: "08h", value: 1, detail: "2 agendamentos com resultado · Taxa de faltas: 50%" });
    expect(hours[23]).toEqual({ label: "23h", value: 0, detail: "0 agendamentos com resultado" });
    expect(withoutTime).toEqual({ label: "Sem horário", value: 1, detail: "2 agendamentos com resultado · Taxa de faltas: 50%" });
    expect(total).toBe(3);
  });

  it("counts one absence per appointment in a request with multiple procedure results", () => {
    const done = { status: ProcedureStatus.DONE, schedule: { date: "10/11/2026", occurrenceKey: "day:first", slotTime: "08:00" } };
    const missed = { status: ProcedureStatus.NO_SHOW, schedule: { date: "11/11/2026", occurrenceKey: "day:second", slotTime: "09:30" } };
    const request = testRequest({ status: RequestStatus.SCHEDULED, animals: [{
      procedures: [done, missed, missed, { ...done, status: ProcedureStatus.NO_SHOW }],
    }] });
    const result = noShowsByTime([request], range);
    expect(result.total).toBe(1);
    expect(result.hours[8]).toMatchObject({ value: 0 });
    expect(result.hours[9]).toMatchObject({ value: 1 });
  });

  it("places each request of the period on its weekday and two-hour band, skipping dates without a time", () => {
    const requests = [
      testRequest({ createdAt: "2026-11-16T09:30:00" }),
      testRequest({ createdAt: "2026-11-16T08:05:00" }),
      testRequest({ createdAt: "2026-11-15" }),
    ];
    const matrix = entryMatrix(requests, range);
    expect(matrix.columns).toHaveLength(12);
    expect(matrix.rows[0].label).toBe("Segunda");
    expect(matrix.rows[0].values[4]).toBe(2);
    expect(matrix.rows.flatMap((row) => row.values).reduce((total, value) => total + value, 0)).toBe(2);
  });

  it("places UTC registrations near midnight on the previous São Paulo weekday", () => {
    const requests = [testRequest({ createdAt: "2026-11-17T01:45:00Z" })];
    const matrix = entryMatrix(requests, range);
    expect(matrix.rows[0].values[11]).toBe(1);
    expect(matrix.rows[1].values[0]).toBe(0);
  });
});
