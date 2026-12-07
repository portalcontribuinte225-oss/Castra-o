import { Router } from "express";
import { pool } from "../db/index.js";
import { auth, optionalAuth, requireInternalUser, requireWorkspaceAction, requireWorkspaceMenu } from "../middleware/auth.js";
import { requireOperationalMunicipality } from "../middleware/operational-municipality.js";
import { isGlobalUser, isInternalUser, pickMunicipalityId, requireMunicipality } from "../tenant.js";
import { assertActiveMunicipality } from "../repositories/municipality-identity.js";
import { WorkspaceAction, WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { isAccreditedRole } from "../../../shared/access-request-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import { userHasWorkspaceAction, userHasWorkspaceMenu } from "../services/config-permission.js";
import { loadDocumentReviewSettings } from "../repositories/request-settings.js";
import { listRequestRows } from "../repositories/request-list.js";
import { listAttendancePrescriptionVisits, listClinicalWeighings } from "../repositories/clinical-visits.js";
import { updateRequest } from "../services/request-update.js";
import { createRequest } from "../services/request-creation.js";
import { notifyRequestRegistered } from "../services/notify-request-registered.js";
import { replaceRequestDocument } from "../services/documents/replace-request-document.js";
import { needsDocumentReviewSettings, withDocumentReviewState } from "../services/documents/document-review-state.js";
import { requestWeightMeasurements, visibleRequest } from "../services/request-visibility.js";
import { lockRequestForUpdate } from "../services/locked-request.js";
import { appendRequestHistory } from "../repositories/request-history.js";
import { isUuid } from "../repositories/request-tracking.js";
import { getRequestHistory } from "../services/request-history.js";
import { getQuickAttendanceOptions, handleProcedureAction } from "../services/procedure-actions/procedure-action-handler.js";

const router = Router();
const requireRequests = requireWorkspaceMenu(WorkspaceMenu.REQUESTS);
const requireRequestManagement = requireWorkspaceAction(WorkspaceAction.MANAGE_REQUESTS);
const requireRequestReader = (req, res, next) => isAccreditedRole(req.user.role) ? next() : requireRequests(req, res, next);
const requireRequestListScope = (req, res, next) => !isInternalUser(req.user)
  || (isGlobalUser(req.user) && req.query.view === "summary" && !Object.hasOwn(req.query, "municipalityId"))
  ? next() : requireOperationalMunicipality(req, res, next);

router.get("/", auth, requireRequestListScope, async (req, res) => {
  const summary = req.query.view === "summary";
  if (summary && !isInternalUser(req.user)) return res.status(403).json({ error: "Consulta restrita à equipe de atendimento." });
  try {
    const municipalityId = req.operationalMunicipalityId;
    const views = summary ? [WorkspaceMenu.DASHBOARD, WorkspaceMenu.SCHEDULE, WorkspaceMenu.REPORTS] : [WorkspaceMenu.REQUESTS];
    if (summary && municipalityId) views.push(WorkspaceMenu.REQUESTS);
    if (isInternalUser(req.user) && !(await userHasWorkspaceMenu(req.user, municipalityId, views))) {
      return res.status(403).json({ error: "Sem permissão para consultar estas solicitações." });
    }
    const rows = await listRequestRows(pool, req.user, { summary, municipalityId });
    const reception = !summary || await userHasWorkspaceMenu(req.user, municipalityId, WorkspaceMenu.REQUESTS);
    const dashboard = summary && await userHasWorkspaceMenu(req.user, municipalityId, WorkspaceMenu.DASHBOARD);
    const clinicalWeights = dashboard ? await listClinicalWeighings(pool, rows) : undefined;
    const visible = rows.map((row) => ({
      ...visibleRequest(row, req.user, { reception }),
      ...(dashboard ? { weightMeasurements: requestWeightMeasurements(row, clinicalWeights.get(row.id)) } : {}),
    }));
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

router.get("/quick-attendance/options", auth, requireInternalUser, requireOperationalMunicipality, getQuickAttendanceOptions);
router.get("/quick-attendance/prescriptions", auth, requireInternalUser, requireOperationalMunicipality,
  requireWorkspaceAction(WorkspaceAction.ISSUE_PRESCRIPTIONS), async (req, res) => {
    const date = scheduleDate(req.query.date);
    if (!date) return res.status(400).json({ error: "Informe uma data válida." });
    try {
      const visits = await listAttendancePrescriptionVisits(pool, req.operationalMunicipalityId, date);
      res.set("Cache-Control", "no-store").json(visits);
    } catch {
      res.status(500).json({ error: "Não foi possível carregar os atendimentos registrados." });
    }
  });
router.get("/:id/history", auth, requireRequestReader, requireOperationalMunicipality, getRequestHistory);

router.get("/:id", auth, requireRequestReader, requireOperationalMunicipality, async (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) return res.status(404).json({ error: "Processo não encontrado." });
  try {
    const owner = isAccreditedRole(req.user.role) ? [req.user.id] : [];
    const { rows } = await pool.query(
      `SELECT * FROM requests WHERE id = $1 AND municipality_id = $2${owner.length ? " AND tutor_id = $3" : ""}`, [id, req.operationalMunicipalityId, ...owner],
    );
    if (!rows[0]) return res.status(404).json({ error: "Processo não encontrado." });
    const request = visibleRequest(rows[0], req.user);
    const catalogs = await loadDocumentReviewSettings(needsDocumentReviewSettings(request) ? [request.municipality_id] : []);
    res.set("Cache-Control", "no-store").json(withDocumentReviewState(request, catalogs.get(request.municipality_id)));
  } catch {
    res.status(500).json({ error: "Não foi possível carregar o processo." });
  }
});

router.post("/:id/documents/:attachmentId/replacement", auth, async (req, res) => {
  try {
    if (isInternalUser(req.user) && !(await userHasWorkspaceAction(req.user, pickMunicipalityId(req), WorkspaceAction.MANAGE_REQUESTS))) {
      return res.status(403).json({ error: "Sem permissão para gerenciar solicitações." });
    }
    const result = await replaceRequestDocument(req.params.id, req.params.attachmentId, req.body, req.user);
    res.set("Cache-Control", "no-store").json(result);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível enviar o documento corrigido." });
  }
});

router.post("/", optionalAuth, async (req, res) => {
  const municipalityId = requireMunicipality(req, res);
  if (!municipalityId) return;
  let client;
  let committed = false;
  let released = false;
  try {
    if (req.user && isInternalUser(req.user)) {
      await assertActiveMunicipality(municipalityId);
      if (!(await userHasWorkspaceAction(req.user, municipalityId, WorkspaceAction.MANAGE_REQUESTS))) {
        return res.status(403).json({ error: "Sem permissão para criar solicitações internas." });
      }
    }
    client = await pool.connect();
    await client.query("BEGIN");
    const request = await createRequest(client, { body: req.body || {}, user: req.user, municipalityId });
    await client.query("COMMIT");
    committed = true;
    client.release();
    released = true;
    res.set("Cache-Control", "no-store");
    res.status(201).json({ request });
    // After the answer, so the notice never delays the request nor undoes it.
    notifyRequestRegistered(request, { appendHistory: appendRequestHistory }).catch(() => {});
  } catch (err) {
    if (client && !committed) await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível salvar a solicitação." });
  } finally {
    if (client && !released) client.release();
  }
});

router.patch("/:id", auth, requireRequestManagement, requireOperationalMunicipality, async (req, res) => {
  try {
    res.json(await updateRequest(req.params.id, req.body || {}, req.user, req.operationalMunicipalityId));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível atualizar a solicitação." });
  }
});

router.post("/:id/procedures/action", auth, requireInternalUser, requireOperationalMunicipality, handleProcedureAction);

router.delete("/:id", auth, requireRequestManagement, requireOperationalMunicipality, async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const municipalityId = req.operationalMunicipalityId;
    const request = await lockRequestForUpdate(client, { id: req.params.id, municipalityId });
    if (request) {
      await client.query("DELETE FROM requests WHERE id = $1 AND municipality_id = $2", [request.id, municipalityId]);
    }
    await client.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível remover a solicitação." });
  } finally { client?.release(); }
});

export default router;
