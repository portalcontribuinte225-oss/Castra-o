import { describe, expect, it } from "vitest";
import { RequestKind, RequestStatus } from "../../../shared/request-contract.js";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { RECEPTION_WORKFLOW_KEY, receptionSlotKey } from "../../../shared/request-reception-contract.js";
import { normalizeRequest } from "../../domain";
import { agendaRange, calendarDate, calendarKey, moveAgendaDate } from "./agenda-calendar";
import { agendaDayCapacity, agendaDays, agendaTimeRows, agendaVisitTone, buildAgendaVisits, summarizeAgenda } from "./agenda-data";
import { filterAgendaVisits, initialAgendaFilters } from "./agenda-filters";

const sunday = "2027-01-31";
const week = { from: sunday, to: "2027-02-06" };
const appointment = (date = sunday, slotTime = "21:30", occurrenceKey = "day:unit-a") =>
  ({ date, slotTime, occurrenceKey, locationName: "Unidade A" });
const procedure = (requestTypeId: string, status: string = ProcedureStatus.SCHEDULED, schedule = appointment()) => ({ requestTypeId, status, schedule });

describe("staff agenda", () => {
  it("keeps procedure visits distinct while grouping animals in the same visit and filtering by the actual procedure", () => {
    const request = normalizeRequest({
      id: "process", status: RequestStatus.SCHEDULED, schedule_date: "2027-01-30",
      workflow_data: { requestTypeIds: ["castration", "chip"], requestTypeNames: ["Castração", "Microchipagem"] },
      animals: [
        { name: "Luna", procedures: [
          procedure("castration", ProcedureStatus.DONE, appointment("2027-01-30", "09:00")),
          procedure("chip"), procedure("chip", ProcedureStatus.REMOVED, appointment("2027-02-03")),
        ] },
        { name: "Duda", procedures: [procedure("chip")] },
      ],
    });
    const visits = buildAgendaVisits([request]);
    expect(visits.map(({ date, time, status, animalNames }) => [date, time, status, animalNames])).toEqual([
      ["2027-01-30", "09:00", RequestStatus.COMPLETED, ["Luna"]],
      [sunday, "21:30", RequestStatus.SCHEDULED, ["Luna", "Duda"]],
    ]);
    const chip = filterAgendaVisits(visits, { ...initialAgendaFilters, types: ["Microchipagem"] });
    expect(chip).toHaveLength(1);
    expect(chip[0].request).toBe(request);
    expect(chip[0].location).toBe("Unidade A");
  });

  it("counts reserved animals with every location kept and never changes capacity with visit filters", () => {
    const days = [
      { id: "unit-a", municipality_id: "town-a", date: sunday, location_name: "Unidade A", slots: [{ time: "21:30", vacancies: 8 }] },
      { id: "unit-b", municipality_id: "town-b", date: sunday, location_name: "Unidade B", slots: [{ time: "06:15", vacancies: 7 }] },
      { id: "unit-c", municipality_id: "town-a", date: sunday, active: false, vacancies: 10 },
    ];
    const requests = [
      normalizeRequest({ id: "reserved", municipality_id: "town-a", status: RequestStatus.SCHEDULED, animals: [
        { name: "Luna", procedures: [procedure("chip"), procedure("castration")] }, { name: "Duda", procedures: [procedure("chip")] },
      ] }),
      normalizeRequest({ id: "cancelled", municipality_id: "town-a", status: RequestStatus.CANCELLED, schedule_date: sunday }),
      normalizeRequest({ id: "rejected", municipality_id: "town-a", status: RequestStatus.REJECTED, schedule_date: sunday }),
    ];
    const capacity = agendaDayCapacity(days, [], requests, week, sunday);
    const day = agendaDays(capacity, buildAgendaVisits(requests))(sunday);
    const filtered = agendaDays(capacity, [])(sunday);
    expect(day).toMatchObject({ total: 15, occupied: 2, available: 13 });
    expect(filtered).toMatchObject({ total: 15, occupied: 2, available: 13, visits: [] });
    expect(day.places.map(({ locationName, remaining }) => [locationName, remaining])).toEqual([["Unidade A", 6], ["Unidade B", 7]]);
    expect(agendaTimeRows([day])).toEqual(["06:15", "21:30", ""]);
  });

  it("shows Em procedimento only on the appointment with a recorded weight", () => {
    const received = appointment();
    const upcoming = appointment("2027-02-01");
    const request = normalizeRequest({
      status: RequestStatus.SCHEDULED,
      animals: [{ id: "animal", procedures: [procedure("chip", ProcedureStatus.SCHEDULED, received),
        procedure("castracao", ProcedureStatus.SCHEDULED, upcoming)] }],
      workflow_data: { [RECEPTION_WORKFLOW_KEY]: [{ animalId: "animal", slotKey: receptionSlotKey(received),
        arrivedAt: "2027-01-31T23:00:00Z", weight: "8.5" }] },
    });
    expect(buildAgendaVisits([request]).map((visit) => [visit.label, agendaVisitTone(visit)])).toEqual([
      ["Em procedimento", "in-procedure"],
      ["Agendada", "scheduled"],
    ]);
  });

  it("uses civil dates for Sunday, list periods, and advancing from the last day of a long month", () => {
    const date = calendarDate(sunday);
    expect(agendaRange(date, "week")).toEqual(week);
    const february = moveAgendaDate(date, "month", 1);
    expect(calendarKey(february)).toBe("2027-02-01");
    expect(agendaRange(february, "list")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    const visits = buildAgendaVisits([
      normalizeRequest({ id: "sunday", status: RequestStatus.SCHEDULED, appointment: sunday }),
      normalizeRequest({ id: "cancelled", status: RequestStatus.CANCELLED, schedule_date: sunday }),
      normalizeRequest({ id: "closed-without-date", status: RequestStatus.COMPLETED }),
      normalizeRequest({ id: "administrative", status: RequestStatus.COMPLETED, request_type: RequestKind.DEATH, schedule_date: sunday }),
    ]);
    expect(visits.map(({ request }) => request.id)).toEqual(["sunday", "cancelled"]);
    expect(summarizeAgenda(visits, sunday, week)).toEqual({ today: 1, week: 1, cancelled: 1, completed: 0 });
  });
});
