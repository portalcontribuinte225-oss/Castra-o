import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DoseUnit, DosageMethod } from "../../../shared/medication-settings-contract.js";
import { AttendanceDoseSource, suggestAttendanceDose } from "../../../shared/quick-attendance-contract.js";
import { RECEPTION_WORKFLOW_KEY, receptionVisits } from "../../../shared/request-reception-contract.js";
import { resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import type { AnyRecord } from "../../types";
import { changeQuickWeight, initialQuickDraft, quickMedications, quickRows, quickVisit, selectedQuickProcedures } from "./quick-attendance-model";
import type { QuickOptions } from "./quick-attendance-model";
import { QuickAttendanceRow } from "./quick-attendance-row";

const types = [{ id: "clinic", name: "Castração" }, { id: "chip", name: "Microchipagem" }];
const rule = { id: "rule", speciesIds: ["dog"], breedIds: [], sexes: [],
  referenceQuantity: "1", referenceWeightKg: "10", unit: DoseUnit.MASS };
const medication = {
  id: "medication", name: "Amostra de teste", version: 2, procedureIds: ["clinic"],
  limits: { minimum: "", maximum: "", unit: DoseUnit.MASS }, concentration: "", rules: [rule],
};
const options: QuickOptions = { species: [{ id: "dog", name: "Canino" }], breeds: [{ id: "poodle", name: "Poodle", speciesId: "dog" }],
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

it("turns a linked, approved medication into a reviewed draft with just the measured weight", () => {
  expect(quickRows([readyRequest], types, "06/12/2026")).toHaveLength(0);
  expect(quickRows([request], types)).toHaveLength(0);
  expect(quickRows([received(request, ["8.5", undefined])], types).map(({ animal }) => animal.name)).toEqual(["Lua"]);
  expect(row.key).not.toBe(chip.key);
  const initial = initialQuickDraft(row);
  const renderRow = (draft: ReturnType<typeof initialQuickDraft>) => renderToStaticMarkup(<QuickAttendanceRow row={row}
    draft={draft} options={options} selected={false} busy={false} onChange={noop} onOpen={noop} onSelect={noop} onClinicalDetails={noop} />);
  expect(quickMedications(chip, initialQuickDraft(chip), options)).toHaveLength(0);
  const draft = initial;
  expect(renderRow(draft)).toContain("Dose sugerida");
  expect(renderRow(draft)).toContain('value="0,85"');
  expect(quickVisit(row, draft, options)?.medications).toEqual([{
    medicationId: medication.id, version: medication.version, quantity: "0.85", unit: DoseUnit.MASS, source: AttendanceDoseSource.SUGGESTED,
  }]);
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
    selected={false} busy={false} onChange={noop} onOpen={noop} onSelect={noop} onClinicalDetails={noop} />);
  expect(html).toContain("Número do microchip");
  expect(html).toMatch(/disabled="" aria-label="Selecionar Pingo para finalizar"/);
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

    const html = renderToStaticMarkup(<QuickAttendanceRow row={row} draft={manual} options={changed} selected={false}
      busy={false} onChange={noop} onOpen={noop} onSelect={noop} onClinicalDetails={noop} />);
    expect(html).toContain('value="1"');
    expect(html).toContain("O cadastro do medicamento mudou.");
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

it("uses approved fixed quantities and suppresses ambiguous, invalid, out-of-bounds and rounded suggestions", () => {
  const fixed = { ...rule, method: DosageMethod.FIXED, referenceWeightKg: "", referenceQuantity: "0,25" };
  expect(suggestAttendanceDose({ ...medication, rules: [fixed] }, row.animal, "12", options)).toEqual({ quantity: "0.25", unit: "mg" });
  expect(suggestAttendanceDose({ ...medication, limits: { minimum: "", maximum: "0.1", unit: DoseUnit.MASS }, rules: [fixed] }, row.animal, "12", options)).toBeNull();
  expect(suggestAttendanceDose({ ...medication, limits: { minimum: "", maximum: "0.3", unit: DoseUnit.VOLUME },
    concentration: "2", rules: [fixed] }, row.animal, "12", options)?.quantity).toBe("0.25");
  expect(suggestAttendanceDose({ ...medication, rules: [{ ...rule, referenceWeightKg: "3" }] }, row.animal, "1", options)).toBeNull();
  expect(suggestAttendanceDose({ ...medication, rules: [rule, { ...rule, id: "another" }] }, row.animal, "12", options)).toBeNull();
  expect(suggestAttendanceDose({ ...medication, rules: [rule, { ...rule, breedIds: ["poodle"] }] }, row.animal, "12", options)).toBeNull();
});

it("treats legacy breed values as unknown and uses the general rule only for an explicitly undefined breed", () => {
  const specific = { ...rule, id: "breed-rule", breedIds: ["poodle"], referenceQuantity: "2" };
  const configured = { ...medication, rules: [rule, specific] };
  for (const breedType of ["", "Não informado", "Sem registro"]) {
    expect(suggestAttendanceDose(configured, { ...row.animal, breedType }, "10", options)).toBeNull();
  }
  expect(suggestAttendanceDose(configured, { ...row.animal, breedType: "Indefinida" }, "10", options)?.quantity).toBe("1");
  expect(suggestAttendanceDose(configured, { ...row.animal, breedType: "Definida", breedDescription: "Poodle" }, "10", options)?.quantity).toBe("2");
});
