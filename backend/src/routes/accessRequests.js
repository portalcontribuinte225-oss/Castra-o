import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { pool } from "../db/index.js";
import { auth, requireRole } from "../middleware/auth.js";
import { isGlobalUser, pickMunicipalityId } from "../tenant.js";
import { logAudit, auditCtx, AUDIT_ACTIONS } from "../services/audit.js";
import { isValidCpfOrCnpj, isValidPhone } from "../utils.js";
import { accessRequestAddressIssues, normalizeAccessRequestAddress } from "../../../shared/access-request-address-contract.js";
import { AccessRequestStatus, accessRequestStatusOf } from "../../../shared/access-request-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { appendAccessRequestHistory } from "../repositories/request-history.js";
import { notifyRequestChanges } from "../services/request-change-notifications.js";

const router = Router();

const REQUESTER_TYPES = new Set(["ONG", "PROTETOR"]);

const roleByType = {
  ONG: "ong",
  PROTETOR: "protetor",
};

const sectorByType = {
  ONG: "ONGs",
  PROTETOR: "Protetores",
};

function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

function normalizeType(value = "") {
  const type = String(value).trim().toUpperCase();
  if (["ONGS", "ORGANIZACAO", "ORGANIZACAO_NAO_GOVERNAMENTAL"].includes(type)) return "ONG";
  if (["PROTETOR_ANIMAIS", "PROTETOR_INDEPENDENTE"].includes(type)) return "PROTETOR";
  return type;
}

function temporaryPassword() {
  return crypto.randomBytes(18).toString("base64url");
}

function publicAccessRequest(row = {}) {
  if (!row) return row;
  const { temporary_password, credential, ...safe } = row;
  return { ...safe, status: accessRequestStatusOf(safe.status) };
}

const internalOnly = requireRole("admin_municipal", "analista", "servidor_publico");

router.get("/", auth, internalOnly, async (req, res) => {
  try {
    const query = isGlobalUser(req.user)
      ? { text: "SELECT * FROM access_requests ORDER BY created_at DESC", values: [] }
      : { text: "SELECT * FROM access_requests WHERE municipality_id = $1 ORDER BY created_at DESC", values: [req.user.municipalityId] };
    const { rows } = await pool.query(query.text, query.values);
    res.json(rows.map(publicAccessRequest));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  const body = req.body || {};
  const requesterType = normalizeType(body.requester_type || body.requesterType);
  const responsibleName = String(body.responsible_name || body.responsibleName || "").trim();
  const email = normalizeEmail(body.email);
  const assignedSector = String(body.assigned_sector || body.assignedSector || sectorByType[requesterType] || "").trim();
  const municipalityId = pickMunicipalityId(req);
  const phone = String(body.phone || "").trim();
  const document = String(body.document || "").trim();
  const isNumericDocument = /^[0-9.\-/\s]+$/.test(document);
  const addressInput = { cep: body.cep, number: body.address_number, state: body.state, address: body.address, neighborhood: body.neighborhood, city: body.city };
  const addressIssue = Object.values(accessRequestAddressIssues(addressInput)).find(Boolean);
  const location = normalizeAccessRequestAddress(addressInput);

  if (!REQUESTER_TYPES.has(requesterType)) return res.status(400).json({ error: "Tipo de solicitante invalido." });
  if (!responsibleName) return res.status(400).json({ error: "Nome do responsavel e obrigatorio." });
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Informe um e-mail válido." });
  if (!municipalityId) return res.status(400).json({ error: "Municipio obrigatorio para esta operacao." });
  if (phone && !isValidPhone(phone)) return res.status(400).json({ error: "Telefone invalido." });
  if (document && isNumericDocument && !isValidCpfOrCnpj(document)) return res.status(400).json({ error: "CPF ou CNPJ invalido." });
  if (addressIssue) return res.status(400).json({ error: addressIssue });

  try {
    const { rows } = await pool.query(
      `INSERT INTO access_requests (
        requester_type,
        organization_name,
        responsible_name,
        email,
        phone,
        document,
        cep,
        address,
        address_number,
        neighborhood,
        city,
        state,
        municipality_id,
        intended_use,
        assigned_sector,
        history
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb)
      RETURNING *`,
      [
        requesterType,
        String(body.organization_name || body.organizationName || "").trim(),
        responsibleName,
        email,
        phone,
        document,
        location.cep,
        location.address,
        location.number,
        location.neighborhood,
        location.city,
        location.state,
        municipalityId,
        String(body.intended_use || body.intendedUse || "").trim(),
        assignedSector,
        JSON.stringify([{ status: "PENDENTE", notes: "Solicitacao enviada para credenciamento.", at: new Date() }]),
      ],
    );
    res.status(201).json(publicAccessRequest(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch("/:id/review", auth, internalOnly, async (req, res) => {
  const body = req.body || {};
  const status = accessRequestStatusOf(String(body.status || "").trim().toUpperCase());
  const reviewNote = String(body.review_note || body.reviewNote || "").trim();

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
          roleByType[accessRequest.requester_type] || "protetor",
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

  const rejected = status === AccessRequestStatus.REJECTED && accessRequestStatusOf(previous.status) !== AccessRequestStatus.REJECTED;
  const feedback = rejected && saved.email && saved.municipality_id ? await notifyRequestChanges({ status: RequestStatus.NEW }, {
    id: saved.id, municipality_id: saved.municipality_id, status: RequestStatus.REJECTED,
    tutor_name: saved.responsible_name, notification_request_type: "credenciamento",
    history: saved.history,
    workflow_data: {
      followUp: { enabled: true, email: saved.email },
      rejectionReason: typeof body.notice_reason === "string" ? body.notice_reason : "",
    },
  }, { appendHistory: appendAccessRequestHistory }) : {};
  res.set("Cache-Control", "no-store").json({ ...publicAccessRequest(saved), ...feedback, ...(password ? { credential: { temporaryPassword: password } } : {}) });
});

export default router;
