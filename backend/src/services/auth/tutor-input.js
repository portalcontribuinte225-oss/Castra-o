import { TUTOR_ADDRESS_FIELDS } from "../../../../shared/tutor-address.js";
import { normalizeAuthEmail, normalizeAuthPhone } from "./auth-contacts.js";
import { authError } from "./auth-security.js";

export const TUTOR_EDITABLE_FIELDS = Object.freeze(["name", "email", "phone", ...TUTOR_ADDRESS_FIELDS]);

export function readTutorContactChanges(changes) {
  const contacts = {};
  if (changes.email !== undefined) {
    contacts.email = normalizeAuthEmail(changes.email);
    if (changes.email.trim() && !contacts.email) throw authError(400, "Informe um e-mail válido.");
  }
  if (changes.phone !== undefined) {
    contacts.phone = normalizeAuthPhone(changes.phone);
    if (changes.phone.trim() && !contacts.phone) throw authError(400, "Informe um telefone válido, com DDD.");
  }
  return contacts;
}

function cleanText(value, limit, label) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > limit) throw authError(400, `${label} deve ter no máximo ${limit} caracteres.`);
  return text;
}

export function readTutorDetails(body) {
  const name = cleanText(body.name, 160, "Nome");
  if (name && name.length < 2) throw authError(400, "Informe o nome do tutor.");
  const state = cleanText(body.state, 2, "UF").toUpperCase();
  if (state && !/^[A-Z]{2}$/.test(state)) throw authError(400, "Informe a UF com duas letras.");
  const cep = typeof body.cep === "string" ? body.cep.replace(/\D/g, "") : "";
  if (cep && cep.length !== 8) throw authError(400, "Informe um CEP com 8 dígitos.");
  return { name, state, cep, address: cleanText(body.address, 200, "Endereço"),
    neighborhood: cleanText(body.neighborhood, 120, "Bairro"), city: cleanText(body.city, 120, "Cidade") };
}
