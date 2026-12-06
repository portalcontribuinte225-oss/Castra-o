import { DOSE_UNITS, DoseUnit, DosageMethod, hasLegacyMedicationBreedRestriction, positiveMedicationDecimal } from "./medication-settings-contract.js";

export const MAX_ATTENDANCE_MEDICATIONS = 30;
export const AttendanceDoseSource = Object.freeze({ SUGGESTED: "suggested", MANUAL: "manual" });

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
  const currentRules = rules.filter((rule) => !hasLegacyMedicationBreedRestriction(rule));
  const speciesId = uniqueMatch(animal.species, options.species);
  if (!speciesId) return currentRules.map((rule) => ({ rule, priority: 0, uncertain: true }));
  const sex = options.sexes.find((value) => normalized(value) === normalized(animal.sex));
  return currentRules.flatMap((rule) => {
    if (!rule.speciesIds.includes(speciesId) || (rule.sexes.length && sex && !rule.sexes.includes(sex))) return [];
    const specificSex = rule.sexes.length > 0 && rule.sexes.length < options.sexes.length;
    return [{ rule, priority: Number(specificSex), uncertain: specificSex && !sex }];
  });
}

export function isRoutineMedication(medication, animal, selectedProcedures, options) {
  if (!medication.procedureIds?.some((id) => selectedProcedures.includes(id))) return false;
  return ruleCandidates(medication.rules, animal, options).length > 0;
}

// Fractions retain exact values through comparison, including non-terminating results and concentration conversions.
function fraction(decimal) {
  const [integer, fractional = ""] = decimal.split(".");
  return [BigInt(integer + fractional), 10n ** BigInt(fractional.length)];
}

const multiply = ([a, b], [c, d]) => [a * c, b * d];
const divide = ([a, b], [c, d]) => [a * d, b * c];
const compare = ([a, b], [c, d]) => a * d - b * c;

export function suggestAttendanceDose(medication, animal, weightInput, options) {
  const weight = attendanceWeight(weightInput);
  if (!weight || !medication) return null;
  const [best, next] = ruleCandidates(medication.rules, animal, options).sort((left, right) => right.priority - left.priority);
  const rule = best && !best.uncertain && best.priority !== next?.priority ? best.rule : null;
  if (!rule || !DOSE_UNITS.includes(rule.unit)) return null;
  const quantity = positiveMedicationDecimal(rule.referenceQuantity);
  const referenceWeight = positiveMedicationDecimal(rule.referenceWeightKg);
  const method = rule.method ?? DosageMethod.PROPORTIONAL;
  if (!quantity || !Object.values(DosageMethod).includes(method) || (method === DosageMethod.PROPORTIONAL && !referenceWeight)) return null;

  const dose = method === DosageMethod.FIXED ? fraction(quantity) : divide(multiply(fraction(weight), fraction(quantity)), fraction(referenceWeight));
  const { minimum, maximum, unit } = medication.limits;
  if (minimum || maximum) {
    let comparable = dose;
    if (unit !== rule.unit) {
      const concentration = positiveMedicationDecimal(medication.concentration);
      if (!concentration || !DOSE_UNITS.includes(unit)) return null;
      comparable = rule.unit === DoseUnit.MASS ? divide(dose, fraction(concentration)) : multiply(dose, fraction(concentration));
    }
    if ((minimum && compare(comparable, fraction(minimum)) < 0n) || (maximum && compare(comparable, fraction(maximum)) > 0n)) return null;
  }
  const [numerator, denominator] = dose;
  const precision = 1000000n;
  if ((numerator * precision) % denominator !== 0n) return null;
  const scaled = (numerator * precision / denominator).toString().padStart(7, "0");
  const result = positiveMedicationDecimal(`${scaled.slice(0, -6)}.${scaled.slice(-6)}`);
  return result ? { quantity: result, unit: rule.unit } : null;
}
