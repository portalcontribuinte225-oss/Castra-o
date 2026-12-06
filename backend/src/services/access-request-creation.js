import { isValidCpf, isValidPhone, normalizeCpf } from "../utils.js";
import { isValidCnpj, normalizeCnpj } from "../../../shared/cnpj-contract.js";
import { accessRequestAddressIssues, normalizeAccessRequestAddress } from "../../../shared/access-request-address-contract.js";
import { AccessRequestStatus, AccessRequesterDetails, AccessRequesterType } from "../../../shared/access-request-contract.js";
import { DocumentSequence } from "../../../shared/document-number-contract.js";
import { nextDocumentNumber } from "../repositories/document-numbers.js";
import { assertActiveMunicipality } from "../repositories/municipality-identity.js";
import { withAuthTransaction } from "../repositories/auth-users.js";
import { httpError } from "./http-error.js";

const requestFields = new Set(["requester_type", "organization_name", "organization_cnpj", "responsible_name", "responsible_cpf",
  "email", "phone", "cep", "address", "address_number", "neighborhood", "city", "state", "municipality_id"]);

export async function createAccessRequest(body) {
  if (Object.keys(body).some((key) => !requestFields.has(key))) throw httpError(400, "Revise os dados do credenciamento.");
  const type = body.requester_type;
  if (!Object.hasOwn(AccessRequesterDetails, type)) throw httpError(400, "Escolha o tipo de solicitante.");
  const isOng = type === AccessRequesterType.ONG;
  const responsibleName = String(body.responsible_name || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const cpf = body.responsible_cpf ?? "";
  const cnpj = isOng ? body.organization_cnpj ?? "" : "";
  const address = { cep: body.cep, number: body.address_number, state: body.state, address: body.address, neighborhood: body.neighborhood, city: body.city };
  const addressIssue = Object.values(accessRequestAddressIssues(address)).find(Boolean);
  if (!responsibleName) throw httpError(400, "Nome do responsável é obrigatório.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, "Informe um e-mail válido.");
  if (phone && !isValidPhone(phone)) throw httpError(400, "Informe um telefone válido.");
  if (typeof cpf !== "string" || (cpf.trim() && (!/^[\d.\s-]+$/.test(cpf) || !isValidCpf(cpf)))) throw httpError(400, "Informe um CPF válido.");
  if (typeof cnpj !== "string" || (cnpj.trim() && !isValidCnpj(cnpj))) throw httpError(400, "Informe um CNPJ válido.");
  if (addressIssue) throw httpError(400, addressIssue);
  const location = normalizeAccessRequestAddress(address);

  return withAuthTransaction(async (client) => {
    const { id: municipalityId } = await assertActiveMunicipality(body.municipality_id, client);
    const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });
    const history = [{ status: AccessRequestStatus.PENDING, notes: "Solicitação enviada para credenciamento.", at: new Date() }];
    const { rows } = await client.query(
      `INSERT INTO access_requests (requester_type, organization_name, responsible_name, responsible_cpf, organization_cnpj,
        email, phone, cep, address, address_number, neighborhood, city, state, municipality_id, protocol, assigned_sector, history)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb)
       RETURNING id, status, protocol`,
      [type, isOng ? String(body.organization_name || "").trim() : null, responsibleName, normalizeCpf(cpf) || null,
        normalizeCnpj(cnpj) || null, email, phone, location.cep, location.address, location.number,
        location.neighborhood, location.city, location.state, municipalityId, protocol, AccessRequesterDetails[type].sector, JSON.stringify(history)],
    );
    const { id, status } = rows[0];
    return { id, status, protocol };
  });
}
