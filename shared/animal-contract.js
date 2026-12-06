export const AnimalStatus = Object.freeze({ ACTIVE: "ATIVO", DECEASED: "OBITO" });
export const MicrochipStatus = Object.freeze({ CONFIRMED: "confirmed", DECLARED: "declared", ABSENT: "absent" });
export const ANIMAL_SEX_OPTIONS = Object.freeze(["Macho", "Fêmea"]);
export const MicrochipDeclaration = Object.freeze({ YES: "Sim", NO: "Nao" });
export const MIN_MICROCHIP_LENGTH = 4;
export const MAX_MICROCHIP_LENGTH = 32;
export const MICROCHIP_FORMAT_MESSAGE = `Informe um número de microchip com ${MIN_MICROCHIP_LENGTH} a ${MAX_MICROCHIP_LENGTH} letras ou números.`;

export const normalizeChip = (value) => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

export function isValidMicrochip(value) {
  return typeof value === "string" && value.length >= MIN_MICROCHIP_LENGTH && value.length <= MAX_MICROCHIP_LENGTH && /^[A-Z0-9]+$/i.test(value);
}
