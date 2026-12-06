import { ANIMAL_SEX_OPTIONS } from "../../../../shared/animal-contract.js";
import {
  DOSE_UNITS, DoseUnit, DosageMethod, MAX_MEDICATION_RULES, MEDICATION_NAME_MAX_LENGTH, hasLegacyMedicationBreedRestriction, positiveMedicationDecimal,
} from "../../../../shared/medication-settings-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { httpError } from "../http-error.js";

function greaterThan(left, right) {
  const [leftInteger] = left.split(".");
  const [rightInteger] = right.split(".");
  return leftInteger.length === rightInteger.length ? left > right : leftInteger.length > rightInteger.length;
}

function optionalDecimal(value) {
  return value == null || (typeof value === "string" && !value.trim()) ? "" : positiveMedicationDecimal(value) || null;
}

function readSelection(value, available) {
  if (!Array.isArray(value) || value.length > available.size || value.some((id) => !available.has(id))) return null;
  return [...new Set(value)].sort();
}

function readRule(input, speciesIds) {
  const species = readSelection(input?.speciesIds, speciesIds);
  if (!species?.length) return { error: "Selecione espécies cadastradas e ativas deste município." };
  if (hasLegacyMedicationBreedRestriction(input)) {
    return { error: "Revise e salve esta regra no formato atual antes de usar a dosagem." };
  }
  const sexes = readSelection(input.sexes, new Set(ANIMAL_SEX_OPTIONS));
  if (!sexes) return { error: "Revise os sexos selecionados." };
  const referenceQuantity = positiveMedicationDecimal(input.referenceQuantity);
  if (!referenceQuantity) return { error: "Informe uma quantidade decimal maior que zero." };
  const method = input.method ?? DosageMethod.PROPORTIONAL;
  if (!Object.values(DosageMethod).includes(method)) return { error: "Escolha um método de dosagem válido." };
  const referenceWeightKg = method === DosageMethod.FIXED ? "" : positiveMedicationDecimal(input.referenceWeightKg);
  if (method === DosageMethod.PROPORTIONAL && !referenceWeightKg) return { error: "Informe um peso de referência decimal maior que zero." };
  if (!DOSE_UNITS.includes(input.unit)) return { error: "Selecione uma unidade de dosagem válida." };
  return { rule: { id: input.id, speciesIds: species, sexes, method, referenceQuantity, unit: input.unit, referenceWeightKg } };
}

const intersects = (left, right) => left.some((item) => right.includes(item));
const overlaps = (left, right) => !left.length || !right.length || intersects(left, right);

const restrictsSex = (rule) => rule.sexes.length > 0 && rule.sexes.length < ANIMAL_SEX_OPTIONS.length;

function recordConflicts(rules, errors) {
  for (const [index, current] of rules.entries()) {
    for (const other of rules.slice(index + 1)) {
      if (restrictsSex(current) !== restrictsSex(other) || !intersects(current.speciesIds, other.speciesIds)
        || !overlaps(current.sexes, other.sexes)) continue;
      const message = "Esta regra se sobrepõe a outra regra de mesma prioridade.";
      errors[current.id] = message;
      errors[other.id] = message;
    }
  }
}

export function validateMedication(input, { species, procedures = [] }) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const fields = {};
  const procedureIds = readSelection(input?.procedureIds ?? [], new Set(procedures.map(({ id }) => id)));
  if (!procedureIds) fields.procedureIds = "Selecione procedimentos ativos deste município.";
  if (!name || name.length > MEDICATION_NAME_MAX_LENGTH) {
    fields.name = `Informe o nome, com até ${MEDICATION_NAME_MAX_LENGTH} caracteres.`;
  }
  const concentration = optionalDecimal(input?.concentration);
  if (concentration === null) fields.concentration = "Informe uma concentração decimal maior que zero.";
  const minimum = optionalDecimal(input?.limits?.minimum);
  const maximum = optionalDecimal(input?.limits?.maximum);
  const limitUnit = input?.limits?.unit;
  if (minimum === null || maximum === null || ((minimum || maximum) && !DOSE_UNITS.includes(limitUnit))) {
    fields.limits = "Informe limites decimais maiores que zero e uma unidade válida.";
  } else if (minimum && maximum && greaterThan(minimum, maximum)) {
    fields.limits = "O limite mínimo deve ser menor ou igual ao máximo.";
  }

  if (!Array.isArray(input?.rules) || input.rules.length > MAX_MEDICATION_RULES) {
    throw httpError(400, `Use até ${MAX_MEDICATION_RULES} regras por medicamento.`);
  }
  const ids = input.rules.map((rule) => rule?.id);
  if (ids.some((id) => !isUuid(id)) || new Set(ids).size !== ids.length) {
    throw httpError(400, "Revise a identificação das regras de dosagem.");
  }
  const speciesIds = new Set(species.map(({ id }) => id));
  const rules = [];
  const errors = {};
  for (const inputRule of input.rules) {
    const { rule, error } = readRule(inputRule, speciesIds);
    if (error) errors[inputRule.id] = error;
    else rules.push(rule);
  }
  if (!fields.limits && !concentration && (minimum || maximum)) {
    for (const rule of rules) {
      if (rule.unit !== limitUnit) errors[rule.id] = "Informe a concentração quando a unidade da regra for diferente da unidade dos limites.";
    }
  }
  recordConflicts(rules, errors);
  if (Object.keys(fields).length || Object.keys(errors).length) {
    throw Object.assign(httpError(400, "Revise os campos de dosagem indicados."), { details: { fields, rules: errors } });
  }
  const limits = { minimum, maximum, unit: minimum || maximum ? limitUnit : DoseUnit.MASS };
  return { name, concentration, limits, procedureIds, rules };
}
