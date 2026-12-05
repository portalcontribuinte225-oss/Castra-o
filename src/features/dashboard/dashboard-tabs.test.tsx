import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import type { DashboardData } from "./dashboard-data";
import { DashboardPeriod, periodRange, previousPeriodRange, seriesGrouping } from "./dashboard-period";
import { TEST_NOW, testRequest } from "./dashboard-test-requests";
import { DashboardView } from "./dashboard-view";
import { AnimalsTab } from "./tabs/animals-tab";
import { NeighborhoodsTab } from "./tabs/neighborhoods-tab";
import { OverviewTab } from "./tabs/overview-tab";
import { QueueTab } from "./tabs/queue-tab";
import { ScheduleTab } from "./tabs/schedule-tab";
import { TeamTab } from "./tabs/team-tab";

function dashboardData(fields: Partial<DashboardData> = {}): DashboardData {
  const range = periodRange(DashboardPeriod.LAST_30_DAYS, { from: "", to: "" }, TEST_NOW);
  return {
    requests: [],
    scheduleDays: [],
    scheduleRules: [],
    adoptionAnimals: [],
    neighborhoods: [],
    municipalities: [],
    requestTypes: [],
    teams: { users: [], sectors: [] },
    currentUser: null,
    range,
    previous: previousPeriodRange(range, TEST_NOW),
    grouping: seriesGrouping(range, TEST_NOW),
    now: TEST_NOW,
    ...fields,
  };
}

const filled = dashboardData({
  requests: [
    testRequest({ responsible: "Pessoa A", neighborhood: "Centro" }),
    testRequest({ status: "AGENDADA", neighborhood: "Centro", preferredSchedule: "20/11/2026", scheduleSlotTime: "08:00" }),
    testRequest({ status: "REALIZADA", responsible: "Pessoa A", preferredSchedule: "12/11/2026", scheduleSlotTime: "08:00" }),
    testRequest({ status: "CANCELADA", preferredSchedule: "13/11/2026", scheduleSlotTime: "10:00", workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON } }),
    testRequest({ origin: "INTERNA", neighborhood: "Bairro Novo", createdAt: "2026-10-01T15:00:00" }),
  ],
  scheduleDays: [
    { id: "test-day-1", date: "12/11/2026", slots: [{ time: "08:00", vacancies: 2 }, { time: "10:00", vacancies: 2 }], locationName: "Clínica Teste" },
    { id: "test-day-2", date: "20/11/2026", slots: [{ time: "08:00", vacancies: 2 }], locationName: "Clínica Teste" },
  ],
  adoptionAnimals: [
    { status: AdoptionStatus.ADOPTED, createdAt: "2026-11-01T10:00:00", adopted_at: "2026-11-11T10:00:00" },
    { status: AdoptionStatus.AVAILABLE, interest_count: 2 },
  ],
  neighborhoods: [{ id: "n1", name: "Centro", active: true }, { id: "n2", name: "Vila Nova", active: true }],
});

const TABS = [
  { name: "overview", Tab: OverviewTab, expected: ["Entradas e realizadas", "Pede atenção hoje"] },
  { name: "queue", Tab: QueueTab, expected: ["Idade da fila", "Encerradas sem atendimento"] },
  { name: "schedule", Tab: ScheduleTab, expected: ["Ocupação de cada dia", "Quando as solicitações chegam"] },
  { name: "neighborhoods", Tab: NeighborhoodsTab, expected: ["Nunca atendido", "O que se pede em cada bairro"] },
  { name: "team", Tab: TeamTab, expected: ["Concentração da fila", "Fila por setor"] },
  { name: "animals", Tab: AnimalsTab, expected: ["Aguardando adoção", "Origem das solicitações"] },
];

describe("dashboard tabs", () => {
  it.each(TABS)("renders the $name tab with records", ({ Tab, expected }) => {
    const html = renderToStaticMarkup(<Tab data={filled} />);
    expected.forEach((text) => expect(html).toContain(text));
  });

  it.each(TABS)("renders the $name tab without records, saying so instead of drawing empty charts", ({ Tab }) => {
    const html = renderToStaticMarkup(<Tab data={dashboardData()} />);
    expect(html).not.toContain("NaN");
    expect(html).toContain("Sem dados no período.");
  });

  it("opens on the overview with only date inputs for the period", () => {
    const html = renderToStaticMarkup(<DashboardView requests={[]} />);
    expect(html).toContain("Visão geral");
    expect(html).toContain("Entradas e realizadas");
    expect(html).not.toMatch(/>(?:30 dias|90 dias|12 meses)</);
    expect(html.match(/type="date"/g)).toHaveLength(2);
    expect(html.match(/data-ui-input=""/g)).toHaveLength(2);
  });

  it("shows six cards on every tab", () => {
    TABS.forEach(({ Tab }) => expect(renderToStaticMarkup(<Tab data={filled} />).match(/data-dashboard-metric=""/g)).toHaveLength(6));
  });

  it("combines the capacity of both locations in the calendar cell", () => {
    const date = "12/11/2026";
    const scheduleDays = [
      { id: "first", date, locationName: "Unidade A", slots: [{ time: "08:00", vacancies: 4 }] },
      { id: "second", date, locationName: "Unidade B", slots: [{ time: "09:00", vacancies: 7 }] },
    ];
    const html = renderToStaticMarkup(<ScheduleTab data={dashboardData({ scheduleDays })} />);
    expect(html).toContain("0 de 11 vagas ocupadas");
    expect(html).toContain("Ocupação por unidade de atendimento");
    expect(html).toContain("0% · 0 de 4 vagas");
    expect(html).toContain("0% · 0 de 7 vagas");
  });

  it("keeps both hourly axes accessible and distinguishes missing capacity, zero occupancy, and unscheduled no-shows", () => {
    const date = "12/11/2026";
    const scheduleDays = [
      { id: "agenda-icara", date, locationName: "Unidade A", slots: [{ time: "08:00", vacancies: 4 }] },
    ];
    const requests = ["10:45", ""].map((scheduleSlotTime) => testRequest({
      status: "CANCELADA", preferredSchedule: "13/11/2026", scheduleSlotTime, workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON },
    }));
    const html = renderToStaticMarkup(<ScheduleTab data={dashboardData({ scheduleDays, requests })} />);

    expect(html.match(/>00h<\/th>/g)).toHaveLength(2);
    expect(html.match(/>23h<\/th>/g)).toHaveLength(2);
    expect(html).toContain(">00h</th><td>Sem agenda</td>");
    expect(html).toContain(">08h</th><td>0%</td><td>Ocupadas: 0 de 4 vagas</td>");
    expect(html).toContain(">10h</th><td>1</td><td>1 agendamento com resultado · Taxa de faltas: 100%</td>");
    expect(html).toContain("<strong>Sem horário</strong> · 1 falta");
    expect(html).not.toContain("Ocupação por unidade de atendimento");
  });

  it("renders same-day completion as zero days in the time chart", () => {
    const requests = [testRequest({ status: "REALIZADA", createdAt: "2026-11-12T08:00:00", preferredSchedule: "12/11/2026" })];
    const html = renderToStaticMarkup(<QueueTab data={dashboardData({ requests })} />);
    expect(html).toContain("Média de dias até realizar, por período</caption>");
    expect(html).toContain(">0 dias</td>");
  });

  it("marks the registered neighborhoods without any visit and points to where they are registered when there are none", () => {
    expect(renderToStaticMarkup(<NeighborhoodsTab data={filled} />)).toContain("Vila Nova");
    expect(renderToStaticMarkup(<NeighborhoodsTab data={dashboardData()} />)).toContain("Configurar Ambiente → Bairros");
  });
});
