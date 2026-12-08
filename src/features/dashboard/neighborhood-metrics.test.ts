import { describe, expect, it } from "vitest";
import { RequestKind, RequestStatus } from "../../../shared/request-contract.js";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { periodRange } from "./dashboard-period";
import { testRequest } from "./dashboard-test-requests";
import { NeighborhoodColumn, neighborhoodAttendanceRanking, neighborhoodReport, requestNeighborhoods, sortNeighborhoodRows } from "./neighborhood-metrics";

const range = periodRange({ from: "2026-10-18", to: "2026-11-30" })!;
const registered = [
  { id: "n1", name: "Centro", active: true },
  { id: "n2", name: "São João", active: true },
  { id: "n3", name: "Vila Nova", active: true },
  { id: "n4", name: "Bairro Inativo", active: false },
];

describe("dashboard neighborhoods", () => {
  it("places each animal in its own neighborhood, or in the tutor's when it has none", () => {
    const request = testRequest({
      neighborhood: "Centro",
      animals: [{ name: "A", neighborhood: "sao joao" }, { name: "B" }, { name: "C", neighborhood: "São  João" }],
    });
    expect(requestNeighborhoods(request).map((place) => place.name)).toEqual(["sao joao", "Centro"]);
  });

  it("lists every registered neighborhood, merges spellings and keeps the last visit from the whole history", () => {
    const requests = [
      testRequest({ neighborhood: "centro", status: "AGENDADA" }),
      testRequest({ neighborhood: "CENTRO", status: "REALIZADA", preferredSchedule: "12/11/2026" }),
      testRequest({ neighborhood: "São João", status: "REALIZADA", createdAt: "2025-03-01T09:00:00", preferredSchedule: "15/03/2025" }),
      testRequest({ neighborhood: "Bairro Novo", status: "CANCELADA", updatedAt: "2026-11-14T10:00:00" }),
      testRequest({ neighborhood: "" }),
    ];
    const report = neighborhoodReport(requests, registered, [], range);
    const byName = Object.fromEntries(report.rows.map((row) => [row.name, row]));
    expect(byName.Centro).toMatchObject({ requested: 2, open: 1, completed: 1, animalsServed: 1, completionRate: 50, registered: true });
    expect(byName["São João"]).toMatchObject({ requested: 0, completed: 0, registered: true });
    expect(byName["São João"].lastServedAt).toEqual(new Date(2025, 2, 15));
    expect(byName["Vila Nova"]).toMatchObject({ requested: 0, lastServedAt: null });
    expect(byName["Bairro Novo"]).toMatchObject({ registered: false, cancelled: 1 });
    expect(byName["Não informado"]).toMatchObject({ requested: 1, open: 1 });
    expect(byName["Bairro Inativo"]).toBeUndefined();
    expect(report).toMatchObject({ registeredCount: 3, servedCount: 2, neverServedCount: 1, coverage: 67 });
    expect([report.topDemand?.name, report.topQueue?.name]).toEqual(["Centro", "Centro"]);
  });

  it("sorts by a column with empty values last either way", () => {
    const report = neighborhoodReport([testRequest({ status: "REALIZADA", preferredSchedule: "12/11/2026" })], registered, [], range);
    const ascending = sortNeighborhoodRows(report.rows, NeighborhoodColumn.LAST_SERVED, false).map((row) => row.name);
    const descending = sortNeighborhoodRows(report.rows, NeighborhoodColumn.LAST_SERVED, true).map((row) => row.name);
    expect(ascending[0]).toBe("Centro");
    expect(descending[0]).toBe("Centro");
    expect(sortNeighborhoodRows(report.rows, NeighborhoodColumn.NAME, false).map((row) => row.name)).toEqual(["Centro", "São João", "Vila Nova"]);
  });

  it("keeps matching neighborhood names in different municipalities separate", () => {
    const cities = [{ id: "one", name: "Vila Um" }, { id: "two", name: "Vila Dois" }];
    const catalog = cities.map(({ id }) => ({ municipalityId: id, name: "Centro", active: true }));
    const visit = testRequest({ status: RequestStatus.COMPLETED, municipality_id: "one", preferredSchedule: "12/11/2026" });
    const report = neighborhoodReport([visit], catalog, [], range, cities);
    expect(report).toMatchObject({ registeredCount: 2, servedCount: 1, neverServedCount: 1, coverage: 50 });
    expect(report.rows).toMatchObject([
      { name: "Centro · Vila Um", requested: 1, animalsServed: 1, registered: true },
      { name: "Centro · Vila Dois", requested: 0, animalsServed: 0, registered: true },
    ]);
  });

  it("counts actual animal visits for coverage and keeps other completed requests in the request totals", () => {
    const death = testRequest({ type: RequestKind.DEATH, status: RequestStatus.COMPLETED, neighborhood: "São João" });
    const request = testRequest({ animals: [
      { neighborhood: "Centro", procedures: [{ status: ProcedureStatus.DONE, schedule: { date: "12/11/2026" } }] },
      { neighborhood: "Vila Nova", procedures: [{ status: ProcedureStatus.WAITING }] },
    ] });
    const report = neighborhoodReport([death, request], registered, [], range);
    expect(report.rows.find(({ name }) => name === "São João")).toMatchObject({ completed: 1, animalsServed: 0, lastServedAt: null });
    expect(report.rows.find(({ name }) => name === "Centro")).toMatchObject({ open: 1, animalsServed: 1, lastServedAt: new Date(2026, 10, 12) });
    expect(report.servedCount).toBe(1);
  });

  it("ranks by the table's animal totals, counting multiple procedures for one animal once", () => {
    const done = { status: ProcedureStatus.DONE, schedule: { date: "12/11/2026" } };
    const requests = [
      testRequest({ neighborhood: "Vila Nova", animals: [
        { neighborhood: "centro", procedures: [done, { ...done, requestTypeId: "chip" }, { status: ProcedureStatus.WAITING }] },
        { neighborhood: "Centro", procedures: [done] },
        { procedures: [done] },
      ] }),
      testRequest({ status: RequestStatus.COMPLETED, neighborhood: "São João", preferredSchedule: "12/11/2026",
        animals: [{ name: "Ficha antiga" }] }),
      testRequest({ neighborhood: "Vila Nova", animals: [{ procedures: [{ ...done, schedule: { date: "01/06/2025" } }] }] }),
    ];
    const report = neighborhoodReport(requests, registered, [], range);
    expect(neighborhoodAttendanceRanking(report.rows)).toEqual([
      { label: "Centro", value: 2 }, { label: "São João", value: 1 }, { label: "Vila Nova", value: 1 },
    ]);
    expect(neighborhoodAttendanceRanking(report.rows).every(({ label, value }) =>
      report.rows.find(({ name }) => name === label)?.animalsServed === value)).toBe(true);
  });

  it("counts repeat visits for the same registered animal once per neighborhood and keeps legacy records", () => {
    const visit = { status: RequestStatus.COMPLETED, neighborhood: "Centro", preferredSchedule: "12/11/2026" };
    const id = "11111111-1111-4111-8111-111111111111";
    const requests = [
      testRequest({ ...visit, animals: [{ id }] }),
      testRequest({ ...visit, animal_id: id }),
      testRequest({ ...visit, animals: [{}, {}] }),
      testRequest({ ...visit, neighborhood: "Vila Nova", animals: [{ id }] }),
    ];
    const { rows } = neighborhoodReport(requests, registered, [], range);
    expect(neighborhoodAttendanceRanking(rows)).toEqual([
      { label: "Centro", value: 3 }, { label: "Vila Nova", value: 1 },
    ]);
  });

  it("keeps homonymous neighborhoods apart in the attendance ranking", () => {
    const period = periodRange({ from: "2026-11-11", to: "2026-11-11" })!;
    const cityNames = [{ id: "one", name: "Vila Um" }, { id: "two", name: "Vila Dois" }];
    const requests = cityNames.map(({ id }) => testRequest({
      municipalityId: id, neighborhood: "Centro",
      animals: [{ procedures: [{ status: ProcedureStatus.DONE, schedule: { date: "11/11/2026" } }] }],
    }));
    expect(neighborhoodAttendanceRanking(neighborhoodReport(requests, [], [], period, cityNames).rows)).toEqual([
      { label: "Centro · Vila Dois", value: 1 }, { label: "Centro · Vila Um", value: 1 },
    ]);
  });
});
