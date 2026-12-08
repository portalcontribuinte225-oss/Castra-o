import { isValidCpfDigits } from "../../shared/cpf-contract.js";
import { hasPhoneDigitCount } from "../../shared/phone-contract.js";

export function normalizeCpf(cpf = "") {
  return String(cpf || "").replace(/\D/g, "");
}

export function isValidCpf(value = "") {
  return isValidCpfDigits(normalizeCpf(value));
}

export function isValidPhone(value = "") {
  return hasPhoneDigitCount(normalizeCpf(value));
}
