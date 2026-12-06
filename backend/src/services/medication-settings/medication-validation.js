import { ANIMAL_SEX_OPTIONS } from "../../../../shared/animal-contract.js";
import {
  DosageMethod, MAX_MEDICATION_RULES, MEDICATION_NAME_MAX_LENGTH, positiveMedicationDecimal,
} from "../../../../shared/medication-settings-contract.js";
import { attendanceWeight } from "../../../../shared/quick-attendance-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { httpError } from "../http-error.js";

function optionalDecimal(value) {
  return value == null || (typeof value === "string" && !value.trim()) ? "" : positiveMedicationDecimal(value) || null;
}

function readSelection(value, available) {
  if (!Array.isArray(value) || value.length > available.size || value.some((id) => !available.has(id))) return null;
  return [...new Set(value)].sort();
}

function readRule(input, speciesIds, concentration) {
  const species = readSelection(input?.speciesIds, speciesIds);
  if (!species?.length) return { error: "Selecione espécies cadastradas e ativas deste município." };
  const sexes = readSelection(input.sexes, new Set(ANIMAL_SEX_OPTIONS));
  if (!sexes) return { error: "Revise os sexos selecionados." };
  const method = input.method;
  if (!Object.values(DosageMethod).includes(method)) return { error: "Escolha um método de dosagem válido." };
  const minimumWeightKg = attendanceWeight(input.minimumWeightKg);
  const maximumWeightKg = attendanceWeight(input.maximumWeightKg);
  if (!minimumWeightKg || !maximumWeightKg || Number(minimumWeightKg) > Number(maximumWeightKg)) {
    return { error: "Informe uma faixa de peso válida, com mínimo menor ou igual ao máximo." };
  }
  const fixed = method === DosageMethod.FIXED;
  const volumeMl = fixed ? positiveMedicationDecimal(input.volumeMl) : "";
  const doseMgKg = fixed ? "" : positiveMedicationDecimal(input.doseMgKg);
  const maximumVolumeMl = optionalDecimal(input.maximumVolumeMl);
  if (!(fixed ? volumeMl : doseMgKg)) return { error: fixed ? "Informe um volume maior que zero." : "Informe uma dose em mg/kg maior que zero." };
  if (!fixed && !concentration) return { error: "Informe a concentração para calcular o volume por peso." };
  if (maximumVolumeMl === null || (volumeMl && maximumVolumeMl && Number(volumeMl) > Number(maximumVolumeMl))) {
    return { error: "Informe um teto de dose válido para a regra." };
  }
  return { rule: { id: input.id, speciesIds: species, sexes, method, minimumWeightKg, maximumWeightKg, doseMgKg, volumeMl, maximumVolumeMl } };
}

const intersects = (left, right) => left.some((item) => right.includes(item));
const overlaps = (left, right) => !left.length || !right.length || intersects(left, right);

const restrictsSex = (rule) => rule.sexes.length > 0 && rule.sexes.length < ANIMAL_SEX_OPTIONS.length;

function recordConflicts(rules, errors) {
  for (const [index, current] of rules.entries()) {
    for (const other of rules.slice(index + 1)) {
      if (restrictsSex(current) !== restrictsSex(other) || !intersects(current.speciesIds, other.speciesIds)
        || !overlaps(current.sexes, other.sexes) || Number(current.maximumWeightKg) < Number(other.minimumWeightKg)
        || Number(other.maximumWeightKg) < Number(current.minimumWeightKg)) continue;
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
  if (concentration === null) fields.concentration = "Informe uma concentração decimal maior que zero.";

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
    const { rule, error } = readRule(inputRule, speciesIds, concentration);
    if (error) errors[inputRule.id] = error;
    else rules.push(rule);
  }
  recordConflicts(rules, errors);
  if (Object.keys(fields).length || Object.keys(errors).length) {
    throw Object.assign(httpError(400, "Revise os campos de dosagem indicados."), { details: { fields, rules: errors } });
  }
  return { name, concentration, procedureIds, anesthesia: input.anesthesia === true, rules };
}
