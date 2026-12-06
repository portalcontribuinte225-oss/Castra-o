import { Router } from "express";
import { createAccessRequest } from "../services/access-request-creation.js";
import { isUuid } from "../repositories/request-tracking.js";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { pool } from "../db/index.js";
import { auth, requireRole, requireWorkspaceMenu } from "../middleware/auth.js";
import { WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { isGlobalUser } from "../tenant.js";
import { logAudit, auditCtx, AUDIT_ACTIONS } from "../services/audit.js";
import { AccessRequestStatus, AccessRequesterDetails } from "../../../shared/access-request-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { appendAccessRequestHistory } from "../repositories/request-history.js";
import { notifyRequestChanges } from "../services/request-change-notifications.js";

const router = Router();

function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

function temporaryPassword() {
  return crypto.randomBytes(18).toString("base64url");
}

function accessRequestView(row) {
  const { id, protocol, status, email, phone, cep, address, neighborhood, city, state, history, requester_type: requesterType,
    organization_name: organizationName, organization_cnpj: organizationCnpj, responsible_name: responsibleName, responsible_cpf: responsibleCpf,
    address_number: addressNumber, municipality_id: municipalityId, assigned_sector: assignedSector, review_note: reviewNote,
    created_at: createdAt, reviewed_at: reviewedAt, created_user_id: createdUserId } = row;
  return { id, protocol, status, requesterType, requesterLabel: AccessRequesterDetails[requesterType].label, organizationName, organizationCnpj,
    responsibleName, responsibleCpf, email, phone, cep, address, addressNumber, neighborhood, city, state, municipalityId,
    assignedSector, reviewNote, history, createdAt, reviewedAt, createdUserId };
}

const internalOnly = [requireRole("admin_municipal", "analista", "servidor_publico"), requireWorkspaceMenu(WorkspaceMenu.ACCREDITATION)];

router.get("/", auth, internalOnly, async (req, res) => {
  try {
    const global = isGlobalUser(req.user);
    const municipalityId = global ? req.query.municipalityId : req.user.municipalityId;
    if ((!global && !municipalityId) || (municipalityId !== undefined && !isUuid(municipalityId))) {
      return res.status(400).json({ error: "Selecione um município válido." });
    }
    const query = municipalityId
      ? { text: "SELECT * FROM access_requests WHERE municipality_id = $1 ORDER BY created_at DESC, id DESC", values: [municipalityId] }
      : { text: "SELECT * FROM access_requests ORDER BY created_at DESC, id DESC", values: [] };
    const { rows } = await pool.query(query.text, query.values);
    res.set("Cache-Control", "no-store").json(rows.map(accessRequestView));
  } catch {
    res.status(500).json({ error: "Não foi possível consultar os credenciamentos." });
  }
});

router.post("/", async (req, res) => {
  try {
    const created = await createAccessRequest(req.body || {});
    res.status(201).json(created);
  } catch (error) {
    const status = error.status === 400 ? 400 : 500;
    res.status(status).json({ error: status === 400 ? error.message : "Não foi possível enviar o credenciamento." });
  }
});

router.patch("/:id/review", auth, internalOnly, async (req, res) => {
  const body = req.body || {};
  const status = body.status;
  const reviewNote = String(body.review_note || "").trim();

  if (![AccessRequestStatus.APPROVED, AccessRequestStatus.REJECTED].includes(status)) {
    return res.status(400).json({ error: "Decisao invalida para credenciamento." });
  }

  const client = await pool.connect();
  let previous;
  let saved;
  let password = "";
  try {
    await client.query("BEGIN");
    const scope = isGlobalUser(req.user) ? "" : " AND municipality_id = $2";
    const scopeValues = isGlobalUser(req.user) ? [req.params.id] : [req.params.id, req.user.municipalityId];
    const { rows: existingRows } = await client.query(`SELECT * FROM access_requests WHERE id = $1${scope} FOR UPDATE`, scopeValues);
    const accessRequest = existingRows[0];
    if (!accessRequest) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Solicitacao de credenciamento nao encontrada." });
    }

    previous = accessRequest;
    let createdUserId = accessRequest.created_user_id || null;

    if (status === AccessRequestStatus.APPROVED && !createdUserId) {
      const email = normalizeEmail(accessRequest.email);
      const { rows: existingUsers } = await client.query("SELECT id FROM users WHERE lower(email) = $1 FOR UPDATE", [email]);
      if (existingUsers.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "O e-mail não está disponível para este credenciamento. Use outro contato ou procure a administração." });
      }
      password = temporaryPassword();
      const hash = await bcrypt.hash(password, 10);
      const { rows: userRows } = await client.query(
        `INSERT INTO users (name, email, password, role, municipality_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (email) DO NOTHING
         RETURNING id`,
        [
          accessRequest.responsible_name,
          email,
          hash,
          AccessRequesterDetails[accessRequest.requester_type].role,
          accessRequest.municipality_id,
          req.user.id,
        ],
      );
      if (!userRows[0]) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "O e-mail não está disponível para este credenciamento." });
      }
      createdUserId = userRows[0].id;
    }

    const historyEntry = {
      status,
      notes: reviewNote || (status === AccessRequestStatus.APPROVED ? "Credenciamento aprovado." : "Credenciamento indeferido."),
      by: req.user.id,
      at: new Date(),
    };

    const { rows } = await client.query(
      `UPDATE access_requests
       SET status = $1,
           review_note = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           created_user_id = $4,
           history = history || $5::jsonb,
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [status, reviewNote, req.user.id, createdUserId, JSON.stringify([historyEntry]), req.params.id],
    );

    await logAudit(client, {
      ...auditCtx(req),
      municipalityId: accessRequest.municipality_id,
      action: AUDIT_ACTIONS.ACCESS_REQUEST_REVIEW,
      entityType: "access_request",
      entityId: req.params.id,
      changes: { status, reviewNote, createdUserId },
    });

    saved = rows[0];
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    return res.status(500).json({ error: "Não foi possível revisar o credenciamento." });
  } finally {
    client.release();
  }

  const rejected = status === AccessRequestStatus.REJECTED && previous.status !== AccessRequestStatus.REJECTED;
  const feedback = rejected && saved.email && saved.municipality_id ? await notifyRequestChanges({ status: RequestStatus.NEW }, {
    id: saved.id, municipality_id: saved.municipality_id, status: RequestStatus.REJECTED,
    tutor_name: saved.responsible_name, notification_request_type: "credenciamento",
    history: saved.history,
    workflow_data: {
      followUp: { enabled: true, email: saved.email },
      rejectionReason: typeof body.notice_reason === "string" ? body.notice_reason : "",
    },
  }, { appendHistory: appendAccessRequestHistory }) : {};
  res.set("Cache-Control", "no-store").json({ ...accessRequestView(saved), ...feedback, ...(password ? { credential: { temporaryPassword: password } } : {}) });
});

export default router;
