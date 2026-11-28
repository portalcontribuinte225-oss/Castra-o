export function normalizeCpf(cpf = "") {
  return String(cpf || "").replace(/\D/g, "");
}

export function isValidCpf(value = "") {
  const digits = normalizeCpf(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const calcCheckDigit = (length) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(digits[i]) * (length + 1 - i);
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  return calcCheckDigit(9) === Number(digits[9]) && calcCheckDigit(10) === Number(digits[10]);
}

export function isValidPhone(value = "") {
  const digits = normalizeCpf(value);
  return digits.length === 10 || digits.length === 11;
}
