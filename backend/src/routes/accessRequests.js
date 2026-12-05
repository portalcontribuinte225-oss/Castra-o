import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { pool } from "../db/index.js";
import { auth, requireRole, requireWorkspaceMenu } from "../middleware/auth.js";
import { WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { isGlobalUser, pickMunicipalityId } from "../tenant.js";
import { logAudit, auditCtx, AUDIT_ACTIONS } from "../services/audit.js";
import { isValidCpf, isValidPhone, normalizeCpf } from "../utils.js";
import { isValidCnpj, normalizeCnpj } from "../../../shared/cnpj-contract.js";
import { accessRequestAddressIssues, normalizeAccessRequestAddress } from "../../../shared/access-request-address-contract.js";
import { AccessRequestStatus, AccessRequesterDetails, AccessRequesterType } from "../../../shared/access-request-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { appendAccessRequestHistory } from "../repositories/request-history.js";
import { notifyRequestChanges } from "../services/request-change-notifications.js";
import { assertActiveMunicipality } from "../repositories/municipality-identity.js";

const router = Router();

function normalizeEmail(value = "") {
  return String(value).trim().toLowerCase();
}

function normalizeType(value = "") {
  const type = String(value).trim().toUpperCase();
  if (["ONGS", "ORGANIZACAO", "ORGANIZACAO_NAO_GOVERNAMENTAL"].includes(type)) return AccessRequesterType.ONG;
  if (["PROTETOR_ANIMAIS", "PROTETOR_INDEPENDENTE"].includes(type)) return AccessRequesterType.PROTECTOR;
  return type;
}

function temporaryPassword() {
  return crypto.randomBytes(18).toString("base64url");
}

function accessRequestStatusOf(status) {
  return status === "RECUSADO" ? AccessRequestStatus.REJECTED : status;
}

function publicAccessRequest(row = {}) {
  if (!row) return row;
  const { temporary_password, credential, ...safe } = row;
  return { ...safe, status: accessRequestStatusOf(safe.status) };
}

const internalOnly = [requireRole("admin_municipal", "analista", "servidor_publico"), requireWorkspaceMenu(WorkspaceMenu.ACCREDITATION)];

router.get("/", auth, internalOnly, async (req, res) => {
  try {
    const query = isGlobalUser(req.user)
      ? { text: "SELECT * FROM access_requests ORDER BY created_at DESC", values: [] }
      : { text: "SELECT * FROM access_requests WHERE municipality_id = $1 ORDER BY created_at DESC", values: [req.user.municipalityId] };
    const { rows } = await pool.query(query.text, query.values);
    res.set("Cache-Control", "no-store").json(rows.map(publicAccessRequest));
  } catch {
    res.status(500).json({ error: "Não foi possível consultar os credenciamentos." });
  }
});

router.post("/", async (req, res) => {
  const body = req.body || {};
  const requesterType = normalizeType(body.requester_type || body.requesterType);
  if (!Object.hasOwn(AccessRequesterDetails, requesterType)) return res.status(400).json({ error: "Escolha o tipo de solicitante." });

  const isOng = requesterType === AccessRequesterType.ONG;
  const responsibleName = String(body.responsible_name || body.responsibleName || "").trim();
  const email = normalizeEmail(body.email);
  const assignedSector = String(body.assigned_sector || body.assignedSector || AccessRequesterDetails[requesterType].sector).trim();
  const municipalityId = pickMunicipalityId(req);
  const phone = String(body.phone || "").trim();
  const cpf = body.responsible_cpf ?? "";
  const cnpj = isOng ? body.organization_cnpj ?? "" : "";
  const addressInput = { cep: body.cep, number: body.address_number, state: body.state, address: body.address, neighborhood: body.neighborhood, city: body.city };
  const addressIssue = Object.values(accessRequestAddressIssues(addressInput)).find(Boolean);
  const location = normalizeAccessRequestAddress(addressInput);

  if (!responsibleName) return res.status(400).json({ error: "Nome do responsavel e obrigatorio." });
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Informe um e-mail válido." });
  if (!municipalityId) return res.status(400).json({ error: "Municipio obrigatorio para esta operacao." });
  if (phone && !isValidPhone(phone)) return res.status(400).json({ error: "Telefone invalido." });
  if (typeof cpf !== "string" || (cpf.trim() && (!/^[\d.\s-]+$/.test(cpf) || !isValidCpf(cpf)))) {
    return res.status(400).json({ error: "Informe um CPF válido." });
  }
  if (typeof cnpj !== "string" || (cnpj.trim() && !isValidCnpj(cnpj))) {
    return res.status(400).json({ error: "Informe um CNPJ válido." });
  }
  if (addressIssue) return res.status(400).json({ error: addressIssue });

  try {
    const municipality = await assertActiveMunicipality(municipalityId);
    const { rows } = await pool.query(
      `INSERT INTO access_requests (
        requester_type,
        organization_name,
        responsible_name,
        responsible_cpf,
        organization_cnpj,
        email,
        phone,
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
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17::jsonb)
      RETURNING id, status`,
      [
        requesterType,
        isOng ? String(body.organization_name || body.organizationName || "").trim() : null,
        responsibleName,
        normalizeCpf(cpf) || null,
        normalizeCnpj(cnpj) || null,
        email,
        phone,
        location.cep,
        location.address,
        location.number,
        location.neighborhood,
        location.city,
        location.state,
        municipality.id,
        String(body.intended_use || body.intendedUse || "").trim(),
        assignedSector,
        JSON.stringify([{ status: "PENDENTE", notes: "Solicitacao enviada para credenciamento.", at: new Date() }]),
      ],
    );
    const { id, status } = rows[0];
    res.status(201).json({ id, status });
  } catch (err) {
    const invalidMunicipality = err.status === 400;
    res.status(invalidMunicipality ? 400 : 500).json({
      error: invalidMunicipality ? err.message : "Não foi possível enviar o credenciamento.",
    });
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
          AccessRequesterDetails[accessRequest.requester_type]?.role || AccessRequesterDetails[AccessRequesterType.PROTECTOR].role,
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
