import { describe, expect, it } from "vitest";
import { RequestKind, RequestStatus } from "../../../shared/request-contract.js";
import { RequestHistoryEvent } from "../../../shared/request-history-contract.js";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { adoptionSummary, adoptionsInRange, animalCounts, animalProfile, animalWeightBands, countLabels, requestOrigins } from "./animal-metrics";
import { DashboardPeriod, periodRange } from "./dashboard-period";
import { TEST_NOW, testRequest } from "./dashboard-test-requests";
import { loadConcentration, personLoads, queueBySector, teamSummary } from "./team-metrics";

const range = periodRange(DashboardPeriod.LAST_30_DAYS, { from: "", to: "" }, TEST_NOW);
const teams = { users: [], sectors: [{ id: "s1", name: "Setor Teste" }] };

describe("dashboard team", () => {
  it("sets what each person received against what they closed, leaving out the requests without anyone", () => {
    const requests = [
      testRequest({ responsible: "Pessoa A" }),
      testRequest({ responsible: "Pessoa A", status: "REALIZADA", preferredSchedule: "12/11/2026" }),
      testRequest({ responsible: "Pessoa B" }),
      testRequest(),
    ];
    expect(personLoads(requests, range, teams, null)).toEqual([
      { label: "Pessoa A", assigned: 2, closed: 1 },
      { label: "Pessoa B", assigned: 1, closed: 0 },
    ]);
  });

  it("finds where today's queue waits and how much of it one person holds", () => {
    const requests = [
      testRequest({ responsible: "Pessoa A", assignedSectorId: "s1" }),
      testRequest({ responsible: "Pessoa A" }),
      testRequest({ responsible: "Pessoa B" }),
      testRequest({ status: "REALIZADA", responsible: "Pessoa B", preferredSchedule: "12/11/2026" }),
    ];
    expect(queueBySector(requests, teams)).toEqual([{ label: "Sem setor", value: 2 }, { label: "Setor Teste", value: 1 }]);
    expect(loadConcentration(requests, teams, null)).toEqual({ name: "Pessoa A", count: 2, total: 3, share: 67 });
    expect(loadConcentration([testRequest()], teams, null)).toBeNull();
  });

  it("sums up the team as registered and as it works", () => {
    const people = { users: [{ id: "u1", active: true }, { id: "u2", active: false }, { id: "u3" }], sectors: [{ id: "s1" }, { id: "s2", active: false }] };
    const requests = [
      testRequest({ responsible: "Pessoa A" }),
      testRequest({ responsible: "Pessoa A" }),
      testRequest({ responsible: "Pessoa B" }),
      testRequest({ responsible: "Pessoa B", status: "REALIZADA", preferredSchedule: "12/11/2026" }),
    ];
    expect(teamSummary(requests, range, people, null)).toEqual({ activeUsers: 2, activeSectors: 1, peopleWithQueue: 2, queuePerPerson: 1.5, closedPerPerson: 1 });
  });

  it("keeps homonyms separate for assignment, history and queue concentration", () => {
    const people = { users: [{ id: "u1", name: "Pessoa A" }, { id: "u2", name: "Pessoa A" }], sectors: [] };
    const requests = [
      testRequest({ assignedUserId: "u1" }),
      testRequest({ assignedUserId: "u2" }),
      testRequest({ assignedUserId: "u1", status: RequestStatus.COMPLETED, preferredSchedule: "12/11/2026",
        rawHistory: [{ status: RequestStatus.COMPLETED, by: "u2" }] }),
    ];
    expect(teamSummary(requests, range, people, null)).toMatchObject({ peopleWithQueue: 2, queuePerPerson: 1 });
    expect(loadConcentration(requests, people, null)).toEqual({ name: "Pessoa A", count: 1, total: 2, share: 50 });
    expect(personLoads(requests, range, people, null)).toEqual([
      { label: "Pessoa A", assigned: 2, closed: 0 },
      { label: "Pessoa A", assigned: 1, closed: 1 },
    ]);
  });

  it("assigns a closure to the operator even after the system logs notification delivery", () => {
    const people = { users: [{ id: "u1", name: "Solicitação atribuída" }, { id: "u2", name: "Pessoa que encerrou" }], sectors: [] };
    const completed = testRequest({ assignedUserId: "u1", status: RequestStatus.COMPLETED, preferredSchedule: "12/11/2026", rawHistory: [
      { status: RequestStatus.COMPLETED, previousStatus: RequestStatus.SCHEDULED, event: RequestHistoryEvent.ATTENDANCE_CLOSED, by: "u2", at: "2026-11-12T10:00:00Z" },
      { status: RequestStatus.COMPLETED, by: "sistema", at: "2026-11-12T10:01:00Z", notification: { status: "sent" } },
    ] });
    expect(personLoads([completed], range, people, null)).toEqual(expect.arrayContaining([
      { label: "Pessoa que encerrou", assigned: 0, closed: 1 },
      { label: "Solicitação atribuída", assigned: 1, closed: 0 },
    ]));
  });
});

describe("dashboard animals and adoption", () => {
  it("counts the animals asked for and served in the period, and the share of them with a microchip", () => {
    const requests = [
      testRequest({ animals: [{ name: "A", microchip: "900000000000001" }, { name: "B" }] }),
      testRequest({ status: "REALIZADA", preferredSchedule: "12/11/2026", animals: [{ name: "C" }] }),
    ];
    expect(animalCounts(requests, range)).toEqual({ requested: 3, served: 1, microchipShare: 33 });
  });

  it("counts an animal with a completed procedure even while the request is open", () => {
    const done = { status: ProcedureStatus.DONE, schedule: { date: "12/11/2026" } };
    const items = [
      testRequest({ type: RequestKind.DEATH, status: RequestStatus.COMPLETED }),
      testRequest({ animals: [{ procedures: [done, done] }, { procedures: [{ status: ProcedureStatus.WAITING }] }] }),
      testRequest({ animals: [{ procedures: [{ ...done, schedule: { date: "01/01/2026" } }] }] }),
    ];
    expect(animalCounts(items, range)).toMatchObject({ requested: 4, served: 1 });
  });

  it("counts labels written in different ways as one", () => {
    expect(countLabels(["Cão", " cão", "Gato", ""])).toEqual([
      { label: "Cão", value: 2 },
      { label: "Gato", value: 1 },
      { label: "Não informado", value: 1 },
    ]);
  });

  it("profiles the animals and the origin of the requests of the period", () => {
    const requests = [
      testRequest({ origin: "INTERNA", animals: [{ species: "Gato", sex: "Fêmea", size: "Médio" }, { species: "Cão", sex: "Macho", size: "Pequeno" }] }),
      testRequest(),
      testRequest({ origin: "WHATSAPP", animals: [] }),
      testRequest({ createdAt: "2026-01-01T10:00:00" }),
    ];
    expect(animalProfile(requests, range).species).toEqual([{ label: "Cão", value: 2 }, { label: "Gato", value: 1 }]);
    expect(requestOrigins(requests, range)).toEqual([
      { label: "Formulário público", value: 1 }, { label: "WhatsApp", value: 1 }, { label: "Cadastro interno", value: 1 },
    ]);
  });

  it("groups the last weight of each animal by its measurement day, including finalized visits", () => {
    const measurement = (animalId: string, weight: string, weighedAt: string) => ({ animalId, weight, weighedAt });
    const records = [
      testRequest({ createdAt: "2026-01-01T12:00:00", municipality_id: "first", status: RequestStatus.COMPLETED,
        weightMeasurements: [measurement("same", "4.999", "2026-11-10T13:00:00Z"), measurement("older", "20", "2026-11-10T13:00:00Z")] }),
      testRequest({ municipality_id: "first",
        weightMeasurements: [measurement("same", "10", "2026-11-11T13:00:00Z"), measurement("outside", "5", "2026-11-10T01:00:00Z")] }),
      testRequest({ municipality_id: "second", weightMeasurements: [measurement("same", "5", "2026-11-12T13:00:00Z")] }),
    ];
    const selected = periodRange(DashboardPeriod.CUSTOM, { from: "2026-11-10", to: "2026-11-12" });
    expect(animalWeightBands(records, selected).map(({ value }) => value)).toEqual([0, 1, 1, 1]);
  });

  it("dates an adoption by the day of adoption and measures the time it took", () => {
    const animals = [
      { status: AdoptionStatus.ADOPTED, createdAt: "2026-11-01T10:00:00", adopted_at: "2026-11-11T10:00:00" },
      { status: AdoptionStatus.ADOPTED, createdAt: "2026-01-01T10:00:00", adopted_at: "2026-02-01T10:00:00" },
      { status: AdoptionStatus.AVAILABLE, interest_count: 3 },
    ];
    expect(adoptionsInRange(animals, range)).toBe(1);
    expect(adoptionSummary(animals, range)).toEqual({ waiting: 1, interests: 3, averageDaysToAdopt: 10 });
  });
});
