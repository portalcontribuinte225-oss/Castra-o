import { DoseUnit, DosageMethod, hasWeightRange, positiveMedicationDecimal } from "./medication-settings-contract.js";

export const MAX_ATTENDANCE_MEDICATIONS = 30;
export const AttendanceDoseSource = Object.freeze({ SUGGESTED: "suggested", MANUAL: "manual" });
export const DoseEvaluationStatus = Object.freeze({ INCOMPLETE: "incomplete", NO_RULE: "no_rule", AMBIGUOUS: "ambiguous", INVALID: "invalid", ABOVE_MAXIMUM: "above_maximum", PRECISION: "precision", READY: "ready" });

export function attendanceWeight(value) {
  const weight = positiveMedicationDecimal(value);
  return weight && /^\d+(?:\.\d{1,3})?$/.test(weight) && Number(weight) <= 1000 ? weight : "";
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
  return medicationMatchesAnimal(medication, animal, options);
}

export function medicationMatchesAnimal(medication, animal, options) {
  return !medication.rules.length || ruleCandidates(medication.rules, animal, options).length > 0;
}

// Fractions retain exact values through comparison, including non-terminating results and concentration conversions.
function fraction(decimal) {
  const [integer, fractional = ""] = decimal.split(".");
  return [BigInt(integer + fractional), 10n ** BigInt(fractional.length)];
}

const multiply = ([a, b], [c, d]) => [a * c, b * d];
const divide = ([a, b], [c, d]) => [a * d, b * c];
const compare = ([a, b], [c, d]) => a * d - b * c;

export function evaluateMedicationDose(medication, animal, weightInput, options) {
  const weight = attendanceWeight(weightInput);
  if (!weight || !medication || !uniqueMatch(animal?.species, options.species) || !options.sexes.some((sex) => normalized(sex) === normalized(animal?.sex))) {
    return { status: DoseEvaluationStatus.INCOMPLETE };
  }
  const candidates = ruleCandidates(medication.rules, animal, options).filter(({ rule }) => {
    if (!hasWeightRange(rule)) return false;
    const minimum = attendanceWeight(rule.minimumWeightKg);
    const maximum = attendanceWeight(rule.maximumWeightKg);
    return minimum && maximum && Number(minimum) <= Number(weight) && Number(weight) <= Number(maximum);
  });
  const [best, next] = candidates.sort((left, right) => right.priority - left.priority);
  if (!best) return { status: DoseEvaluationStatus.NO_RULE };
  if (best.priority === next?.priority) return { status: DoseEvaluationStatus.AMBIGUOUS };
  const { rule } = best;
  const fixed = rule.method === DosageMethod.FIXED;
  const concentration = positiveMedicationDecimal(medication.concentration);
  const quantity = positiveMedicationDecimal(fixed ? rule.volumeMl : rule.doseMgKg);
  if (!quantity || (!fixed && (rule.method !== DosageMethod.PROPORTIONAL || !concentration))) return { status: DoseEvaluationStatus.INVALID, rule };
  const dose = fixed ? fraction(quantity) : divide(multiply(fraction(weight), fraction(quantity)), fraction(concentration));
  const maximum = positiveMedicationDecimal(rule.maximumVolumeMl);
  if (maximum && compare(dose, fraction(maximum)) > 0n) return { status: DoseEvaluationStatus.ABOVE_MAXIMUM, rule };
  const [numerator, denominator] = dose;
  const precision = 1000000n;
  if ((numerator * precision) % denominator !== 0n) return { status: DoseEvaluationStatus.PRECISION, rule };
  const scaled = (numerator * precision / denominator).toString().padStart(7, "0");
  const result = positiveMedicationDecimal(`${scaled.slice(0, -6)}.${scaled.slice(-6)}`);
  return result ? { status: DoseEvaluationStatus.READY, rule, dose: { quantity: result, unit: DoseUnit.VOLUME } }
    : { status: DoseEvaluationStatus.PRECISION, rule };
}

export function suggestAttendanceDose(medication, animal, weightInput, options) {
  return evaluateMedicationDose(medication, animal, weightInput, options).dose ?? null;
}

export function doseWithinConfiguredMaximum(medication, animal, weight, options, quantity, unit) {
  const { rule } = evaluateMedicationDose(medication, animal, weight, options);
  const maximum = positiveMedicationDecimal(rule?.maximumVolumeMl);
  if (!maximum) return true;
  const amount = positiveMedicationDecimal(quantity);
  if (!amount) return false;
  if (unit === DoseUnit.VOLUME) return compare(fraction(amount), fraction(maximum)) <= 0n;
  const concentration = positiveMedicationDecimal(medication.concentration);
  return unit === DoseUnit.MASS && Boolean(concentration)
    && compare(divide(fraction(amount), fraction(concentration)), fraction(maximum)) <= 0n;
}
