import { ANIMAL_SEX_OPTIONS } from "../../../../shared/animal-contract.js";
import {
  DOSE_UNITS, DoseUnit, MAX_MEDICATION_RULES, MEDICATION_DECIMAL_MAX_LENGTH, MEDICATION_NAME_MAX_LENGTH,
} from "../../../../shared/medication-settings-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { httpError } from "../http-error.js";

// Keep decimal strings exact, including when two technicians enter the same value in different formats.
function positiveDecimal(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text.length > MEDICATION_DECIMAL_MAX_LENGTH || !/^\d+(?:[.,]\d+)?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(/[.,]/);
  const integer = whole.replace(/^0+(?=\d)/, "");
  const decimals = fraction.replace(/0+$/, "");
  if (integer === "0" && !decimals) return null;
  return decimals ? `${integer}.${decimals}` : integer;
}

function greaterThan(left, right) {
  const [leftInteger] = left.split(".");
  const [rightInteger] = right.split(".");
  return leftInteger.length === rightInteger.length ? left > right : leftInteger.length > rightInteger.length;
}

function optionalDecimal(value) {
  return value == null || (typeof value === "string" && !value.trim()) ? "" : positiveDecimal(value);
}

function readSelection(value, available) {
  if (!Array.isArray(value) || value.length > available.size || value.some((id) => !available.has(id))) return null;
  return [...new Set(value)].sort();
}

function readRule(input, speciesIds, breedsById) {
  const species = readSelection(input?.speciesIds, speciesIds);
  if (!species?.length) return { error: "Selecione espécies cadastradas e ativas deste município." };
  const breeds = readSelection(input.breedIds, breedsById);
  if (!breeds || breeds.some((breedId) => !species.includes(breedsById.get(breedId).speciesId))) {
    return { error: "Selecione raças ativas das espécies escolhidas neste município." };
  }
  const sexes = readSelection(input.sexes, new Set(ANIMAL_SEX_OPTIONS));
  if (!sexes) return { error: "Revise os sexos selecionados." };
  const referenceQuantity = positiveDecimal(input.referenceQuantity);
  if (!referenceQuantity) return { error: "Informe uma quantidade de referência decimal maior que zero." };
  const referenceWeightKg = positiveDecimal(input.referenceWeightKg);
  if (!referenceWeightKg) return { error: "Informe um peso de referência decimal maior que zero." };
  if (!DOSE_UNITS.includes(input.unit)) return { error: "Selecione uma unidade de dosagem válida." };
  return { rule: { id: input.id, speciesIds: species, breedIds: breeds, sexes, referenceQuantity, unit: input.unit, referenceWeightKg } };
}

const intersects = (left, right) => left.some((item) => right.includes(item));
const overlaps = (left, right) => !left.length || !right.length || intersects(left, right);

function ruleScope(rule, breedsById) {
  const restrictsSex = rule.sexes.length > 0 && rule.sexes.length < ANIMAL_SEX_OPTIONS.length;
  return {
    ...rule,
    speciesIds: rule.breedIds.length ? rule.breedIds.map((id) => breedsById.get(id).speciesId) : rule.speciesIds,
    priority: Number(rule.breedIds.length > 0) + Number(restrictsSex),
  };
}

function recordConflicts(rules, breedsById, errors) {
  const scopes = rules.map((rule) => ruleScope(rule, breedsById));
  for (const [index, current] of scopes.entries()) {
    for (const other of scopes.slice(index + 1)) {
      if (current.priority !== other.priority || !intersects(current.speciesIds, other.speciesIds)
        || !overlaps(current.breedIds, other.breedIds) || !overlaps(current.sexes, other.sexes)) continue;
      const message = "Esta regra se sobrepõe a outra regra de mesma prioridade.";
      errors[current.id] = message;
      errors[other.id] = message;
    }
  }
}

export function validateMedication(input, { species, breeds }) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const fields = {};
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
  const breedsById = new Map(breeds.map((breed) => [breed.id, breed]));
  const rules = [];
  const errors = {};
  for (const inputRule of input.rules) {
    const { rule, error } = readRule(inputRule, speciesIds, breedsById);
    if (error) errors[inputRule.id] = error;
    else rules.push(rule);
  }
  if (!fields.limits && !concentration && (minimum || maximum)) {
    for (const rule of rules) {
      if (rule.unit !== limitUnit) errors[rule.id] = "Informe a concentração quando a unidade da regra for diferente da unidade dos limites.";
    }
  }
  recordConflicts(rules, breedsById, errors);
  if (Object.keys(fields).length || Object.keys(errors).length) {
    throw Object.assign(httpError(400, "Revise os campos de dosagem indicados."), { details: { fields, rules: errors } });
  }
  const limits = { minimum, maximum, unit: minimum || maximum ? limitUnit : DoseUnit.MASS };
  return { name, concentration, limits, rules };
}
