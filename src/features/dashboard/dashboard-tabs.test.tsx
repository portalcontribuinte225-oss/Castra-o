import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { buildScheduleOccurrences, ScheduleKind, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { fitColumnLabels } from "./charts/column-labels";
import type { DashboardData } from "./dashboard-data";
import type { DashboardAdoption } from "./dashboard-adoption-data";
import { periodRange } from "./dashboard-period";
import { TEST_NOW, testRequest } from "./dashboard-test-requests";
import { DashboardView } from "./dashboard-view";
import { dayUsages } from "./schedule-metrics";
import { AdoptionTab } from "./tabs/adoption-tab";
import { AnimalsTab } from "./tabs/animals-tab";
import { NeighborhoodsTab } from "./tabs/neighborhoods-tab";
import { OverviewTab } from "./tabs/overview-tab";
import { QueueTab } from "./tabs/queue-tab";
import { ScheduleTab } from "./tabs/schedule-tab";
import { TeamTab } from "./tabs/team-tab";

const EMPTY_ADOPTION: DashboardAdoption = {
  available: 0, inProgress: 0, interests: 0, upcomingVisits: 0, adoptions: [], visits: [], reservations: [],
};

function dashboardData(fields: Partial<DashboardData> = {}): DashboardData {
  const range = periodRange({ from: "", to: "" })!;
  const adoption = fields.adoption ?? { loading: false, data: EMPTY_ADOPTION };
  return {
    requests: [],
    scheduleUsages: [],
    adoption,
    scheduleNotice: "data" in adoption ? undefined : adoption,
    neighborhoods: [],
    municipalities: [],
    requestTypes: [],
    teams: { users: [], sectors: [] },
    currentUser: null,
    range,
    now: TEST_NOW,
    ...fields,
  };
}

const sampleRequests = [
  testRequest({ responsible: "Pessoa A", neighborhood: "Centro" }),
  testRequest({ status: "AGENDADA", neighborhood: "Centro", preferredSchedule: "20/11/2026", scheduleSlotTime: "08:00" }),
  testRequest({ status: "REALIZADA", responsible: "Pessoa A", preferredSchedule: "12/11/2026", scheduleSlotTime: "08:00" }),
  testRequest({ status: "CANCELADA", preferredSchedule: "13/11/2026", scheduleSlotTime: "10:00", workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON } }),
  testRequest({ origin: "INTERNA", neighborhood: "Bairro Novo", createdAt: "2026-10-01T15:00:00" }),
];
const sampleSchedule = [
  { id: "test-day-1", date: "12/11/2026", slots: [{ time: "08:00", vacancies: 2 }, { time: "10:00", vacancies: 2 }], locationName: "Clínica Teste" },
  { id: "test-day-2", date: "20/11/2026", slots: [{ time: "08:00", vacancies: 2 }], locationName: "Clínica Teste" },
];
const filled = dashboardData({
  requests: sampleRequests,
  scheduleUsages: dayUsages(buildScheduleOccurrences(sampleSchedule, []), sampleRequests, scheduleLocalDate(TEST_NOW)),
  adoption: { loading: false, data: {
    ...EMPTY_ADOPTION,
    available: 2, upcomingVisits: 1,
    adoptions: [{ date: "2026-11-11", count: 4, waitingDays: 12, timedCount: 4 }],
    visits: [{ status: AdoptionVisitStatus.COMPLETED, count: 3 }],
  } },
  neighborhoods: [{ id: "n1", name: "Centro", active: true }, { id: "n2", name: "Vila Nova", active: true }],
});

const TABS = [
  { name: "overview", Tab: OverviewTab, expected: ["Entradas e realizadas", "Pede atenção hoje", "Fila atual por etapa", "Agenda Normal × BusCão"] },
  { name: "queue", Tab: QueueTab, expected: ["Idade da fila", "Encerradas sem atendimento", "Quando as solicitações chegam"] },
  { name: "schedule", Tab: ScheduleTab, expected: ["Agenda por dia", "Vagas livres à frente", "Próximo dia com vaga"] },
  { name: "neighborhoods", Tab: NeighborhoodsTab, expected: ["Nunca atendido", "Animais atendidos por bairro"] },
  { name: "team", Tab: TeamTab, expected: ["Concentração da fila", "Fila por setor"] },
  { name: "animals", Tab: AnimalsTab, expected: ["Animais atendidos", "Origem das solicitações"] },
  { name: "adoption", Tab: AdoptionTab, expected: ["Adoções ao longo do tempo", "Situação das visitas", "Realizada com adoção"] },
];

describe("dashboard tabs", () => {
  it.each(TABS)("renders the $name tab with records", ({ Tab, expected }) => {
    const html = renderToStaticMarkup(<Tab data={filled} />);
    expected.forEach((text) => expect(html).toContain(text));
  });

  it.each(TABS)("renders the $name tab without records, saying so instead of drawing empty charts", ({ Tab }) => {
    const html = renderToStaticMarkup(<Tab data={dashboardData()} />);
    expect(html).not.toContain("NaN");
    expect(html).toMatch(/Sem dados no período\.|Nenhum/);
  });

  it("opens on the overview with both date fields empty", () => {
    const html = renderToStaticMarkup(<DashboardView requests={[]} />);
    expect(html).toContain("Visão geral");
    expect(html).toContain("Entradas e realizadas");
    expect(html).not.toMatch(/>(?:30 dias|90 dias|12 meses)</);
    expect(html.match(/type="date"[^>]*value=""/g)).toHaveLength(2);
    expect(html).not.toContain("sem base anterior");
    expect(html.match(/data-ui-input=""/g)).toHaveLength(2);
    expect([...html.matchAll(/aria-pressed="(?:true|false)"[^>]*>([^<]+)</g)].map((match) => match[1])).toEqual([
      "Visão geral", "Fila", "Agenda e horários", "Bairros", "Equipe", "Animais", "Adoção",
    ]);
  });

  it("compares past occupancy and future bookings in the overview pie", () => {
    const usage = filled.scheduleUsages[0];
    const scheduleUsages = [
      { ...usage, kind: ScheduleKind.REGULAR, used: 3 },
      { ...filled.scheduleUsages[1], kind: ScheduleKind.CAMPAIGN, used: 1 },
    ];
    const html = renderToStaticMarkup(<OverviewTab data={dashboardData({ scheduleUsages })} />);
    expect(html).toContain('class="dash-grid dash-overview-grid"');
    expect(html.match(/tw:col-span-full/g)).toHaveLength(1);
    expect(html.indexOf("Fila atual por etapa")).toBeLessThan(html.indexOf("Agenda Normal × BusCão"));
    expect(html.indexOf("Agenda Normal × BusCão")).toBeLessThan(html.indexOf("Pede atenção hoje"));
    expect(html).toContain("<th scope=\"row\">Agenda Normal</th><td>3</td><td>75%</td>");
    expect(html).toContain("<th scope=\"row\">BusCão</th><td>1</td><td>25%</td>");
    expect(html).toContain("background:#c2410c");
    expect(html).not.toContain("<h2>Adoção</h2>");
    expect(renderToStaticMarkup(<AnimalsTab data={filled} />)).not.toContain("Tempo até a adoção");
  });

  it("shows both agenda types at zero and shows active team labels in empty periods", () => {
    const html = renderToStaticMarkup(<OverviewTab data={dashboardData()} />);
    expect(html).toContain("<th scope=\"row\">Agenda Normal</th><td>0</td>");
    expect(html).toContain("<th scope=\"row\">BusCão</th><td>0</td>");
    const team = renderToStaticMarkup(<TeamTab data={dashboardData({
      teams: { users: [{ id: "u", name: "Pessoa Teste" }], sectors: [{ id: "s", name: "Setor Teste" }] },
    })} />);
    expect(team).toContain("<th scope=\"row\">Pessoa Teste</th><td>0</td><td>0</td>");
    expect(team).toContain("<th scope=\"row\">Setor Teste</th><td>0</td>");
  });

  it("reports loading and failure instead of showing zero adoption or occupancy", () => {
    const loading = dashboardData({ adoption: { loading: true } });
    const error = dashboardData({ adoption: { loading: false, error: "Falha ao carregar", retry: () => {} } });
    expect(renderToStaticMarkup(<AdoptionTab data={loading} />)).toContain('role="status"');
    expect(renderToStaticMarkup(<ScheduleTab data={loading} />)).not.toContain("0 vagas ocupadas");
    expect(renderToStaticMarkup(<AdoptionTab data={error} />)).toContain('role="alert"');
    expect(renderToStaticMarkup(<AdoptionTab data={error} />)).toContain("Tentar novamente");
  });

  it("shows a request source failure and keeps the overview's queue visible on an agenda-only failure", () => {
    const view = renderToStaticMarkup(<DashboardView requestStatus={{ loading: false, error: "Falha nas solicitações" }}
      retryRequests={() => {}} />);
    expect(view).toContain("Falha nas solicitações");
    expect(view).toContain("Tentar novamente");
    expect(view).not.toContain("Entradas e realizadas");
    const overview = renderToStaticMarkup(<OverviewTab data={dashboardData({
      scheduleNotice: { loading: false, error: "Falha na agenda" },
    })} />);
    expect(overview).toContain("Fila atual por etapa");
    expect(overview).toContain("Falha na agenda");
    expect(overview).not.toContain("Vagas ocupadas e reservadas por tipo de agenda</caption>");
  });

  it("shows future-only vacancies and the date they can be used, without historical occupancy", () => {
    const range = periodRange({ from: "2026-11-20", to: "2026-11-20" })!;
    const html = renderToStaticMarkup(<ScheduleTab data={dashboardData({ range, scheduleUsages: filled.scheduleUsages })} />);
    expect(html).toContain("20/11/2026");
    expect(html).toContain("1 reservada, 1 livre de 2 vagas");
    expect(html).not.toContain("Vagas à frente por tipo");
    expect(html).not.toContain("12/11,");
    expect(html).not.toContain("Quando as solicitações chegam");
  });

  it("renders every month with an agenda in chronological order", () => {
    const days = ["2026-04-12", "2026-06-12", "2026-08-12", "2026-11-27", "2026-12-10"]
      .map((date) => ({ id: date, date, slots: [{ time: "08:00", vacancies: 2 }] }));
    const scheduleUsages = dayUsages(buildScheduleOccurrences(days, []), [], scheduleLocalDate(TEST_NOW));
    const html = renderToStaticMarkup(<ScheduleTab data={dashboardData({ scheduleUsages })} />);
    const months = Array.from(html.matchAll(/class="dash-calendar-month"><strong>([^<]+)<\/strong>/g), ([, month]) => month);
    expect(months).toEqual(["abr/26", "jun/26", "ago/26", "nov/26", "dez/26"]);
    expect(html).not.toContain('aria-label="Meses seguintes"');
    expect(html).toContain("27/11,");
    expect(html).toContain("10/12,");
  });

  it("combines the capacity of both locations in the calendar cell", () => {
    const date = "12/11/2026";
    const scheduleDays = [
      { id: "first", date, locationName: "Unidade A", slots: [{ time: "08:00", vacancies: 4 }] },
      { id: "second", date, locationName: "Unidade B", slots: [{ time: "09:00", vacancies: 7 }] },
    ];
    const scheduleUsages = dayUsages(buildScheduleOccurrences(scheduleDays, []), []);
    const html = renderToStaticMarkup(<ScheduleTab data={dashboardData({ scheduleUsages })} />);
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
    const scheduleUsages = dayUsages(buildScheduleOccurrences(scheduleDays, []), requests, scheduleLocalDate(TEST_NOW));
    const html = renderToStaticMarkup(<ScheduleTab data={dashboardData({ scheduleUsages, requests })} />);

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
    expect(html).toContain("Média de dias até concluir, por período</caption>");
    expect(html).toContain(">0 dias</td>");
  });

  it("marks the registered neighborhoods without any visit and points to where they are registered when there are none", () => {
    const html = renderToStaticMarkup(<NeighborhoodsTab data={filled} />);
    expect(html).toContain("Vila Nova");
    expect(html.indexOf("Animais atendidos por bairro")).toBeLessThan(html.indexOf(">Bairros</h2>"));
    expect(html).toContain("<caption>Animais atendidos no período por bairro</caption>");
    expect(renderToStaticMarkup(<NeighborhoodsTab data={dashboardData()} />)).toContain("Configurar Ambiente → Bairros");
  });

  it("fits neighborhood names to the available width and reserves space for long tilted labels", () => {
    expect(fitColumnLabels(960, ["Centro", "Boa Vista"], 2)).toMatchObject({ angle: 0, interval: 0, showValues: true });
    const names = Array.from({ length: 42 }, (_, i) => i ? `Bairro ${i}` : "Nossa Senhora de Fátima");
    const desktop = fitColumnLabels(1029, names, 1);
    expect(desktop).toMatchObject({ angle: -60, interval: 0, showValues: true });
    expect(desktop.axisHeight).toBeGreaterThan(130);
    expect(desktop.left).toBeGreaterThan(60);
    const phone = fitColumnLabels(320, names, 1);
    expect(phone.interval).toBeGreaterThan(0);
    expect(phone.showValues).toBe(false);
    expect(fitColumnLabels(1029, names, 5).showValues).toBe(false);
  });

  it("retains every neighborhood in the chart without a scroll container or a minimum width per bar", () => {
    const requests = Array.from({ length: 42 }, (_, i) => testRequest({
      status: "REALIZADA", preferredSchedule: "12/11/2026", neighborhood: `Bairro ${i + 1}`,
    }));
    const html = renderToStaticMarkup(<NeighborhoodsTab data={dashboardData({ requests })} />);
    const chart = html.split("</figure>")[0];
    expect(chart).toContain("recharts-responsive-container");
    expect(chart).not.toContain("overflow-x-auto");
    expect(chart).not.toContain("min-width:5880px");
    expect(chart.match(/<th scope="row">Bairro \d+<\/th>/g)).toHaveLength(42);
  });
});
