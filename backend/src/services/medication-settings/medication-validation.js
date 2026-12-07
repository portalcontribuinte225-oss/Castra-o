import { ANIMAL_SEX_OPTIONS } from "../../../../shared/animal-contract.js";
import {
  ConcentrationUnit, DOSE_CONCENTRATION_UNIT, DosePerKgUnit, DosageMethod,
  MAX_MEDICATION_RULES, MEDICATION_NAME_MAX_LENGTH, positiveMedicationDecimal,
} from "../../../../shared/medication-settings-contract.js";
import { exclusiveWeightBoundary, inclusiveWeightBoundary } from "../../../../shared/quick-attendance-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { httpError } from "../http-error.js";

function optionalDecimal(value) {
  return value == null || (typeof value === "string" && !value.trim()) ? "" : positiveMedicationDecimal(value) || null;
}

function readSelection(value, available) {
  if (!Array.isArray(value) || value.length > available.size || value.some((id) => !available.has(id))) return null;
  return [...new Set(value)].sort();
}

function readRule(input, speciesIds, concentration, concentrationUnit) {
  const species = readSelection(input?.speciesIds, speciesIds);
  if (!species?.length) return { error: "Selecione espécies cadastradas e ativas deste município." };
  const sexes = readSelection(input.sexes, new Set(ANIMAL_SEX_OPTIONS));
  if (!sexes) return { error: "Revise os sexos selecionados." };
  const method = input.method;
  if (!Object.values(DosageMethod).includes(method)) return { error: "Escolha um método de dosagem válido." };
  const minimumWeightKg = inclusiveWeightBoundary(input.minimumWeightKg);
  const maximumWeightKg = exclusiveWeightBoundary(input.maximumWeightKg);
  if (!minimumWeightKg || !maximumWeightKg || Number(minimumWeightKg) >= Number(maximumWeightKg)) {
    return { error: "Informe uma faixa de peso com limite superior maior que o peso inicial." };
  }
  const fixed = method === DosageMethod.FIXED;
  const volumeMl = fixed ? positiveMedicationDecimal(input.volumeMl) : "";
  const dosePerKg = fixed ? "" : positiveMedicationDecimal(input.dosePerKg);
  const doseUnit = fixed ? "" : input.doseUnit;
  if (!(fixed ? volumeMl : dosePerKg)) return { error: fixed ? "Informe um volume maior que zero." : "Informe uma dose por peso maior que zero." };
  if (!fixed && !Object.values(DosePerKgUnit).includes(doseUnit)) return { error: "Selecione a unidade da dose por peso." };
  const requiredUnit = DOSE_CONCENTRATION_UNIT[doseUnit];
  if (requiredUnit && (!concentration || concentrationUnit !== requiredUnit)) {
    return { error: `Informe uma concentração em ${requiredUnit} para a dose em ${doseUnit}.` };
  }
  return { rule: { id: input.id, speciesIds: species, sexes, method, minimumWeightKg, maximumWeightKg, dosePerKg, doseUnit, volumeMl } };
}

const intersects = (left, right) => left.some((item) => right.includes(item));
const overlaps = (left, right) => !left.length || !right.length || intersects(left, right);

const restrictsSex = (rule) => rule.sexes.length > 0 && rule.sexes.length < ANIMAL_SEX_OPTIONS.length;

function recordConflicts(rules, errors) {
  for (const [index, current] of rules.entries()) {
    for (const other of rules.slice(index + 1)) {
      if (restrictsSex(current) !== restrictsSex(other) || !intersects(current.speciesIds, other.speciesIds)
        || !overlaps(current.sexes, other.sexes) || Number(current.maximumWeightKg) <= Number(other.minimumWeightKg)
        || Number(other.maximumWeightKg) <= Number(current.minimumWeightKg)) continue;
      const message = "A faixa de peso se sobrepõe a outra regra de mesma prioridade.";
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
  const concentrationUnit = input?.concentrationUnit;
  if (concentration === null) fields.concentration = "Informe uma concentração decimal maior que zero.";
  if (!Object.values(ConcentrationUnit).includes(concentrationUnit)) fields.concentrationUnit = "Selecione a unidade da concentração.";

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
    const { rule, error } = readRule(inputRule, speciesIds, concentration, concentrationUnit);
    if (error) errors[inputRule.id] = error;
    else rules.push(rule);
  }
  recordConflicts(rules, errors);
  if (Object.keys(fields).length || Object.keys(errors).length) {
    throw Object.assign(httpError(400, "Revise os campos de dosagem indicados."), { details: { fields, rules: errors } });
  }
  return { name, concentration, concentrationUnit, procedureIds, rules };
}
