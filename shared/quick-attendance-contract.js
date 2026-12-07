import { DOSE_CONCENTRATION_UNIT, DoseUnit, DosageMethod, hasWeightRange, nonNegativeMedicationDecimal, positiveMedicationDecimal } from "./medication-settings-contract.js";

export const MAX_ATTENDANCE_MEDICATIONS = 30;
export const AttendanceDoseSource = Object.freeze({ SUGGESTED: "suggested", MANUAL: "manual" });
export const DoseEvaluationStatus = Object.freeze({ INCOMPLETE: "incomplete", NO_RULE: "no_rule", AMBIGUOUS: "ambiguous", INVALID: "invalid", PRECISION: "precision", READY: "ready" });

const MAX_WEIGHT_KG = 1000;
const WEIGHT_SCALE = 1000;
const MIN_WEIGHT_KG = 1 / WEIGHT_SCALE;

function readWeight(value, minimum, maximum) {
  const weight = nonNegativeMedicationDecimal(value);
  if (!/^\d+(?:\.\d{1,3})?$/.test(weight)) return "";
  const kg = Number(weight);
  return kg >= minimum && kg <= maximum ? weight : "";
}

export const attendanceWeight = (value) => readWeight(value, MIN_WEIGHT_KG, MAX_WEIGHT_KG);
export const inclusiveWeightBoundary = (value) => readWeight(value, 0, MAX_WEIGHT_KG);
export const exclusiveWeightBoundary = (value) => readWeight(value, MIN_WEIGHT_KG, MAX_WEIGHT_KG + MIN_WEIGHT_KG);

export function exclusiveEndOfInclusiveRange(value) {
  const weight = attendanceWeight(value);
  return weight ? String((Math.round(Number(weight) * WEIGHT_SCALE) + 1) / WEIGHT_SCALE) : "";
}

const normalized = (value) => String(value ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function uniqueMatch(value, options) {
  const matches = options.filter(({ id, name }) => value === id || normalized(value) === normalized(name));
  return matches.length === 1 ? matches[0].id : "";
}

function ruleCandidates(rules, animal, options) {
  const speciesId = uniqueMatch(animal.species, options.species);
  if (!speciesId) return [];
  const sex = options.sexes.find((value) => normalized(value) === normalized(animal.sex));
  return rules.flatMap((rule) => {
    if (!rule.speciesIds.includes(speciesId) || (rule.sexes.length && sex && !rule.sexes.includes(sex))) return [];
    const specificSex = rule.sexes.length > 0 && rule.sexes.length < options.sexes.length;
    return [{ rule, priority: Number(specificSex), uncertain: specificSex && !sex }];
  });
}

export function isRoutineMedication(medication, animal, selectedProcedures, options) {
  if (!medication.procedureIds?.some((id) => selectedProcedures.includes(id))) return false;
  return !medication.rules.length || ruleCandidates(medication.rules, animal, options).length > 0;
}

// Fractions retain exact values through concentration conversions.
function fraction(decimal) {
  const [integer, fractional = ""] = decimal.split(".");
  return [BigInt(integer + fractional), 10n ** BigInt(fractional.length)];
}

const multiply = ([a, b], [c, d]) => [a * c, b * d];
const divide = ([a, b], [c, d]) => [a * d, b * c];

const VOLUME_DECIMALS = 6;
const VOLUME_SCALE = 10n ** BigInt(VOLUME_DECIMALS);

function formatScaledVolume(value) {
  const scaled = value.toString().padStart(VOLUME_DECIMALS + 1, "0");
  return positiveMedicationDecimal(`${scaled.slice(0, -VOLUME_DECIMALS)}.${scaled.slice(-VOLUME_DECIMALS)}`);
}

export function evaluateMedicationDose(medication, animal, weightInput, options) {
  const weight = attendanceWeight(weightInput);
  if (!weight || !medication || !uniqueMatch(animal?.species, options.species) || !options.sexes.some((sex) => normalized(sex) === normalized(animal?.sex))) {
    return { status: DoseEvaluationStatus.INCOMPLETE };
  }
  const candidates = ruleCandidates(medication.rules, animal, options).filter(({ rule }) => {
    if (!hasWeightRange(rule)) return false;
    const minimum = inclusiveWeightBoundary(rule.minimumWeightKg);
    const maximum = exclusiveWeightBoundary(rule.maximumWeightKg);
    return minimum && maximum && Number(minimum) <= Number(weight) && Number(weight) < Number(maximum);
  });
  const [best, next] = candidates.sort((left, right) => right.priority - left.priority);
  if (!best) return { status: DoseEvaluationStatus.NO_RULE };
  if (best.priority === next?.priority) return { status: DoseEvaluationStatus.AMBIGUOUS };
  const { rule } = best;
  const fixed = rule.method === DosageMethod.FIXED;
  const concentration = positiveMedicationDecimal(medication.concentration);
  const quantity = positiveMedicationDecimal(fixed ? rule.volumeMl : rule.dosePerKg);
  const requiredConcentration = Object.hasOwn(DOSE_CONCENTRATION_UNIT, rule.doseUnit) ? DOSE_CONCENTRATION_UNIT[rule.doseUnit] : undefined;
  if (!quantity || (!fixed && (rule.method !== DosageMethod.PROPORTIONAL || requiredConcentration === undefined
    || (requiredConcentration && (!concentration || medication.concentrationUnit !== requiredConcentration))))) {
    return { status: DoseEvaluationStatus.INVALID, rule };
  }
  const normalizedDose = fraction(quantity);
  const weightedDose = fixed ? normalizedDose : multiply(fraction(weight), normalizedDose);
  const dose = !fixed && requiredConcentration ? divide(weightedDose, fraction(concentration)) : weightedDose;
  const [numerator, denominator] = dose;
  const scaled = numerator * VOLUME_SCALE;
  if (scaled % denominator === 0n) {
    const exact = formatScaledVolume(scaled / denominator);
    if (exact) return { status: DoseEvaluationStatus.READY, rule, dose: { quantity: exact, unit: DoseUnit.VOLUME } };
  }
  const estimate = scaled < denominator
    ? { quantity: formatScaledVolume(1n), below: true }
    : { quantity: formatScaledVolume((scaled + denominator / 2n) / denominator), below: false };
  return { status: DoseEvaluationStatus.PRECISION, rule, estimate };
}

export function suggestAttendanceDose(medication, animal, weightInput, options) {
  return evaluateMedicationDose(medication, animal, weightInput, options).dose ?? null;
}
