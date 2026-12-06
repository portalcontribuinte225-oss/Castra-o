import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DosageMethod } from "../../../shared/medication-settings-contract.js";
import { medicationInput, newMedicationRule } from "./medication-draft";
import { MedicationFormModal } from "./medication-form-modal";
import type { MedicationDraft } from "./medication-types";

const species = [{ id: "dog", name: "Canino" }, { id: "cat", name: "Felino" }];
const noop = () => {};
const ruleId = "11111111-1111-4111-8111-111111111111";
const initial: MedicationDraft = { id: "medication", version: 2, name: "Amostra", concentration: "20",
  rules: [{ ...newMedicationRule(ruleId), speciesIds: ["dog"], minimumWeightKg: "8", maximumWeightKg: "12", doseMgKg: "2" }] };
const props = { options: { species, procedures: [], canEditDosages: true }, dirty: false, saving: false,
  message: "", error: "", details: {}, onChange: noop, onClose: noop, onSave: noop };

it("shows the formula, the new fields and one simulator for both create and edit", () => {
  for (const draft of [initial, { ...initial, version: null }]) {
    const html = renderToStaticMarkup(<MedicationFormModal {...props} draft={draft} />);
    expect(html).toContain("Volume (mL) = (2 × peso em kg) ÷ 20");
    for (const label of ["Peso mínimo (kg)", "Peso máximo (kg)", "Dose (mg/kg)", "Peso (kg)"]) {
      expect(html).toContain(label);
    }
    for (const removed of ["Peso de ref.", "Limites de dosagem", "Aprovar selecionadas", "Raça"]) expect(html).not.toContain(removed);
    expect(html.match(/aria-label="Simular dosagem"/g)).toHaveLength(1);
  }
});

it("shows the legacy rule for review and sends only new inputs to the backend", () => {
  const draft = { ...initial, rules: [{ ...initial.rules[0], scopeReviewRequired: true, priorDose: "1 mL para 20 kg" }] };
  const html = renderToStaticMarkup(<MedicationFormModal {...props} draft={draft} error="Revise os campos" details={{ rules: { [ruleId]: "Faixa conflitante" } }} />);
  expect(html).toContain("Valor anterior: 1 mL para 20 kg");
  expect(html).toContain("Faixa conflitante");
  expect(html).toContain('role="alert">Revise os campos');
  expect(medicationInput(draft).rules[0]).not.toHaveProperty("scopeReviewRequired");
  expect(medicationInput(draft).rules[0]).not.toHaveProperty("priorDose");
});

it("shows fixed volume with a read-only configuration for a viewer", () => {
  const draft = { ...initial, rules: [{ ...initial.rules[0], method: DosageMethod.FIXED, volumeMl: "1,5" }] };
  const html = renderToStaticMarkup(<MedicationFormModal {...props} draft={draft} options={{ ...props.options, canEditDosages: false }} />);
  expect(html).toContain("Volume = 1,5 mL");
  expect(html).not.toContain(">Salvar<");
  expect(html).toContain("Simular dosagem");
});
