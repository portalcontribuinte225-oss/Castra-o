export const TUTOR_ADDRESS_FIELDS = Object.freeze(["address", "neighborhood", "city", "state", "cep"]);

const addressParts = (address) => String(address || "").split(",").map((part) => part.trim()).filter(Boolean);
const comparable = (value) => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

export function addressWithNumber(address, number) {
  const parts = addressParts(address);
  const legacyNumber = String(number || "").trim();
  if (legacyNumber && !parts.includes(legacyNumber)) parts.push(legacyNumber);
  return parts.join(", ");
}

export function tutorStreetAddress(source) {
  const parts = addressParts(source.address);
  const cep = String(source.cep || "").replace(/\D/g, "");
  const fields = [source.neighborhood, source.city, source.state, cep, cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")]
    .filter(Boolean).map(comparable);
  while (parts.length > 1 && fields.includes(comparable(parts[parts.length - 1]))) parts.pop();
  return addressWithNumber(parts.join(", "), source.number || (source.workflowData || source.workflow_data)?.number);
}

export function tutorAddressOf(source = {}) {
  return { address: tutorStreetAddress(source), neighborhood: source.neighborhood || "",
    city: source.city || "", state: source.state || "", cep: source.cep || "" };
}
