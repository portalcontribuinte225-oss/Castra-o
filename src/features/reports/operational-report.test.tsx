import { renderToStaticMarkup } from "react-dom/server";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { normalizeRequest } from "../../domain";
import { ReportsView } from "./reports-view";
import { ReportExportMenu } from "./report-export-menu";
import { ReportFilterFields } from "./report-filter-fields";
import { buildReportItems } from "./report-items";
import { buildOperationalReport, feesFor } from "./operational-report";
import { clearFilter, filterItems, filterOptions, filterTags, reportError } from "./report-filters";
import { defaults, emptyReportQuery, ReportMode, type ReportQuery } from "./report-model";
import { exportData } from "./report-export";
import { reportPdf } from "./report-print";
import { reportSpreadsheet } from "./report-xlsx";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { localGridPage } from "../../components/use-grid-pagination";

const cpf = "52998224725";
const date = "20/11/2026";
const standard = { date, occurrenceKey: "day:standard" };
const special = { date, occurrenceKey: "day:special" };
const days = [
  { date, municipalityId: "a", id: "standard", kind: "Agenda normal" },
  { date, municipalityId: "a", id: "special", kind: "Mutirão" },
  { date, municipalityId: "b", id: "other", kind: "Mutirão" },
];
const done = { requestTypeId: "s", status: "REALIZADO", updatedAt: "2026-11-21T00:30:00Z", schedule: special };
const scheduled = { requestTypeId: "v", status: "AGENDADO", schedule: standard };
const base = {
  id: "p", protocol: "000012/2026", municipalityId: "a", status: "AGENDADA", createdAt: "2026-11-18T12:00:00Z",
  cpf, tutor: "João", neighborhood: "São João", assignedUserId: "one", fee: "R$ 30,00", schedule_date: date,
  workflowData: { requestTypeIds: ["s", "v"], requestTypeNames: ["Castração", "Vacinação"], scheduleOccurrenceKey: special.occurrenceKey },
  animals: [
    { id: "a1", name: "Mel", species: "Felino", neighborhood: "Centro", procedures: [done] },
    { id: "a2", name: "Bob", species: "Canino", neighborhood: "Verde", breedDescription: "Poodle", confirmedMicrochip: "000A02",
      declaredMicrochip: "OLD22", procedures: [done, scheduled] },
  ],
};
const teams = { users: [{ id: "one", name: "Ana", email: "a@test.local" }, { id: "two", name: "Ana", email: "b@test.local" }] };
const source = buildReportItems({ requests: [base], teams, scheduleDays: days });
const query = (change: Partial<ReportQuery>) => ({ ...emptyReportQuery, ...change });
const find = (change: Partial<ReportQuery>) => filterItems(source, query(change)).matches;
const report = (mode: ReportMode, items = source) => buildOperationalReport(items, emptyReportQuery, mode, defaults[mode]);

describe("operational reports", () => {
  it("accepts the API summary after workspace normalization and preserves its workflow and fees", () => {
    const apiRow = normalizeRequest({
      municipality_id: "a", id: "record", protocol: "000001/2026", status: "NOVA", request_type: "Vacinação",
      tutor_name: "", animals: [{ id: "chip", name: "Mel", requestTypeIds: ["v"], declaredMicrochip: "A001" }],
      workflow_data: { requestTypeIds: ["v"], requestTypeNames: ["Vacinação"], tutorship: AnimalTutorship.WITHOUT_TUTOR,
        reportFees: [{ id: "v", charged: true, amount: "R$ 15,25" }] },
    });
    const items = buildReportItems({ requests: [apiRow], selectedMunicipalityId: "a" });
    expect(items[0].values).toMatchObject({ type: "Vacinação", ownership: "Sem tutor", chip: "A001" });
    expect(feesFor(items).amount).toBe(15.25);
    expect(filterOptions(items, {}).options.type).toContain("Vacinação");
    for (const mode of Object.values(ReportMode)) expect(report(mode, items).rows).toHaveLength(1);
  });

  it("keeps filters usable for legacy summaries with a missing or null workflow", () => {
    const requests = [{ id: "1" }, { id: "2", workflow_data: null }].map((row) => normalizeRequest({
      ...row, request_type: "Castração", animals: [{ name: "Animal", species: "Canino" }],
    }));
    const items = buildReportItems({ requests });
    expect(filterItems(items, query({ picks: { type: ["Castração"] } })).matches).toHaveLength(2);
    expect(report(ReportMode.Request, items).rows).toHaveLength(2);
  });

  it("keeps the same totals in four projections without duplicating protocols or charges", () => {
    for (const [mode, count] of [[ReportMode.Request, 1], [ReportMode.Animal, 2], [ReportMode.Procedure, 3], [ReportMode.Tutor, 1]] as const) {
      const r = report(mode);
      expect(r.rows).toHaveLength(count);
      expect(Object.fromEntries(r.metrics)).toEqual({
        "Solicitações": 1, "Animais distintos": 2, "Procedimentos": 3, "Realizados": 2, "Pendentes": 1, "Taxas previstas": 30,
      });
    }
  });

  it("matches the exact animal, the same procedure and the valid tutor document", () => {
    expect(find({ chip: "000-a02" }).map((i) => i.values.animal)).toEqual(["Bob", "Bob"]);
    expect(find({ chip: "OLD22" })).toHaveLength(0);
    expect(find({ chip: "000A02", picks: { species: ["Felino"] } })).toHaveLength(0);
    expect(find({ chip: "000A02", picks: { animalArea: ["Centro"] } })).toHaveLength(0);
    expect(find({ picks: { type: ["Vacinação"], outcome: ["Realizado"] } })).toHaveLength(0);
    expect(find({ cpf: "529.982.247-25", picks: { type: ["Vacinação"] } })).toHaveLength(1);
    expect(find({ cpf: "11144477735" })).toHaveLength(0);
    expect(reportError(query({ cpf: "11111111111" }))?.group).toBe(1);
    expect(reportError(query({ chip: "012" }))?.group).toBe(1);
  });

  it("combines stage, procedure, neighborhoods, agenda, fees, period and disambiguated staff", () => {
    const items = buildReportItems({ requests: [base, { ...base, id: "b", assignedUserId: "two" }], teams, scheduleDays: days });
    const q = query({ tutor: "joao", start: "2026-11-18", end: "2026-11-18", picks: { type: ["Castração", "Vacinação"],
      stage: ["Agendadas"], tutorArea: ["Sao Joao"], animalArea: ["Centro"], agenda: ["Mutirão"], fee: ["Com taxa"],
      assignee: ["Ana (a@test.local)"] } });
    expect(filterItems(items, q).matches.map((i) => i.values.animal)).toEqual(["Mel"]);
    expect(clearFilter(q, "stage").picks.tutorArea).toEqual(["Sao Joao"]);
    expect(clearFilter(q, "period").start).toBe("");
    expect(reportError({ ...q, end: "2026-11-17" })?.group).toBe(0);
  });

  it("resolves individual appointments and legacy bookings only in their municipality", () => {
    expect(find({ picks: { agenda: ["Agenda normal"] } }).map((i) => i.values.type)).toEqual(["Vacinação"]);
    const common = { ...base, animals: [{ name: "Old" }], schedule_date: "", appointment: date };
    const items = buildReportItems({ requests: [common, { ...common, municipalityId: "c" },
      { ...common, municipalityId: "b", workflowData: { scheduleOccurrenceKey: "day:other" } }], scheduleDays: days });
    const matches = filterItems(items, query({ picks: { agenda: ["Mutirão"] } })).matches;
    expect(report(ReportMode.Request, matches).rows).toHaveLength(2);
    expect(items.find((i) => i.request.includes('"c"'))?.values.agenda).toBe("Não informado");
  });

  it("keeps the four dates separate and uses whole days in Brazil", () => {
    expect(find({ reference: "performed", start: "2026-11-20", end: "2026-11-20" })).toHaveLength(2);
    expect(find({ reference: "closed" })).toHaveLength(0);
    expect(find({ reference: "scheduled", end: "2026-11-19" })).toHaveLength(0);
    const [item] = buildReportItems({ requests: [{ ...base, status: "REALIZADA",
      history: [{ status: "REALIZADA", previousStatus: "AGENDADA", at: "2026-11-23T11:00:00Z" }] }] });
    expect(item.values.closed).toBe("2026-11-23");
    expect(item.values.performed).toBe("2026-11-20");
  });

  it("does not count a no-show, a rejection, a cancellation or a removal as pending", () => {
    const statuses = ["REALIZADO", "NAO_COMPARECEU", "CANCELADO", "INDEFERIDO", "REMOVIDO"];
    const items = buildReportItems({ requests: [{ ...base, animals: [{ procedures: statuses.map((status, i) => ({
      requestTypeId: String(i), status,
    })) }] }] });
    expect(report(ReportMode.Procedure, items).metrics.slice(2, 5).map(([, n]) => n)).toEqual([4, 1, 0]);
  });

  it("keeps repeated animals, protocols and tutors scoped to each municipality", () => {
    const requests = [base, { ...base, id: "p2", protocol: "2" }, { ...base, municipalityId: "b" }];
    const all = buildReportItems({ requests });
    expect(report(ReportMode.Animal, all).rows).toHaveLength(4);
    expect(report(ReportMode.Tutor, all).rows).toHaveLength(2);
    const scoped = buildReportItems({ requests, selectedMunicipalityId: "a" });
    expect(report(ReportMode.Tutor, scoped).rows[0].cells).toMatchObject({ requestCount: 2, animalCount: 2, procedureCount: 6 });
    expect(buildReportItems({ requests, selectedMunicipalityId: "c" })).toHaveLength(0);
  });

  it("separates missing tutors from deferred WhatsApp documents and never groups empty CPFs", () => {
    const animal = { name: "A", procedures: [done] };
    const requests = [1, 2, 3].map((n) => ({ ...base, id: String(n), cpf: "", origin: "WHATSAPP",
      animals: [{ ...animal, tutorship: n < 3 ? AnimalTutorship.WITHOUT_TUTOR : AnimalTutorship.WITH_TUTOR }] }));
    const rows = report(ReportMode.Tutor, buildReportItems({ requests })).rows;
    expect(rows.map((row) => row.cells.cpf)).toEqual(["Sem tutor", "Sem tutor", "CPF pendente"]);
  });

  it("uses historical amounts once, and marks unattributable charges and absent amounts", () => {
    expect(feesFor(find({ chip: "000A02" })).amount).toBe("Indisponível");
    const items = buildReportItems({ requests: [{ ...base, workflowData: { ...base.workflowData, reportFees: [
      { id: "s", charged: false }, { id: "v", charged: true, amount: "R$ 1.345,07" },
    ] } }] });
    expect(feesFor(items).amount).toBe(1345.07);
    expect(feesFor(filterItems(items, query({ picks: { type: ["Vacinação"] } })).matches).amount).toBe(1345.07);
    expect(feesFor(buildReportItems({ requests: [{ ...base, fee: "" }] })).amount).toBe("Indisponível");
    expect(feesFor(buildReportItems({ requests: [{ ...base, fee: "Cirurgia: R$ 10,30; Exame: Cobrado" }] })).unknown).toBe(1);
  });

  it("uses the last measured weight of the right animal without guessing its size", () => {
    const items = buildReportItems({ requests: [{ ...base, weightMeasurements: [
      { animalId: "a2", weighedAt: "2026-12-01", weight: "19,5" }, { animalId: "a2", weighedAt: "2026-12-14", weight: "21" },
    ] }] });
    expect(items[0].values.weightBand).toBe("Não informado");
    expect(items[1].values.size).toBe("Não informado");
    expect(filterItems(items, query({ picks: { weightBand: ["20 kg ou mais"] } })).matches.map((i) => i.values.animal))
      .toEqual(["Bob", "Bob"]);
  });

  it("keeps unscheduled and undated records out of bounded periods, without using a creation date as closure", () => {
    const withoutDate = buildReportItems({ requests: [{ ...base, status: "REALIZADA", createdAt: "", schedule_date: "", animals: [{ name: "Mel" }] }] });
    expect(filterItems(withoutDate, query({ start: "2026-01-01" })).matches).toHaveLength(0);
    expect(filterItems(withoutDate, query({ reference: "closed" })).missing).toBe(1);
    expect(filterItems(withoutDate, query({ reference: "scheduled" })).matches).toHaveLength(0);
  });

  it("keeps chips unique to the animal even with legacy fields and searches declared codes", () => {
    const items = buildReportItems({ requests: [{ ...base, animals: [
      { name: "A", procedures: [done] }, { name: "B", microchip: "00123", procedures: [done] },
      { name: "C", declaredMicrochip: "ABCD1", procedures: [done] },
    ] }] });
    expect(filterItems(items, query({ chip: "00123" })).matches.map((i) => i.values.animal)).toEqual(["B"]);
    expect(filterItems(items, query({ chip: "abcd1" })).matches[0].values.chipState).toBe("Informado a conferir");
  });

  it("exports all pages with protected labels, selected columns and literal spreadsheet values", async () => {
    const items = buildReportItems({ requests: Array.from({ length: 65 }, (_, i) => ({ ...base, id: String(i), protocol: `P-${i}`, tutor: "=1+2" })) });
    const q = query({ cpf, search: "529.982.247-25" });
    const result = buildOperationalReport(items, q, ReportMode.Request, ["protocol", "tutor", "cpf", "amount", "created"],
      { field: "protocol", descending: true });
    expect(localGridPage(result.rows, 3, 30)).toHaveLength(5);
    expect(result.rows[0].cells.protocol).toBe("P-64");
    const data = exportData(result, q, "Cidade A", new Date());
    expect(data.rows).toHaveLength(65);
    expect(JSON.stringify([data, filterTags(q)])).not.toMatch(/52998224725|529\.982\.247-25/);
    const xml = new TextDecoder().decode(reportSpreadsheet(data));
    expect(xml).toContain("P-64");
    expect(xml).toContain('r="A66"');
    expect(xml).toContain("=1+2");
    expect(xml).not.toContain("<f>");
    expect(xml).toContain("***.982.247-**");
    const pdf = await PDFDocument.load(await reportPdf(data));
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it("defaults to one row per animal across requests and exports the same grouping", () => {
    const html = renderToStaticMarkup(<ReportsView />);
    expect(html).toMatch(/<option value="animal" selected="">Por animal<\/option>/);
    expect(html).toContain("Por solicitação");
    const repeat = { ...base, id: "p2", protocol: "000013/2026", animals: [base.animals[1]] };
    const items = buildReportItems({ requests: [base, repeat, { ...base, municipalityId: "b" }], selectedMunicipalityId: "a" });
    const result = report(ReportMode.Animal, items);
    expect(result.metrics[0]).toEqual(["Animais distintos", 2]);
    expect(result.rows.map(({ cells }) => [cells.animal, cells.requestCount])).toEqual([["Mel", 1], ["Bob", 2]]);
    const data = exportData(result, emptyReportQuery, "Cidade A", new Date());
    expect(data.title).toContain("Por animal");
    expect(data.rows.map((row) => row[0])).toEqual(["Mel", "Bob"]);
  });

  it("offers exactly two export actions in a closed menu and blocks empty or busy reports", () => {
    const markup = (disabled: boolean, generating?: string) =>
      renderToStaticMarkup(<ReportExportMenu disabled={disabled} generating={generating} onExport={vi.fn()} />);
    const html = markup(false);
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/role="menu"[^>]*hidden=""/);
    expect(html.match(/role="menuitem"/g)).toHaveLength(2);
    expect(html).toContain("Baixar PDF");
    expect(html).toContain("Baixar Excel");
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain('disabled=""');
    expect(markup(true)).toContain('disabled=""');
    expect(markup(false, "PDF")).toContain('disabled=""');
  });

  it("starts with actions only, opens only period, preserves all stages and previews grouped rows", () => {
    const html = renderToStaticMarkup(<ReportsView />);
    expect(html).toContain("Filtros de relatórios");
    expect(html).not.toContain("reports-breakdown");
    expect(html).not.toContain("rp-metrics");
    expect(html).toContain("Por procedimento");
    const catalog = filterOptions(source, {});
    expect(catalog.options.stage).toHaveLength(8);
    expect(catalog.options.stage).toContain("Indeferidas");
    const drawer = renderToStaticMarkup(<ReportFilterFields initial={emptyReportQuery} items={source}
      catalog={catalog} mode={ReportMode.Animal} onApply={vi.fn()} onClose={vi.fn()} />);
    expect(drawer.match(/aria-expanded="true"/g)).toHaveLength(1);
    expect(drawer).toContain("Gerar relatório");
    expect(drawer).toContain("(2)");
    expect(drawer).not.toContain("overflow-y-auto tw:gap-0.5");
  });
});
