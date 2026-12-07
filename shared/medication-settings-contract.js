export const MEDICATION_SETTINGS_CONFIG_KEY = "castragestao:medications";

export const DoseUnit = Object.freeze({ MASS: "mg", VOLUME: "mL" });
export const DOSE_UNITS = Object.freeze(Object.values(DoseUnit));
export const DosePerKgUnit = Object.freeze({ MASS: "mg/kg", ACTIVITY: "UI/kg", VOLUME: "mL/kg" });
export const ConcentrationUnit = Object.freeze({ MASS: "mg/mL", ACTIVITY: "UI/mL" });
export const DOSE_CONCENTRATION_UNIT = Object.freeze({
  [DosePerKgUnit.MASS]: ConcentrationUnit.MASS,
  [DosePerKgUnit.ACTIVITY]: ConcentrationUnit.ACTIVITY,
  [DosePerKgUnit.VOLUME]: "",
});
export const DosageMethod = Object.freeze({ PROPORTIONAL: "proportional", FIXED: "fixed" });
export const MEDICATION_NAME_MAX_LENGTH = 120;
export const MEDICATION_DECIMAL_MAX_LENGTH = 32;
export const MAX_MEDICATION_RULES = 100;

export function hasWeightRange(rule) {
  return Boolean(rule?.minimumWeightKg && rule?.maximumWeightKg);
}

export function nonNegativeMedicationDecimal(value) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (text.length > MEDICATION_DECIMAL_MAX_LENGTH || !/^\d+(?:[,.]\d+)?$/.test(text)) return "";
  const [whole, fraction = ""] = text.split(/[,.]/);
  const integer = whole.replace(/^0+(?=\d)/, "");
  const decimal = fraction.replace(/0+$/, "");
  return decimal ? `${integer}.${decimal}` : integer;
}

export function positiveMedicationDecimal(value) {
  const decimal = nonNegativeMedicationDecimal(value);
  return decimal === "0" ? "" : decimal;
}
