import { pool } from "../../db/index.js";
import { LIST_PAGE_SIZES, DEFAULT_LIST_PAGE_SIZE } from "../../../../shared/list-page-contract.js";
import { MicrochipStatus } from "../../../../shared/animal-contract.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { assertActiveMunicipality } from "../../repositories/municipality-identity.js";
import { loadDocumentReviewSettings } from "../../repositories/request-settings.js";
import { historyDocument, historyEntries, historyMedications, historyRequests, historyTutors, listMunicipalAnimals } from "../../repositories/animal-history.js";
import { pickMunicipalityId } from "../../tenant.js";
import { userHasWorkspaceMenu } from "../config-permission.js";
import { WorkspaceMenu } from "../../../../shared/config-permission-contract.js";
import { AuthAudience } from "../../../../shared/auth-contract.js";
import { authError } from "../auth/auth-security.js";
import { decodeDocumentContent } from "../documents/document-content.js";
import { documentsVisibleToUser, PHOTO_DEFINITION } from "../documents/document-policy.js";
import { animalView, normalizeChip, validUuid } from "./animal-data.js";
import { animalRequestFacts } from "./animal-history.js";

function municipalityFor(req) {
  const municipalityId = pickMunicipalityId(req);
  if (!validUuid(municipalityId)) throw authError(400, "Selecione um município.");
  return municipalityId;
}

async function animalAudience(req, { staffOnly = false } = {}) {
  const municipalityId = municipalityFor(req);
  if (!staffOnly && req.user.role === AuthAudience.TUTOR) return { municipalityId, userId: req.user.id, internal: false };
  if (!(await userHasWorkspaceMenu(req.user, municipalityId, WorkspaceMenu.ANIMALS))) {
    throw authError(403, "Acesso ao registro de animais não autorizado.");
  }
  await assertActiveMunicipality(municipalityId);
  return { municipalityId, internal: true };
}

function historyCursor(cursor) {
  if (cursor === undefined || cursor === "") return null;
  if (typeof cursor !== "string" || cursor.length > 250 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw authError(400, "Página do histórico inválida.");
  }
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (typeof value.at === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(value.at)
      && Number.isFinite(Date.parse(value.at.replace(/([+-]\d{2})$/, "$1:00")))
      && typeof value.id === "string" && /^(?:record|request):/.test(value.id) && validUuid(value.id.split(":")[1])) {
      return JSON.stringify({ at: value.at, id: value.id });
    }
  } catch {
    // Invalid cursor data is reported as an input error below.
  }
  throw authError(400, "Página do histórico inválida.");
}

function tutorOf(row) {
  if (!row) return null;
  const { id, tutor_name, tutor_email, cpf, phone, address, neighborhood, city, state, cep, active, started_at, ended_at } = row;
  return { id, name: tutor_name, email: tutor_email, cpfEnding: String(cpf || "").slice(-2), phone, address, neighborhood, city, state, cep,
    active, startedAt: started_at, endedAt: ended_at };
}

export async function searchClinicalAnimals(req, res) {
  const { municipalityId } = await animalAudience(req, { staffOnly: true });
  const { query = "", filters = {}, page = 1, pageSize = DEFAULT_LIST_PAGE_SIZE } = req.body || {};
  const options = { species: null, microchip: Object.values(MicrochipStatus), tutor: Object.values(AnimalTutorship) };
  if (typeof query !== "string" || query.length > 140 || !Number.isInteger(page) || page < 1 || page > 2147483647
    || !LIST_PAGE_SIZES.includes(pageSize) || !filters || typeof filters !== "object" || Array.isArray(filters)
    || Object.entries(filters).some(([key, values]) => !Object.hasOwn(options, key) || !Array.isArray(values) || values.length > 100
      || values.some((value) => typeof value !== "string" || !value.trim() || value.length > 120 || (options[key] && !options[key].includes(value))))) {
    throw authError(400, "Revise os filtros dos animais.");
  }
  const term = query.trim();
  const cpf = /^[\d.\s-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  const selected = Object.fromEntries(Object.keys(options).map((key) => [key, [...new Set(filters[key] || [])]]));
  const result = await listMunicipalAnimals(pool, {
    municipalityId, query: term, chip: normalizeChip(term), cpf: cpf.length === 11 ? cpf : "", filters: selected, page, pageSize,
  });
  res.set("Cache-Control", "no-store").json({
    ...result, pageSize,
    items: result.items.map((row) => ({ ...animalView(row), tutorName: row.tutor_name || "", cpf: row.cpf || "", entryProtocol: row.entry_protocol || "" })),
  });
}

export async function animalHistory(req, res) {
  const audience = await animalAudience(req);
  const id = req.params.id;
  const before = historyCursor(req.query.cursor);
  const scope = { id, ...audience };
  const row = await findOwnedAnimal(pool, scope);
  const { events, next } = await historyEntries(pool, { ...scope, before, limit: 20 });
  const nextCursor = next ? Buffer.from(JSON.stringify({ at: next.cursor_at, id: next.id })).toString("base64url") : null;
  const history = events.map(({ id, type, title, notes, protocol, status, request_id, occurred_at, author, adoption_id, clinical }) => ({
    id, type, title, notes, protocol, status, request_id, occurred_at, author,
    ...(adoption_id ? { adoption_id } : {}), ...(clinical ? { clinical } : {}),
  }));
  res.set("Cache-Control", "no-store");
  if (before) return res.json({ history, nextCursor });
  const [tutors, requests, settings, medications] = await Promise.all([
    historyTutors(pool, scope), historyRequests(pool, scope), loadDocumentReviewSettings([audience.municipalityId]),
    audience.internal ? historyMedications(pool, scope) : [],
  ]);
  const facts = animalRequestFacts(requests, id, req.user, new Date(), settings.get(audience.municipalityId)?.requestTypes);
  res.json({
    animal: animalView(row), tutor: tutorOf(tutors.find((tutor) => tutor.active)),
    formerTutors: audience.internal ? tutors.filter((tutor) => !tutor.active).map(tutorOf) : [],
    ...facts, medications, history, nextCursor,
  });
}

export async function downloadHistoryDocument(req, res) {
  const audience = await animalAudience(req);
  const { id, requestId, attachmentId } = req.params;
  if (!validUuid(requestId) || typeof attachmentId !== "string" || attachmentId.length > 120) {
    throw authError(400, "Documento inválido.");
  }
  const scope = { id, ...audience };
  await findOwnedAnimal(pool, scope);
  const document = await historyDocument(pool, { ...scope, requestId, attachmentId });
  if (!document || !documentsVisibleToUser([document], req.user)?.length) throw authError(404, "Documento indisponível.");
  const content = decodeDocumentContent(document, { accept: [...PHOTO_DEFINITION.accept, "application/pdf"], maxSizeMb: 12 });
  res.set("Cache-Control", "no-store").set("X-Content-Type-Options", "nosniff")
    .set("Content-Disposition", "attachment").type(content.contentType).send(content.bytes);
}
