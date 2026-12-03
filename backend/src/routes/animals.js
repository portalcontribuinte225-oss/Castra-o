import { Router } from "express";
import { firstNonEmptyValue } from "../first-non-empty-value.js";
import { normalizeChip } from "../services/registered-animals/animal-data.js";
import { pool } from "../db/index.js";
import { auth } from "../middleware/auth.js";
import { normalizeCpf, isValidCpf } from "../utils.js";
import { isInternalUser, pickMunicipalityId } from "../tenant.js";
import { visibleRequest } from "../services/request-visibility.js";
import { mine, fromRequest, requestContext, documentContent, confirmMicrochip, animalEndpoint } from "../services/registered-animals/animal-handlers.js";
import { lockMunicipalSchedule } from "../services/schedule/schedule-lock.js";
import { insertRequestCreatedNotification } from "../repositories/staff-notifications.js";
import { nextDocumentNumber } from "../repositories/document-numbers.js";
import { DocumentSequence } from "../../../shared/document-number-contract.js";
import { RequestTag } from "../../../shared/request-contract.js";
import { animalHistory, downloadHistoryDocument, recordClinicalVisit, searchClinicalAnimals } from "../services/registered-animals/animal-history-handlers.js";
import { AnimalRecordType } from "../../../shared/animal-history-contract.js";

const router = Router();
router.get("/mine", auth, animalEndpoint(mine));
router.post("/search", auth, animalEndpoint(searchClinicalAnimals));
router.get("/:id/history", auth, animalEndpoint(animalHistory));
router.get("/:id/history/documents/:requestId/:attachmentId", auth, animalEndpoint(downloadHistoryDocument));
router.post("/:id/clinical-visits", auth, animalEndpoint(recordClinicalVisit));
router.post("/from-request", auth, animalEndpoint(fromRequest));
router.get("/:id/request-context", auth, animalEndpoint(requestContext));
router.get("/:id/documents/:sourceRequestId/:attachmentId", auth, animalEndpoint(documentContent));
router.post("/:id/confirm-microchip", auth, animalEndpoint(confirmMicrochip));

const ANIMAL_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireAnimalContext(req, res, next) {
  if (!pickMunicipalityId(req)) return res.status(400).json({ error: "Município obrigatório para esta operação." });
  next();
}

function publicAnimal(row) {
  if (!row) return null;
  return {
    id: row.id,
    microchip: row.microchip,
    name: row.name,
    species: row.species,
    sex: row.sex,
    size: row.size,
    breed: row.breed,
    color: row.color,
    status: row.status,
  };
}


async function fetchAnimalById(client, id, municipalityId) {
  const { rows } = await client.query(
    "SELECT a.* FROM animals a WHERE a.id = $1 AND EXISTS (SELECT 1 FROM animal_records ar WHERE ar.animal_id = a.id AND ar.municipality_id = $2)",
    [id, municipalityId],
  );
  return rows[0] || null;
}

async function fetchAnimalByMicrochip(client, microchip, municipalityId) {
  const { rows } = await client.query(
    "SELECT a.* FROM animals a WHERE a.microchip = $1 AND EXISTS (SELECT 1 FROM animal_records ar WHERE ar.animal_id = a.id AND ar.municipality_id = $2)",
    [microchip, municipalityId],
  );
  return rows[0] || null;
}

function requestOwnerScope(req, alias, parameter) {
  if (isInternalUser(req.user)) return { sql: "", values: [] };
  return { sql: ` AND ${alias}.tutor_id = $${parameter}`, values: [req.user.id] };
}

// A microchip or an animal id from the client is only a lookup key, never proof of ownership.
function readAnimalSelector(body = {}) {
  if (body.animalId !== undefined) {
    return ANIMAL_ID_PATTERN.test(String(body.animalId)) ? { animalId: String(body.animalId) } : { error: "Animal invalido." };
  }
  const microchip = normalizeChip(body.microchip);
  return microchip.length >= 4 && microchip.length <= 32 ? { microchip } : { error: "Microchip invalido." };
}

async function isUserAuthorizedForAnimal(client, user, animal, municipalityId) {
  if (isInternalUser(user)) {
    const { rows: recordRows } = await client.query(
      "SELECT 1 FROM animal_records WHERE animal_id = $1 AND municipality_id = $2 LIMIT 1",
      [animal.id, municipalityId],
    );
    return recordRows.length > 0;
  }

  const { rows } = await client.query(
    `SELECT 1
     FROM animal_tutors at
     JOIN users u ON u.id = at.user_id
     WHERE at.animal_id = $1
       AND at.active = TRUE
       AND at.user_id = $2 AND u.municipality_id = $3
     LIMIT 1`,
    [animal.id, user.id, municipalityId],
  );
  return Boolean(rows[0]);
}

async function fetchActiveTutor(client, animalId, req) {
  const owner = isInternalUser(req.user) ? { sql: "", values: [] } : { sql: " AND at.user_id = $3", values: [req.user.id] };
  const { rows } = await client.query(
    `SELECT at.* FROM animal_tutors at
     WHERE at.animal_id=$1 AND at.municipality_id=$2 AND at.active=TRUE${owner.sql}
     ORDER BY at.started_at DESC NULLS LAST,at.created_at DESC NULLS LAST,at.id DESC LIMIT 1`,
    [animalId, pickMunicipalityId(req), ...owner.values],
  );
  return rows[0] || null;
}

async function buildAnimalHistory(client, animal, req) {
  const recordOwner = requestOwnerScope(req, "r", 3);
  const { rows: records } = await client.query(
    `SELECT id, request_id, record_type, title, notes, data, occurred_at, created_at
     FROM animal_records ar
     WHERE animal_id = $1 AND municipality_id = $2 AND record_type <> $${3 + recordOwner.values.length}
       ${recordOwner.sql ? `AND EXISTS (SELECT 1 FROM requests r WHERE r.id = ar.request_id${recordOwner.sql})` : ""}
     ORDER BY occurred_at DESC, created_at DESC`,
    [animal.id, pickMunicipalityId(req), ...recordOwner.values, AnimalRecordType.CLINICAL_VISIT],
  );

  const requestOwner = requestOwnerScope(req, "r", 4);
  const { rows: requests } = await client.query(
    `SELECT id, protocol, request_type, status, notes, death_date, death_cause,
            tutor_name, tutor_email, cpf, phone, address, neighborhood, city, state, cep,
            animal_name, animal_microchip, species, size, animals, municipality, municipality_id,
            target_tutor_name, target_tutor_cpf, schedule_date, schedule_location_name,
            schedule_address, schedule_address_url, schedule_municipality,
            responsible_unit, veterinarian, workflow_data, history, documents,
            signed_at, created_at, updated_at
     FROM requests r
     WHERE (r.animal_id = $1
        OR regexp_replace(upper(COALESCE(r.animal_microchip, '')), '[^A-Z0-9]', '', 'g') = $2
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(r.animals, '[]'::jsonb)) elem
          WHERE regexp_replace(upper(COALESCE(elem->>'microchip', '')), '[^A-Z0-9]', '', 'g') = $2
        )) AND r.municipality_id = $3${requestOwner.sql}
     ORDER BY created_at DESC`,
    [animal.id, animal.microchip, pickMunicipalityId(req), ...requestOwner.values],
  );

  const recordEntries = records.map((record) => ({
    source: "animal_records",
    type: record.record_type,
    title: record.title,
    notes: record.notes,
    data: record.data || {},
    request_id: record.request_id,
    occurred_at: record.occurred_at || record.created_at,
  }));

  const requestEntries = requests.map((storedRequest) => {
    const request = visibleRequest(storedRequest, req.user);
    const workflow = request.workflow_data || {};
    return {
      source: "requests",
      type: request.request_type || "SOLICITACAO",
      title: request.protocol ? `Solicitacao ${request.protocol}` : "Solicitacao",
      status: request.status,
      notes: request.notes,
      request_id: request.id,
      protocol: request.protocol,
      data: {
        registration: {
          protocol: request.protocol,
          request_type: request.request_type,
          status: request.status,
          tutor_name: request.tutor_name,
          tutor_email: request.tutor_email,
          cpf: request.cpf,
          phone: request.phone,
          address: request.address,
          neighborhood: request.neighborhood,
          city: request.city,
          state: request.state,
          cep: request.cep,
          animal_name: request.animal_name,
          animal_microchip: request.animal_microchip,
          species: request.species,
          size: request.size,
          animals: request.animals || [],
          municipality: request.municipality,
          municipality_id: request.municipality_id,
          schedule_date: request.schedule_date,
          schedule_location_name: request.schedule_location_name,
          schedule_address: request.schedule_address,
          schedule_address_url: request.schedule_address_url,
          schedule_municipality: request.schedule_municipality,
          responsible_unit: request.responsible_unit,
          veterinarian: request.veterinarian,
          notes: request.notes,
          documents: request.documents || [],
          signed_at: request.signed_at,
          created_at: request.created_at,
          updated_at: request.updated_at,
          workflow_data: workflow,
        },
        workflow_data: workflow,
        history: request.history || [],
        schedule_date: request.schedule_date,
        schedule_location_name: request.schedule_location_name,
        schedule_address: request.schedule_address,
        responsible_unit: request.responsible_unit,
        veterinarian: request.veterinarian,
        death_date: request.death_date,
        death_cause: request.death_cause,
        target_tutor_name: request.target_tutor_name,
        target_tutor_cpf: request.target_tutor_cpf,
      },
      occurred_at: request.created_at || request.updated_at,
    };
  });

  return [...recordEntries, ...requestEntries].sort(
    (a, b) => new Date(b.occurred_at || 0).getTime() - new Date(a.occurred_at || 0).getTime(),
  );
}

router.post("/lookup", auth, requireAnimalContext, async (req, res) => {
  const microchip = normalizeChip(req.body?.microchip);
  if (microchip.length < 4 || microchip.length > 32) {
    return res.status(400).json({ error: "Microchip invalido." });
  }

  const client = await pool.connect();
  try {
    const animal = await fetchAnimalByMicrochip(client, microchip, pickMunicipalityId(req));
    if (!animal || !await isUserAuthorizedForAnimal(client, req.user, animal, pickMunicipalityId(req))) {
      return res.status(404).json({ error: "Animal não encontrado ou consulta não autorizada." });
    }
    res.json({ found: true, animal: publicAnimal(animal) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

router.post("/consult", auth, requireAnimalContext, async (req, res) => {
  const selector = readAnimalSelector(req.body);
  if (selector.error) return res.status(400).json({ error: selector.error });

  const client = await pool.connect();
  try {
    const animal = selector.animalId
      ? await fetchAnimalById(client, selector.animalId, pickMunicipalityId(req))
      : await fetchAnimalByMicrochip(client, selector.microchip, pickMunicipalityId(req));
    if (!animal) return res.status(404).json({ error: "Animal nao encontrado." });

    const authorized = await isUserAuthorizedForAnimal(client, req.user, animal, pickMunicipalityId(req));
    if (!authorized) return res.status(403).json({ error: "Consulta nao autorizada para este animal." });

    const tutor = await fetchActiveTutor(client, animal.id, req);
    const history = await buildAnimalHistory(client, animal, req);
    res.json({
      animal,
      tutor,
      history,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

router.post("/:id/death", auth, requireAnimalContext, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await lockMunicipalSchedule(client, pickMunicipalityId(req));
    const animal = await fetchAnimalById(client, req.params.id, pickMunicipalityId(req));
    if (!animal) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Animal nao encontrado." });
    }

    const authorized = await isUserAuthorizedForAnimal(client, req.user, animal, pickMunicipalityId(req));
    if (!authorized) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "Solicitacao nao autorizada para este animal." });
    }

    const tutor = await fetchActiveTutor(client, animal.id, req);
    const cpf = firstNonEmptyValue(tutor?.cpf, req.user?.cpf);
    const deathDate = firstNonEmptyValue(req.body?.death_date, req.body?.deathDate);
    const deathCause = firstNonEmptyValue(req.body?.death_cause, req.body?.deathCause);
    if (!deathDate || !String(deathCause || "").trim()) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Data e causa do obito sao obrigatorias." });
    }
    const notes = req.body?.notes || null;
    const workflowData = {
      animal_request_type: "death",
      death_date: deathDate || null,
      death_cause: deathCause || null,
    };

    const municipalityId = pickMunicipalityId(req);
    if (!municipalityId) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Municipio obrigatorio para esta operacao." });
    }
    const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });

    const { rows } = await client.query(
      `INSERT INTO requests (
        tutor_id, protocol, tutor_name, tutor_email, cpf, phone,
        address, neighborhood, city, state, cep, animal_id, animal_microchip,
        animal_name, species, size, animals, request_type, notes, status,
        death_date, death_cause, tags, workflow_data, municipality_id
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14, $15, $16, $17::jsonb,
        'ANIMAL_OBITO', $18, 'NOVA', $19, $20, $21::jsonb, $22::jsonb, $23
      )
      RETURNING *`,
      [
        req.user && !isInternalUser(req.user) ? req.user.id : tutor?.user_id || null,
        protocol,
        firstNonEmptyValue(req.body?.tutor_name, req.body?.tutorName, tutor?.tutor_name),
        firstNonEmptyValue(req.body?.tutor_email, req.body?.tutorEmail, tutor?.tutor_email),
        cpf,
        firstNonEmptyValue(req.body?.phone, tutor?.phone),
        firstNonEmptyValue(req.body?.address, tutor?.address),
        firstNonEmptyValue(req.body?.neighborhood, tutor?.neighborhood),
        firstNonEmptyValue(req.body?.city, tutor?.city),
        firstNonEmptyValue(req.body?.state, tutor?.state),
        firstNonEmptyValue(req.body?.cep, tutor?.cep),
        animal.id,
        animal.microchip,
        animal.name,
        animal.species,
        animal.size,
        JSON.stringify([{ id: animal.id, microchip: animal.microchip, name: animal.name, species: animal.species, size: animal.size }]),
        notes,
        deathDate || null,
        deathCause || null,
        JSON.stringify([RequestTag.MICROCHIP, RequestTag.DEATH]),
        JSON.stringify(workflowData),
        municipalityId,
      ],
    );

    await client.query(
      `INSERT INTO animal_records (animal_id, request_id, municipality_id, record_type, title, notes, data, created_by)
       VALUES ($1, $2, $3, 'SOLICITACAO_OBITO', 'Solicitacao de obito aberta', $4, $5::jsonb, $6)`,
      [
        animal.id,
        rows[0].id,
        municipalityId,
        notes,
        JSON.stringify({ protocol, death_date: deathDate || null, death_cause: deathCause || null }),
        req.user?.id || null,
      ],
    );

    await insertRequestCreatedNotification(client, rows[0]);
    await client.query("COMMIT");
    res.status(201).json(rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível registrar a solicitação de óbito." });
  } finally {
    client.release();
  }
});

router.post("/:id/transfer", auth, requireAnimalContext, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await lockMunicipalSchedule(client, pickMunicipalityId(req));
    const animal = await fetchAnimalById(client, req.params.id, pickMunicipalityId(req));
    if (!animal) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Animal nao encontrado." });
    }

    const authorized = await isUserAuthorizedForAnimal(client, req.user, animal, pickMunicipalityId(req));
    if (!authorized) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "Solicitacao nao autorizada para este animal." });
    }

    const tutor = await fetchActiveTutor(client, animal.id, req);
    const targetCpf = normalizeCpf(firstNonEmptyValue(req.body?.target_tutor_cpf, req.body?.targetTutorCpf, req.body?.newTutorCpf));
    const targetName = firstNonEmptyValue(req.body?.target_tutor_name, req.body?.targetTutorName, req.body?.newTutorName);
    if (!targetName || !isValidCpf(targetCpf)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Nome e CPF do novo tutor sao obrigatorios." });
    }

    const cpf = firstNonEmptyValue(tutor?.cpf, req.user?.cpf);
    const notes = req.body?.notes || null;
    const target = {
      name: targetName,
      email: firstNonEmptyValue(req.body?.target_tutor_email, req.body?.targetTutorEmail, req.body?.newTutorEmail),
      cpf: targetCpf,
      phone: firstNonEmptyValue(req.body?.target_tutor_phone, req.body?.targetTutorPhone, req.body?.newTutorPhone),
      address: firstNonEmptyValue(req.body?.target_tutor_address, req.body?.targetTutorAddress, req.body?.newTutorAddress),
      neighborhood: firstNonEmptyValue(req.body?.target_tutor_neighborhood, req.body?.targetTutorNeighborhood, req.body?.newTutorNeighborhood),
      city: firstNonEmptyValue(req.body?.target_tutor_city, req.body?.targetTutorCity, req.body?.newTutorCity),
      state: firstNonEmptyValue(req.body?.target_tutor_state, req.body?.targetTutorState, req.body?.newTutorState),
      cep: firstNonEmptyValue(req.body?.target_tutor_cep, req.body?.targetTutorCep, req.body?.newTutorCep),
    };
    const workflowData = { animal_request_type: "transfer", target_tutor: target };
    const municipalityId = pickMunicipalityId(req);
    if (!municipalityId) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Municipio obrigatorio para esta operacao." });
    }
    const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });

    const { rows } = await client.query(
      `INSERT INTO requests (
        tutor_id, protocol, tutor_name, tutor_email, cpf, phone,
        address, neighborhood, city, state, cep, animal_id, animal_microchip,
        animal_name, species, size, animals, request_type, notes, status,
        target_tutor_name, target_tutor_email, target_tutor_cpf, target_tutor_phone,
        target_tutor_address, target_tutor_neighborhood, target_tutor_city,
        target_tutor_state, target_tutor_cep, tags, workflow_data, municipality_id
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, $14, $15, $16, $17::jsonb,
        'TROCA_TUTOR', $18, 'NOVA', $19, $20, $21, $22,
        $23, $24, $25, $26, $27, $28::jsonb, $29::jsonb, $30
      )
      RETURNING *`,
      [
        req.user && !isInternalUser(req.user) ? req.user.id : tutor?.user_id || null,
        protocol,
        firstNonEmptyValue(req.body?.tutor_name, req.body?.tutorName, tutor?.tutor_name),
        firstNonEmptyValue(req.body?.tutor_email, req.body?.tutorEmail, tutor?.tutor_email),
        cpf,
        firstNonEmptyValue(req.body?.phone, tutor?.phone),
        firstNonEmptyValue(req.body?.address, tutor?.address),
        firstNonEmptyValue(req.body?.neighborhood, tutor?.neighborhood),
        firstNonEmptyValue(req.body?.city, tutor?.city),
        firstNonEmptyValue(req.body?.state, tutor?.state),
        firstNonEmptyValue(req.body?.cep, tutor?.cep),
        animal.id,
        animal.microchip,
        animal.name,
        animal.species,
        animal.size,
        JSON.stringify([{ id: animal.id, microchip: animal.microchip, name: animal.name, species: animal.species, size: animal.size }]),
        notes,
        target.name,
        target.email,
        target.cpf,
        target.phone,
        target.address,
        target.neighborhood,
        target.city,
        target.state,
        target.cep,
        JSON.stringify([RequestTag.MICROCHIP, RequestTag.TRANSFER]),
        JSON.stringify(workflowData),
        municipalityId,
      ],
    );

    await client.query(
      `INSERT INTO animal_records (animal_id, request_id, municipality_id, record_type, title, notes, data, created_by)
       VALUES ($1, $2, $3, 'SOLICITACAO_TROCA_TUTOR', 'Solicitacao de troca de tutor aberta', $4, $5::jsonb, $6)`,
      [
        animal.id,
        rows[0].id,
        municipalityId,
        notes,
        JSON.stringify({ protocol, target_tutor: target }),
        req.user?.id || null,
      ],
    );

    await insertRequestCreatedNotification(client, rows[0]);
    await client.query("COMMIT");
    res.status(201).json(rows[0]);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível registrar a solicitação de transferência." });
  } finally {
    client.release();
  }
});

export default router;
