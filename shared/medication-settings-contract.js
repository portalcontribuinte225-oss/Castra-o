export const MEDICATION_SETTINGS_CONFIG_KEY = "castragestao:medications";

export const DoseUnit = Object.freeze({ MASS: "mg", VOLUME: "mL" });
export const DOSE_UNITS = Object.freeze(Object.values(DoseUnit));
export const DosageMethod = Object.freeze({ PROPORTIONAL: "proportional", FIXED: "fixed" });
export const MEDICATION_NAME_MAX_LENGTH = 120;
export const MEDICATION_DECIMAL_MAX_LENGTH = 32;
export const MAX_MEDICATION_RULES = 100;

export function hasLegacyMedicationBreedRestriction(rule) {
  return Array.isArray(rule?.breedIds) && rule.breedIds.length > 0;
}

export function positiveMedicationDecimal(value) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  if (text.length > MEDICATION_DECIMAL_MAX_LENGTH || !/^\d+(?:[,.]\d+)?$/.test(text)) return "";
  const [whole, fraction = ""] = text.split(/[,.]/);
  const integer = whole.replace(/^0+(?=\d)/, "");
  const decimal = fraction.replace(/0+$/, "");
  return decimal ? `${integer}.${decimal}` : integer === "0" ? "" : integer;
}
