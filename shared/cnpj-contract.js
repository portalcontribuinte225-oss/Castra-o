export function normalizeCnpj(value = "") {
  return value.trim().replace(/[./\s-]/g, "").replace(/[a-z]/g, (letter) => letter.toUpperCase());
}

function checkDigit(cnpj, length) {
  let sum = 0;
  for (let index = 0; index < length; index += 1) {
    const weight = ((length - index - 1) % 8) + 2;
    sum += (cnpj.charCodeAt(index) - 48) * weight;
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

export function isValidCnpj(value = "") {
  const cnpj = normalizeCnpj(value);
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
  return checkDigit(cnpj, 12) === Number(cnpj[12]) && checkDigit(cnpj, 13) === Number(cnpj[13]);
}

export function formatCnpj(value = "") {
  return normalizeCnpj(value)
    .slice(0, 14)
    .replace(/([A-Z0-9]{2})([A-Z0-9])/, "$1.$2")
    .replace(/([A-Z0-9]{3})([A-Z0-9])/, "$1.$2")
    .replace(/([A-Z0-9]{3})([A-Z0-9])/, "$1/$2")
    .replace(/([A-Z0-9]{4})([A-Z0-9]{1,2})$/, "$1-$2");
}
