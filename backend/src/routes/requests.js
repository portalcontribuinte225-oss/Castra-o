import { Router } from "express";
import { pool } from "../db/index.js";
import { auth, optionalAuth, requireInternalUser } from "../middleware/auth.js";
import { isGlobalUser, isInternalUser, requireMunicipality } from "../tenant.js";
import { loadDocumentReviewSettings } from "../repositories/request-settings.js";
import { listRequestRows } from "../repositories/request-list.js";
import { updateRequest } from "../services/request-update.js";
import { createRequest } from "../services/request-creation.js";
import { notifyRequestRegistered } from "../services/notify-request-registered.js";
import { replaceRequestDocument } from "../services/documents/replace-request-document.js";
import { needsDocumentReviewSettings, withDocumentReviewState } from "../services/documents/document-review-state.js";
import { visibleRequest } from "../services/request-visibility.js";
import { lockRequestForUpdate } from "../services/locked-request.js";
import { appendRequestHistory } from "../repositories/request-history.js";
import { isUuid } from "../repositories/request-tracking.js";
import { getRequestHistory } from "../services/request-history.js";
import { handleProcedureAction } from "../services/procedure-actions/procedure-action-handler.js";
import { isRetiredRequest } from "../../../shared/request-contract.js";

const router = Router();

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
  const municipalityId = requireMunicipality(req, res);
  if (!municipalityId) return;
  let client;
  let committed = false;
  let released = false;
  try {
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
