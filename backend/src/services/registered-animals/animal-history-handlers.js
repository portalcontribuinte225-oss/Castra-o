import { pool } from "../../db/index.js";
import { withAuthTransaction } from "../../repositories/auth-users.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { loadDocumentReviewSettings } from "../../repositories/request-settings.js";
import { historyDocument, historyEntries, historyMedications, historyRequests, historyTutors, listMunicipalAnimals } from "../../repositories/animal-history.js";
import { isInternalUser, pickMunicipalityId } from "../../tenant.js";
import { clinicalRecordAccess } from "../config-permission.js";
import { AuthAudience } from "../../../../shared/auth-contract.js";
import { AnimalRecordType } from "../../../../shared/animal-history-contract.js";
import { authError } from "../auth/auth-security.js";
import { decodeDocumentContent } from "../documents/document-content.js";
import { documentsVisibleToUser, PHOTO_DEFINITION } from "../documents/document-policy.js";
import { animalView, normalizeChip, validUuid } from "./animal-data.js";
import { animalRequestFacts } from "./animal-history.js";
import { clinicalVisitInput } from "./clinical-visit.js";

function municipalityFor(req) {
  const municipalityId = pickMunicipalityId(req);
  if (!validUuid(municipalityId)) throw authError(400, "Selecione um município.");
  return municipalityId;
}

async function animalAudience(req, { staffOnly = false, write = false } = {}) {
  const municipalityId = municipalityFor(req);
  if (!staffOnly && req.user.role === AuthAudience.TUTOR) return { municipalityId, userId: req.user.id, internal: false };
  if (!isInternalUser(req.user)) throw authError(403, "Acesso ao prontuário não autorizado.");
  const access = await clinicalRecordAccess(req.user, municipalityId);
  if (!access.read || (write && !access.write)) throw authError(403, "Acesso ao prontuário não autorizado.");
  return { municipalityId, internal: true, canWrite: access.write };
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
  const { query = "", microchip = "", cursor = "" } = req.body || {};
  if (typeof query !== "string" || query.length > 140 || !["", "confirmed", "unconfirmed"].includes(microchip)
    || (cursor !== "" && !validUuid(cursor))) throw authError(400, "Revise os filtros dos animais.");
  const term = query.trim();
  const cpf = /^[\d.\s-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  const result = await listMunicipalAnimals(pool, {
    municipalityId, query: term, chip: normalizeChip(term), cpf: cpf.length === 11 ? cpf : "", microchip, cursor, limit: 25,
  });
  res.set("Cache-Control", "no-store").json({
    animals: result.rows.map((row) => ({ ...animalView(row), tutorName: row.tutor_name || "", cpf: row.cpf || "" })),
    nextCursor: result.nextCursor,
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
    ...facts, medications, history, nextCursor, canWrite: Boolean(audience.canWrite),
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

export async function recordClinicalVisit(req, res) {
  const audience = await animalAudience(req, { staffOnly: true, write: true });
  const visit = clinicalVisitInput(req.body);
  const { municipalityId } = audience;
  const { id } = req.params;
  const professionalName = req.authUser?.name;
  const professionalRegistry = req.authUser?.professional_registry;
  if (!professionalRegistry || !professionalName) throw authError(409, "Cadastre seu CRMV para registrar um atendimento.");
  const eventId = req.body?.visitId;
  if (!validUuid(eventId)) throw authError(400, "Identificador do atendimento inválido.");
  await withAuthTransaction(async (client) => {
    await findOwnedAnimal(client, { id, ...audience, lock: true });
    const result = await client.query(`INSERT INTO animal_records
      (id,animal_id,municipality_id,record_type,title,data,created_by)
      VALUES ($1,$2,$3,$4,'Atendimento clínico',$5::jsonb,$6)
      ON CONFLICT (id) DO NOTHING RETURNING id`,
    [eventId, id, municipalityId, AnimalRecordType.CLINICAL_VISIT,
      JSON.stringify({ ...visit, professionalName, professionalRegistry }), req.user.id]);
    if (!result.rows.length) {
      const previous = await client.query(`SELECT id FROM animal_records
        WHERE id=$1 AND animal_id=$2 AND municipality_id=$3 AND record_type=$4 AND created_by=$5`,
      [eventId, id, municipalityId, AnimalRecordType.CLINICAL_VISIT, req.user.id]);
      if (!previous.rows.length) throw authError(409, "Identificador do atendimento indisponível.");
    }
  });
  res.set("Cache-Control", "no-store").status(201).json({ id: eventId });
}
