import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { AccessRequestStatus, AccessRequesterDetails } from "../../../shared/access-request-contract.js";
import { strictAuthAudit, withAuthTransaction } from "../repositories/auth-users.js";
import { isGlobalUser } from "../tenant.js";
import { AUDIT_ACTIONS } from "./audit.js";
import { normalizeAuthEmail } from "./auth/auth-contacts.js";
import { ensureAccreditationSector, saveAccreditedMembership } from "./accreditation-membership.js";
import { httpError } from "./http-error.js";

export async function reviewAccessRequest({ actor, id, body }) {
  const { status, review_note: note = "" } = body;
  if (![AccessRequestStatus.APPROVED, AccessRequestStatus.REJECTED].includes(status) || typeof note !== "string" || note.length > 4000) {
    throw httpError(400, "Revise os dados da decisão.");
  }
  const reviewNote = note.trim();
  return withAuthTransaction(async (client) => {
    const scope = isGlobalUser(actor) ? [] : [actor.municipalityId];
    const { rows: [request] } = await client.query(
      `SELECT * FROM access_requests WHERE id = $1${scope.length ? " AND municipality_id = $2" : ""} FOR UPDATE`, [id, ...scope],
    );
    if (!request) throw httpError(404, "Credenciamento não encontrado.");
    if (request.status !== AccessRequestStatus.PENDING) throw httpError(409, "Credenciamento já analisado");
    if (status === AccessRequestStatus.REJECTED && !reviewNote) throw httpError(400, "Informe o parecer para indeferir.");

    let createdUser;
    let sector;
    if (status === AccessRequestStatus.APPROVED) {
      if (request.created_user_id) throw httpError(409, "Este credenciamento já possui uma conta vinculada.");
      const email = normalizeAuthEmail(request.email);
      if (!email) throw httpError(400, "O e-mail do credenciamento é inválido.");
      const { rows: existing } = await client.query(
        `SELECT id FROM users WHERE lower(email) = $1 OR (municipality_id = $2 AND id IN (
          SELECT user_id FROM tutor_profiles WHERE municipality_id = $2 AND lower(email) = $1
        )) FOR UPDATE`, [email, request.municipality_id],
      );
      if (existing.length) throw httpError(409, "O e-mail já está cadastrado. O credenciamento permanece pendente.");
      const passwordHash = await bcrypt.hash(randomBytes(32).toString("base64url"), 10);
      const { rows: [user] } = await client.query(
        `INSERT INTO users (name, email, password, role, municipality_id, created_by, must_change_password, accreditation_activation_pending)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, TRUE) ON CONFLICT DO NOTHING
         RETURNING id, name, email, role, municipality_id, active`,
        [request.responsible_name, email, passwordHash, AccessRequesterDetails[request.requester_type].role, request.municipality_id, actor.id],
      );
      if (!user) throw httpError(409, "O e-mail já está cadastrado. O credenciamento permanece pendente.");
      sector = await ensureAccreditationSector(client, request.municipality_id, request.requester_type, request.assigned_sector_id);
      await saveAccreditedMembership(client, { user, accreditationId: id, sector });
      createdUser = user;
    }

    const history = [{ status, notes: reviewNote || "Credenciamento aprovado.", by: actor.id, at: new Date() }];
    const { rows: [saved] } = await client.query(
      `UPDATE access_requests SET status = $1, review_note = $2, reviewed_by = $3, reviewed_at = NOW(),
       created_user_id = $4, history = coalesce(history, '[]'::jsonb) || $5::jsonb, updated_at = NOW(),
       assigned_sector = coalesce($7, assigned_sector), assigned_sector_id = coalesce($8, assigned_sector_id)
       WHERE id = $6 AND municipality_id = $9 AND status = $10 RETURNING *`,
      [status, reviewNote, actor.id, createdUser?.id || null, JSON.stringify(history), id, sector?.name || null,
        sector?.id || null, request.municipality_id, AccessRequestStatus.PENDING],
    );
    if (!saved) throw httpError(409, "Credenciamento já analisado");
    await strictAuthAudit(client, { actorId: actor.id, municipalityId: request.municipality_id,
      action: AUDIT_ACTIONS.ACCESS_REQUEST_REVIEW, entityType: "access_request", entityId: id, changes: { status, createdUserId: createdUser?.id } });
    return { ...saved, reviewer_name: actor.name, created_user_name: createdUser?.name, created_user_email: createdUser?.email };
  });
}
