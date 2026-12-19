import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ConcentrationUnit, DosePerKgUnit, DoseUnit, DosageMethod } from "../../../shared/medication-settings-contract.js";
import { AttendanceDoseSource, evaluateMedicationDose, suggestAttendanceDose } from "../../../shared/quick-attendance-contract.js";
import { RECEPTION_WORKFLOW_KEY, receptionVisits } from "../../../shared/request-reception-contract.js";
import { resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import type { AnyRecord } from "../../types";
import { changeQuickProcedures, changeQuickWeight, editMedicationDose, initialQuickDraft, medicationValue, quickMedications, quickRows, quickVisit, selectedQuickProcedures } from "./quick-attendance-model";
import type { QuickOptions } from "./quick-attendance-model";
import { QuickAttendanceRow } from "./quick-attendance-row";
import { QuickMedicationEditor } from "./quick-attendance-medication-editor";
import { createAttendancePrescriptionPdf, savedAttendancePrescriptions } from "./quick-attendance-prescription";
import { dataUrlBytes, pdfPagesText } from "../municipal-documents/municipal-pdf-test-text";

const types = [{ id: "clinic", name: "Castração" }, { id: "chip", name: "Microchipagem" }];
const rule = { id: "rule", speciesIds: ["dog"], sexes: [],
  method: DosageMethod.PROPORTIONAL, minimumWeightKg: "1", maximumWeightKg: "30",
  dosePerKg: "1", doseUnit: DosePerKgUnit.MASS, volumeMl: "" };
const medication = {
  id: "medication", name: "Amostra de teste", version: 2, procedureIds: ["clinic"],
  concentration: "10", concentrationUnit: ConcentrationUnit.MASS, rules: [rule],
};
const options: QuickOptions = { species: [{ id: "dog", name: "Canino" }],
  sexes: ["Macho", "Fêmea"], medications: [medication] };
const request = { id: "process", request_type: "Castração, Microchipagem", origin: "INTERNA", status: "AGENDADA",
  schedule_date: "2026-12-05", updated_at: "version", protocol: "12", animals: [
    { id: "animal-a", name: "Lua", species: "Canino", sex: "Fêmea", requestTypeIds: ["clinic"] },
    { id: "animal-b", name: "Pingo", species: "Canino", requestTypeIds: ["chip"] },
  ] };
const noop = () => {};
function received(item: AnyRecord, weights: (string | undefined)[]) {
  return { ...item, workflow_data: { [RECEPTION_WORKFLOW_KEY]: receptionVisits(item, resolveRequestProcedures(item, types))
    .map(({ animalId, slotKey }, index) => ({ animalId, slotKey, arrivedAt: "2026-12-05T11:00:00Z", weight: weights[index] })) } };
}
const readyRequest = received(request, ["8.5", "8"]);
const [row, chip] = quickRows([readyRequest], types, "05/12/2026");

function renderMedicationEditor(current: typeof row, draft = initialQuickDraft(current), catalog = options) {
  return renderToStaticMarkup(<QuickMedicationEditor name={current.animal.name} row={current} draft={draft} options={catalog}
    disabled={false} onChange={noop} />);
}

it("offers direct issuance and keeps saved medications with their own animals in the batch PDF", async () => {
  const markup = renderToStaticMarkup(<QuickAttendanceRow row={row} draft={initialQuickDraft(row)} options={options}
    selected={false} busy={false} onChange={noop} onOpen={noop} onSelect={noop} onIssuePrescription={noop} />);
  expect(markup).toContain('aria-label="Emitir receita de Lua"');
  expect(markup).not.toContain("Saúde e receita");

  const visits = [
    { requestId: request.id, animalId: "animal-a", weight: "8.5", requestTypeIds: ["clinic"],
      medications: [{ name: "Medicamento gravado", quantity: "0.85", unit: "mL" }] },
    { requestId: request.id, animalId: "animal-b", weight: "8", requestTypeIds: ["chip"], medications: [] },
  ];
  const records = savedAttendancePrescriptions([request], types, visits);
  const { dataUrl } = await createAttendancePrescriptionPdf(records, null, true);
  const pages = (await pdfPagesText(dataUrlBytes(dataUrl))).map((page) => page.join("\n"));
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain("ANIMAL\nLua");
  expect(pages[0]).toContain("8,5 kg");
  expect(pages[0]).toContain("Medicamento gravado · 0,85 mL");
  expect(pages[1]).toContain("ANIMAL\nPingo");
  expect(pages[1]).toContain("Nenhum medicamento informado.");
  expect(pages[1]).not.toContain("Medicamento gravado");
});

it("turns a linked medication into a reviewed draft with just the measured weight", () => {
  expect(quickRows([readyRequest], types, "06/12/2026")).toHaveLength(0);
  expect(quickRows([request], types)).toHaveLength(0);
  expect(quickRows([received(request, ["8.5", undefined])], types).map(({ animal }) => animal.name)).toEqual(["Lua"]);
  expect(row.key).not.toBe(chip.key);
  const initial = initialQuickDraft(row);
  expect(quickMedications(chip, initialQuickDraft(chip), options)).toHaveLength(0);
  const draft = initial;
  const html = renderMedicationEditor(row, draft);
  expect(html).toMatch(/<input[^>]*aria-label="Dose de Amostra de teste para Lua em mL"[^>]*value="0,85"/);
  expect(html).not.toContain('aria-label="Unidade de Amostra de teste para Lua"');
  expect(quickVisit(row, draft, options)?.medications).toEqual([{
    medicationId: medication.id, version: medication.version, quantity: "0.85", unit: DoseUnit.VOLUME, source: AttendanceDoseSource.SUGGESTED,
  }]);
  const [item] = quickMedications(row, draft, options);
  const change = editMedicationDose(item, medicationValue(row, draft, item, options), { quantity: "0,75" });
  const edited = { ...draft, medications: [{ ...item, ...change }] };
  expect(quickVisit(row, edited, options)?.medications).toEqual([{
    medicationId: medication.id, version: medication.version, quantity: "0.75", unit: DoseUnit.VOLUME, source: AttendanceDoseSource.MANUAL,
  }]);
  expect(renderMedicationEditor(row, edited)).toMatch(/<input[^>]*aria-label="Dose de Amostra de teste para Lua em mL"[^>]*value="0,75"/);
  expect(quickVisit(row, { ...edited, medications: [{ ...edited.medications[0], quantity: "" }] }, options)).toBeNull();
  expect(quickVisit(row, { ...draft, dismissed: [medication.id] }, options)?.medications).toEqual([]);
  expect(quickVisit(row, { ...draft, requestVersion: "old" }, options)).toBeNull();
});

it("does not preselect procedures scheduled for a different day", () => {
  const [animal] = request.animals;
  const item = { ...request, animals: [{ ...animal, requestTypeIds: ["clinic", "chip"], procedures: [
    { requestTypeId: "chip", status: "AGENDADO", schedule: { date: "2026-12-06", slotTime: "09:00" } },
    { requestTypeId: "clinic", status: "AGENDADO", schedule: { date: "2026-12-05", slotTime: "10:00" } },
  ] }] };
  const [group] = quickRows([received(item, ["8", "8"])], types);
  expect(initialQuickDraft(group).requestTypeIds).toEqual(["clinic"]);
});

it("a reception record releases only the matching time even when the animal has two procedures on the same day", () => {
  const [animal] = request.animals;
  const item = { ...request, animals: [{ ...animal, requestTypeIds: ["clinic", "chip"], procedures: [
    { requestTypeId: "clinic", status: "AGENDADO", schedule: { date: "2026-12-05", slotTime: "08:00" } },
    { requestTypeId: "chip", status: "AGENDADO", schedule: { date: "2026-12-05", slotTime: "10:00" } },
  ] }] };
  const rows = quickRows([received(item, ["8.5", undefined])], types, "05/12/2026");
  expect(rows).toHaveLength(1);
  expect(initialQuickDraft(rows[0]).requestTypeIds).toEqual(["clinic"]);
  expect(rows[0].procedureOptions.map(({ requestTypeId }) => requestTypeId)).toEqual(["clinic"]);
  expect(rows[0].appointment).toContain("08:00");
});

it("keeps selections and medication suggestions within the visible day", () => {
  const [animal] = request.animals;
  const multiDayRequest = { ...request, animals: [{ ...animal, requestTypeIds: ["clinic", "chip"], procedures: [
    { requestTypeId: "clinic", status: "AGENDADO", schedule: { date: "2026-12-04" } },
    { requestTypeId: "chip", status: "AGENDADO", schedule: { date: "2026-12-05" } },
  ] }] };
  const weighed = received(multiDayRequest, ["8", "8"]);
  const [allDays] = quickRows([weighed], types);
  const [todayOnly] = quickRows([weighed], types, "05/12/2026");
  const draft = { ...initialQuickDraft(allDays), weight: "8", microchip: "ABCD1234" };
  expect(selectedQuickProcedures(todayOnly, draft)).toEqual([]);
  expect(quickVisit(todayOnly, draft, options)).toBeNull();
  const updated = { ...draft, requestTypeIds: ["clinic", "chip"] };
  expect(selectedQuickProcedures(todayOnly, updated).map(({ requestTypeId }) => requestTypeId)).toEqual(["chip"]);
  expect(quickMedications(todayOnly, updated, options)).toEqual([]);
  expect(quickVisit(todayOnly, updated, options)).toMatchObject({ requestTypeIds: ["chip"], microchip: "ABCD1234", medications: [] });
});

it("requires explicit review of a manual dose after changing weight and a chip only when applicable", () => {
  const draft = changeQuickWeight(initialQuickDraft(row), "8,5");
  const [routine] = quickMedications(row, draft, options);
  const manual = { ...draft, medications: [{ ...routine, manual: true, quantity: "1", unit: DoseUnit.MASS, reviewedMedicationVersion: medication.version }] };
  expect(quickVisit(row, manual, options)?.medications[0].source).toBe(AttendanceDoseSource.MANUAL);
  expect(quickVisit(row, changeQuickWeight(manual, "9"), options)).toBeNull();
  const draftChip = changeQuickWeight(initialQuickDraft(chip), "8");
  expect(quickVisit(chip, draftChip, options)).toBeNull();
  expect(quickVisit(chip, { ...draftChip, microchip: "abc123" }, options)?.microchip).toBe("ABC123");

  const html = renderToStaticMarkup(<QuickAttendanceRow row={chip} draft={draftChip} options={options}
    selected={false} busy={false} onChange={noop} onOpen={noop} onSelect={noop} onIssuePrescription={noop} />);
  expect(html).toContain("Número do microchip");
  expect(html).toMatch(/disabled=""[^>]*aria-label="Selecionar Pingo para finalizar"/);
});

it("always displays the chip field and sends a new or declared number with the existing procedure", () => {
  const markup = (current: typeof row) => renderToStaticMarkup(<QuickAttendanceRow row={current} draft={initialQuickDraft(current)}
    options={options} selected={false} busy={false} onChange={noop} onOpen={noop} onSelect={noop} />);
  const draft = initialQuickDraft(row);
  expect(markup(row)).toMatch(/<input[^>]*aria-label="Número do microchip de Lua"[^>]*value=""/);
  expect(quickVisit(row, draft, options)).toMatchObject({ requestTypeIds: ["clinic"], microchip: "" });
  expect(quickVisit(row, { ...draft, microchip: "NEW123" }, options)).toMatchObject({ requestTypeIds: ["clinic"], microchip: "NEW123" });
  expect(quickVisit(row, { ...draft, microchip: "123" }, options)).toBeNull();
  expect(changeQuickProcedures(row, { ...draft, microchip: "NEW123" }, []).microchip).toBe("NEW123");

  const declared = { ...row, animal: { ...row.animal, declaredMicrochip: "DECLARED123" } };
  expect(markup(declared)).toMatch(/<input[^>]*aria-label="Número do microchip de Lua"[^>]*value="DECLARED123"/);
  expect(quickVisit(declared, initialQuickDraft(declared), options)?.microchip).toBe("DECLARED123");

  const confirmed = { ...row, animal: { ...row.animal, confirmedMicrochip: "VERIFIED123" } };
  expect(markup(confirmed)).toMatch(/<input[^>]*aria-label="Número do microchip de Lua"[^>]*readonly=""[^>]*value="VERIFIED123"/);
  expect(quickVisit(confirmed, initialQuickDraft(confirmed), options)?.microchip).toBe("");
});

it("offers the municipality's other procedures so the veterinarian can add one during the visit", () => {
  const configured = [...types, { id: "vaccine", name: "Vacinação" }, { id: "inactive", name: "Desativado", active: false }];
  const [lua, pingo] = quickRows([readyRequest], configured, "05/12/2026");
  expect(lua.procedureOptions.map(({ requestTypeId }) => requestTypeId)).toEqual(["clinic", "chip", "vaccine"]);
  expect(pingo.procedureOptions.map(({ requestTypeId }) => requestTypeId)).toEqual(["chip", "clinic", "vaccine"]);
  const initial = initialQuickDraft(lua);
  expect(initial.requestTypeIds).toEqual(["clinic"]);
  const added = changeQuickProcedures(lua, initial, ["clinic", "chip"]);
  expect(quickVisit(lua, added, options)).toBeNull();
  expect(quickVisit(lua, { ...added, microchip: "new123" }, options)).toMatchObject({
    slotKey: lua.slotKey, requestTypeIds: ["clinic", "chip"], microchip: "NEW123",
  });
  const replaced = changeQuickProcedures(lua, initial, ["vaccine"]);
  expect(quickMedications(lua, replaced, options)).toEqual([]);
  expect(quickVisit(lua, replaced, options)).toMatchObject({ slotKey: lua.slotKey, requestTypeIds: ["vaccine"], medications: [] });
});

it("preserves an entered routine dose and requires its confirmation against an updated catalog", () => {
  const draft = changeQuickWeight(initialQuickDraft(row), "8,5");
  const [routine] = quickMedications(row, draft, options);
  const entry = { ...routine, manual: true, quantity: "1", unit: DoseUnit.MASS, reviewedMedicationVersion: medication.version };
  const manual = { ...draft, medications: [entry] };
  for (const update of [{ rules: [] }, { concentration: "2" }, { procedureIds: [] }]) {
    const changed = { ...options, medications: [{ ...medication, ...update, version: 3 }] };
    expect(quickMedications(row, manual, changed)).toEqual([entry]);
    expect(quickVisit(row, manual, changed)).toBeNull();

    const html = renderMedicationEditor(row, manual, changed);
    expect(html).toContain('value="1"');
    expect(html).toContain("O cadastro do medicamento mudou");
    expect(html).toContain("Confirmar dose manual");

    const confirmed = { ...manual, medications: [{ ...entry, reviewedMedicationVersion: 3 }] };
    expect(quickVisit(row, confirmed, changed)?.medications).toMatchObject([
      { medicationId: medication.id, version: 3, quantity: "1", source: AttendanceDoseSource.MANUAL },
    ]);
  }
  const unavailable = { ...options, medications: [] };
  expect(quickMedications(row, manual, unavailable)).toEqual([entry]);
  expect(quickVisit(row, manual, unavailable)).toBeNull();
});

it("uses fixed volumes in consecutive ranges and rejects ambiguous or imprecise automatic doses", () => {
  const fixed = { ...rule, method: DosageMethod.FIXED, volumeMl: "0,25", minimumWeightKg: "0", maximumWeightKg: "10" };
  for (const weight of ["0,5", "9,99", "9.999"]) {
    expect(suggestAttendanceDose({ ...medication, rules: [fixed] }, row.animal, weight, options)).toEqual({ quantity: "0.25", unit: "mL" });
  }
  expect(suggestAttendanceDose({ ...medication, rules: [fixed] }, row.animal, "0", options)).toBeNull();
  expect(suggestAttendanceDose({ ...medication, rules: [fixed] }, row.animal, "10", options)).toBeNull();
  const nextRange = { ...fixed, id: "next", minimumWeightKg: "10", maximumWeightKg: "20", volumeMl: "0.5" };
  for (const weight of ["10", "10.001"]) {
    expect(suggestAttendanceDose({ ...medication, rules: [fixed, nextRange] }, row.animal, weight, options)?.quantity).toBe("0.5");
  }
  expect(suggestAttendanceDose({ ...medication, concentration: "3" }, row.animal, "8", options)).toBeNull();
  expect(suggestAttendanceDose({ ...medication, rules: [rule, { ...rule, id: "overlap" }] }, row.animal, "11", options)).toBeNull();
});

it("uses compatible units and leaves approximations for manual entry in the grid", () => {
  const activityRule = { ...rule, doseUnit: DosePerKgUnit.ACTIVITY };
  const activity = { ...medication, concentrationUnit: ConcentrationUnit.ACTIVITY, rules: [activityRule] };
  expect(suggestAttendanceDose(activity, row.animal, "9", options)?.quantity).toBe("0.9");
  expect(suggestAttendanceDose({ ...activity, concentrationUnit: ConcentrationUnit.MASS }, row.animal, "9", options)).toBeNull();
  const direct = { ...medication, concentration: "", rules: [{ ...rule, doseUnit: DosePerKgUnit.VOLUME, dosePerKg: "0.1" }] };
  expect(suggestAttendanceDose(direct, row.animal, "9", options)?.quantity).toBe("0.9");

  const repeating = { ...medication, concentration: "3" };
  expect(evaluateMedicationDose(repeating, row.animal, row.weight, options)).toMatchObject({
    estimate: { quantity: "2.833333", below: false },
  });
  const configured = { ...options, medications: [repeating] };
  const draft = initialQuickDraft(row);
  expect(quickVisit(row, draft, configured)).toBeNull();
  const summary = renderToStaticMarkup(<QuickAttendanceRow row={row} draft={draft} options={configured} busy={false} selected={false}
    onChange={noop} onOpen={noop} onSelect={noop} onIssuePrescription={noop} />);
  expect(summary).toContain('aria-label="Medicamentos de Lua (1). Revisar dose"');
  expect(summary).not.toContain('aria-label="Dose de Amostra de teste para Lua"');
  const html = renderMedicationEditor(row, draft, configured);
  expect(html).toMatch(/<input[^>]*aria-label="Dose de Amostra de teste para Lua"[^>]*value=""/);
  expect(html).toContain("≈ 2,833333 mL · informe a dose aplicada");
});

it("excludes legacy rules and selects by species, sex and weight", () => {
  const legacy = { speciesIds: ["dog"], sexes: ["Fêmea"], method: DosageMethod.FIXED, referenceQuantity: "2" };
  const specific = { ...rule, id: "specific", sexes: ["Fêmea"], dosePerKg: "3", minimumWeightKg: "5", maximumWeightKg: "15" };
  const configured = { ...medication, rules: [rule, legacy, specific] };
  expect(suggestAttendanceDose({ ...medication, rules: [legacy] }, row.animal, "10", options)).toBeNull();
  expect(suggestAttendanceDose(configured, { ...row.animal, sex: "Fêmea" }, "10", options)?.quantity).toBe("3");
  expect(suggestAttendanceDose(configured, { ...row.animal, sex: "Macho" }, "10", options)?.quantity).toBe("1");
  expect(suggestAttendanceDose(configured, { ...row.animal, sex: "Fêmea" }, "4", options)?.quantity).toBe("0.4");
  expect(suggestAttendanceDose(configured, { ...row.animal, sex: "" }, "10", options)).toBeNull();
});

it("renders each medication linked to the selected procedures once and keeps manual addition available", () => {
  const second = { ...medication, id: "second", name: "Amostra dois", procedureIds: ["clinic", "chip"] };
  const configured = { ...options, medications: [medication, second] };
  const procedures = [...row.procedures, ...chip.procedures];
  const combined = { ...row, procedures };
  expect(quickMedications(combined, initialQuickDraft(combined), configured).map(({ medicationId }) => medicationId))
    .toEqual([medication.id, second.id]);
  const html = renderToStaticMarkup(<QuickAttendanceRow row={row} draft={initialQuickDraft(row)} options={configured}
    busy={false} selected={false} onChange={noop} onOpen={noop} onSelect={noop} onIssuePrescription={noop} />);
  const cells = Array.from(html.matchAll(/<td>(.*?)<\/td>/g), ([, cell]) => cell);
  expect(cells[2]).toContain('aria-label="Procedimentos de Lua:');
  expect(cells[3]).toContain('aria-label="Medicamentos de Lua (2)"');
  expect(cells[6]).toContain('aria-label="Emitir receita de Lua"');
  expect(html).not.toContain('aria-label="Dose de Amostra de teste para Lua em mL"');
  const editor = renderMedicationEditor(row, initialQuickDraft(row), configured);
  expect(editor.match(/<input[^>]*value="0,85"/g)).toHaveLength(2);
  expect(editor).toContain('aria-label="Remover Amostra dois de Lua"');
  expect(html).not.toContain("05/12/2026");
  const unrelated = renderToStaticMarkup(<QuickAttendanceRow row={chip} draft={initialQuickDraft(chip)} options={configured}
    busy={false} selected={false} onChange={noop} onOpen={noop} onSelect={noop} onIssuePrescription={noop} />);
  expect(unrelated).not.toContain(">Anestesia</button>");
  expect(unrelated).toContain('aria-haspopup="dialog"');
  const unrelatedEditor = renderMedicationEditor(chip, initialQuickDraft(chip), configured);
  expect(unrelatedEditor).toContain('aria-label="Adicionar medicamento para Pingo"');
  expect(unrelatedEditor).toContain('<option value="medication">Amostra de teste</option>');
});
