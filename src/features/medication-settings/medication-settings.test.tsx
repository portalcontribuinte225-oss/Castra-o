import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DoseUnit } from "../../../shared/medication-settings-contract.js";
import { breedsForSpecies, medicationInput, newMedicationRule, withRuleSpecies } from "./medication-draft";
import { MedicationFormModal } from "./medication-form-modal";
import type { MedicationDraft } from "./medication-types";

const species = [{ id: "dog", name: "Canino" }, { id: "cat", name: "Felino" }];
const breeds = [{ id: "poodle", name: "Poodle", speciesId: "dog" }, { id: "siamese", name: "Siamês", speciesId: "cat" }];
const noop = () => {};
const ruleId = "11111111-1111-4111-8111-111111111111";
const initial: MedicationDraft = {
  id: "medication", version: null, name: "", concentration: "",
  limits: { minimum: "", maximum: "", unit: DoseUnit.MASS }, rules: [newMedicationRule(ruleId)],
};

it("uses the full modal for a new medication and preloads fields and approval when editing", () => {
  const props = { options: { species, breeds, procedures: [], canApprove: true }, dirty: false, saving: false, message: "", error: "", details: {},
    onChange: noop, onClose: noop, onSave: noop, onApprove: noop };
  const created = renderToStaticMarkup(<MedicationFormModal {...props} draft={initial} dirty />);
  const edited = renderToStaticMarkup(<MedicationFormModal {...props} draft={{
    ...initial, version: 2, name: "Amostra", concentration: "0,25",
    rules: [{ ...initial.rules[0], speciesIds: ["dog"], breedIds: ["poodle"], referenceWeightKg: "8,1",
      approval: { userId: "clinician", registry: "CRMV TESTE", at: "" } }],
  }} />);
  expect(created).toContain('aria-label="Criar medicamento"');
  expect(edited).toContain('aria-label="Editar medicamento"');
  for (const html of [created, edited]) {
    expect(html).toMatch(/class="modal-header">[\s\S]*?<fieldset class="medication-form">[\s\S]*?<\/fieldset><div class="medication-form-actions">/);
  }
  for (const label of ["Concentração (mg/mL)", "Limites de dosagem", "Configuração de dosagem", "Sugerir nos procedimentos", "Método de dose", "Qtd. de referência", "Peso de ref. (kg)"]) {
    expect(created).toContain(label);
    expect(edited).toContain(label);
  }
  for (const content of ['value="Amostra"', 'value="0,25"', 'value="8,1"', "Poodle", ">Aprovada<"]) {
    expect(edited).toContain(content);
  }
});

it("limits breed options to the selected species and drops incompatible selections", () => {
  expect(breedsForSpecies(breeds, ["cat"]).map(({ id }) => id)).toEqual(["siamese"]);
  const rule = { ...initial.rules[0], speciesIds: ["dog", "cat"], breedIds: ["poodle", "siamese"] };
  expect(withRuleSpecies(rule, ["cat"], breeds)).toEqual({ speciesIds: ["cat"], breedIds: ["siamese"] });
});

it("renders server messages beside the supplied draft and sends a payload without approval metadata", () => {
  const draft = { ...initial, name: "Amostra", rules: [{ ...initial.rules[0], referenceQuantity: "0,25" }] };
  const html = renderToStaticMarkup(<MedicationFormModal draft={draft} options={{ species, breeds, procedures: [], canApprove: false }}
    dirty saving={false} message="" error="Revise os campos" details={{ rules: { [ruleId]: "Regra conflitante" } }}
    onChange={noop} onClose={noop} onSave={noop} onApprove={noop} />);
  expect(html).toContain('value="0,25"');
  expect(html).toContain("Regra conflitante");
  expect(html).toMatch(/<fieldset class="medication-form">[\s\S]*?role="alert">Revise os campos<\/p><\/fieldset>/);
  expect(html).not.toContain("Aprovar selecionadas");
  expect(medicationInput(draft).rules[0]).not.toHaveProperty("approval");
});
