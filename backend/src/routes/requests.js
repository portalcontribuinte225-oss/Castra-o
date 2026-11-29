import { Router } from "express";
import crypto from "crypto";
import { pool } from "../db/index.js";
import { auth, optionalAuth, requireInternalUser } from "../middleware/auth.js";
import { isGlobalUser, isInternalUser, requireMunicipality } from "../tenant.js";
import { loadRequestSettings, loadDocumentReviewSettings } from "../repositories/request-settings.js";
import { listRequestRows } from "../repositories/request-list.js";
import { prepareRequestSubmission } from "../services/request-submission.js";
import { parseRequestWorkflow } from "../services/request-input.js";
import { updateRequest } from "../services/request-update.js";
import { notifyRequestRegistered } from "../services/notify-request-registered.js";
import { resolveRequestTutor } from "../services/auth/request-tutor.js";
import { validateRequestAnimalLink } from "../services/request-animal-link.js";
import { prepareRegisteredRequest, registerRequestAnimals } from "../services/registered-animals/registered-request.js";
import { prepareRequestDocuments, assertMaterializedRequestSize } from "../services/documents/request-documents.js";
import { replaceRequestDocument } from "../services/documents/replace-request-document.js";
import { needsDocumentReviewSettings, withDocumentReviewState } from "../services/documents/document-review-state.js";
import { visibleRequest } from "../services/request-visibility.js";
import { lockMunicipalSchedule } from "../services/schedule/schedule-lock.js";
import { lockRequestForUpdate } from "../services/locked-request.js";
import { appendRequestHistory } from "../repositories/request-history.js";
import { isUuid } from "../repositories/request-tracking.js";
import { getRequestHistory } from "../services/request-history.js";
import { insertRequestCreatedNotification } from "../repositories/staff-notifications.js";
import { REQUESTED_SCHEDULE_KEY, scheduleFromRequest } from "../../../shared/request-procedure-contract.js";
import { handleProcedureAction } from "../services/procedure-actions/procedure-action-handler.js";
import { stripSuppliedProcedures } from "../services/procedure-actions/procedure-request-state.js";
import { reserveRequestSchedule } from "../services/schedule/schedule-booking.js";
import { nextDocumentNumber } from "../repositories/document-numbers.js";
import { DocumentSequence } from "../../../shared/document-number-contract.js";
import { isProcedureRequest, isRetiredRequest, RequestOrigin, RequestStatus } from "../../../shared/request-contract.js";

const router = Router();

function pick(...values) {
  return values.find((value) => value !== undefined);
}

router.get("/", auth, async (req, res) => {
  const summary = req.query.view === "summary";
  if (summary && !isInternalUser(req.user)) return res.status(403).json({ error: "Consulta restrita à equipe de atendimento." });
  try {
    const rows = await listRequestRows(pool, req.user, { summary });
    const visible = rows.filter((row) => !isRetiredRequest(row)).map((row) => visibleRequest(row, req.user));
    const catalogs = await loadDocumentReviewSettings(visible.filter(needsDocumentReviewSettings).map((row) => row.municipality_id));
    res.set("Cache-Control", "no-store").json(visible.map((request) => {
      const result = withDocumentReviewState(request, catalogs.get(request.municipality_id), { verifyContent: !summary });
      if (!summary) return result;
      const { documents: _documents, ...summaryRow } = result;
      return summaryRow;
    }));
  } catch {
    res.status(500).json({ error: "Não foi possível carregar as solicitações." });
  }
});

router.get("/:id/history", auth, requireInternalUser, getRequestHistory);

router.get("/:id", auth, requireInternalUser, async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) return res.status(404).json({ error: "Processo não encontrado." });
  try {
    const scope = isGlobalUser(req.user) ? [] : [req.user.municipalityId];
    const { rows } = await pool.query(
      `SELECT * FROM requests WHERE id = $1${scope.length ? " AND municipality_id = $2" : ""}`, [id, ...scope],
    );
    if (!rows[0] || isRetiredRequest(rows[0])) return res.status(404).json({ error: "Processo não encontrado." });
    const request = visibleRequest(rows[0], req.user);
    const catalogs = await loadDocumentReviewSettings(needsDocumentReviewSettings(request) ? [request.municipality_id] : []);
    res.set("Cache-Control", "no-store").json(withDocumentReviewState(request, catalogs.get(request.municipality_id)));
  } catch {
    res.status(500).json({ error: "Não foi possível carregar o processo." });
  }
});

router.post("/:id/documents/:attachmentId/replacement", auth, async (req, res) => {
  try {
    const result = await replaceRequestDocument(req.params.id, req.params.attachmentId, req.body, req.user);
    res.set("Cache-Control", "no-store").json(result);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível enviar o documento corrigido." });
  }
});

router.post("/", optionalAuth, async (req, res) => {
  let body = req.body || {};
  const municipalityId = requireMunicipality(req, res);
  if (!municipalityId) return;
  let client;
  let committed = false;
  let released = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await lockMunicipalSchedule(client, municipalityId);
    const settings = await loadRequestSettings(municipalityId, client);
    body = await prepareRegisteredRequest(client, { body, user: req.user, municipalityId });
    const { cpf, workflow: submittedWorkflow, requestType, animals: procedureAnimals, internal } = prepareRequestSubmission({
      body, user: req.user, municipalityId,
      workflow: parseRequestWorkflow(body.workflow_data || body.workflowData), settings,
    });
    // The request type is derived from the procedures of the animals.
    body = { ...body, request_type: requestType, animals: procedureAnimals };
    await validateRequestAnimalLink(client, { body, user: req.user, municipalityId });
    body = await reserveRequestSchedule(client, { body: { ...body, status: RequestStatus.NEW, workflow_data: submittedWorkflow }, municipalityId, user: req.user });
    const workflow = body.workflow_data;
    // No account is made here: the tutor creates the password on the first access, with a code sent to the request's contact.
    const tutorId = await resolveRequestTutor(client, { cpf, municipalityId, user: req.user });
    const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });
    const requestId = crypto.randomUUID();
    const animals = stripSuppliedProcedures(body.animals);
    const firstAnimal = animals[0] || {};
    const scheduleDate = pick(body.schedule_date, body.preferredSchedule, body.appointment);
    if (isProcedureRequest(requestType)) {
      workflow.procedureScheduleDates = scheduleDate ? [scheduleDate] : [];
      workflow[REQUESTED_SCHEDULE_KEY] = scheduleDate ? scheduleFromRequest(body) : null;
    }

    const { rows } = await client.query(
      `INSERT INTO requests (
        tutor_id,
        protocol,
        tutor_name,
        tutor_email,
        cpf,
        phone,
        address,
        neighborhood,
        city,
        state,
        cep,
        animal_name,
        species,
        size,
        animal_id,
        animal_microchip,
        animals,
        request_type,
        municipality,
        municipality_id,
        notes,
        status,
        schedule_date,
        schedule_location_name,
        schedule_address,
        schedule_address_url,
        schedule_municipality,
        responsible_unit,
        veterinarian,
        signed_at,
        documents,
        tags,
        workflow_data,
        latitude,
        longitude,
        origin,
        is_confidential,
        id
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb,
        $18, $19, $20, $21, 'NOVA', $22, $23, $24, $25,
        $26, $27, $28, $29, $30::jsonb, $31::jsonb, $32::jsonb,
        $33, $34, $35, $36, $37
      )
      RETURNING *`,
      [
        tutorId,
        protocol,
        pick(body.tutor_name, body.tutorName, body.tutor),
        pick(body.tutor_email, body.tutorEmail, body.email),
        cpf,
        body.phone,
        body.address,
        body.neighborhood,
        body.city,
        body.state,
        body.cep,
        pick(body.animal_name, body.animalName, firstAnimal.name),
        pick(body.species, firstAnimal.species),
        pick(body.size, firstAnimal.size),
        pick(body.animal_id, body.animalId, firstAnimal.id) || null,
        pick(body.animal_microchip, body.animalMicrochip, firstAnimal.microchip) || null,
        JSON.stringify(animals),
        requestType,
        pick(body.municipality, body.scheduleMunicipality),
        municipalityId,
        body.notes,
        scheduleDate,
        pick(body.schedule_location_name, body.scheduleLocationName),
        pick(body.schedule_address, body.scheduleAddress),
        pick(body.schedule_address_url, body.scheduleAddressUrl),
        pick(body.schedule_municipality, body.scheduleMunicipality),
        pick(body.responsible_unit, body.responsibleUnit),
        body.veterinarian,
        // The electronic acceptance is the moment the server received the declaration accepted on the web; nothing else sets it.
        !internal && isProcedureRequest(requestType) && body.declarationAccepted === true ? new Date() : null,
        JSON.stringify([]),
        JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
        JSON.stringify(workflow),
        pick(body.latitude, body.lat) || null,
        pick(body.longitude, body.lng) || null,
        internal ? RequestOrigin.INTERNAL : RequestOrigin.PUBLIC,
        Boolean(body.is_confidential || body.isConfidential),
        requestId,
      ]
    );

    rows[0] = await registerRequestAnimals(client, { body, request: rows[0], user: req.user, tutorId, municipalityId, requestTypes: settings.requestTypes });
    rows[0].documents = await prepareRequestDocuments(client, {
      body, user: req.user, tutorId, municipalityId, settings, requestId,
      animalIds: (rows[0].animals || []).map((animal) => animal.id).filter(Boolean),
    });
    assertMaterializedRequestSize(rows[0]);
    await client.query("UPDATE requests SET documents = $1::jsonb WHERE id = $2 AND municipality_id = $3", [JSON.stringify(rows[0].documents), requestId, municipalityId]);
    await insertRequestCreatedNotification(client, rows[0]);

    await client.query("COMMIT");
    committed = true;
    client.release();
    released = true;
    res.set("Cache-Control", "no-store");
    res.status(201).json({ request: rows[0] });
    // After the answer, so the notice never delays the request nor undoes it.
    notifyRequestRegistered(rows[0], { appendHistory: appendRequestHistory }).catch(() => {});
  } catch (err) {
    if (client && !committed) await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível salvar a solicitação." });
  } finally {
    if (client && !released) client.release();
  }
});

router.patch("/:id", auth, requireInternalUser, async (req, res) => {
  try {
    res.json(await updateRequest(req.params.id, req.body || {}, req.user));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível atualizar a solicitação." });
  }
});

router.post("/:id/procedures/action", auth, handleProcedureAction);

router.delete("/:id", auth, async (req, res) => {
  if (!isInternalUser(req.user)) return res.status(403).json({ error: "Operação restrita à equipe de atendimento." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const scope = isGlobalUser(req.user) ? "" : " AND municipality_id = $2";
    const values = isGlobalUser(req.user) ? [req.params.id] : [req.params.id, req.user.municipalityId];
    const request = await lockRequestForUpdate(client, { id: req.params.id, user: req.user });
    if (request) {
      await client.query(`DELETE FROM requests WHERE id = $1${scope}`, values);
    }
    await client.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível remover a solicitação." });
  } finally { client?.release(); }
});

export default router;
