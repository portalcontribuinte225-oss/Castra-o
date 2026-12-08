import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { ACCREDITED_ROLES, AccessRequestStatus, isAccreditedRole } from "../../../../shared/access-request-contract.js";
import { AUTH_CHALLENGE_SECONDS, AUTH_RETRY_SECONDS, AuthAudience, AuthPurpose } from "../../../../shared/auth-contract.js";
import { NotificationChannel } from "../../../../shared/notification-contract.js";
import { createChallenge, consumeChallenge, findChallenge, recordChallengeDelivery } from "../../repositories/auth-challenges.js";
import { allowAuthAttempt, consumeAuthLimit } from "../../repositories/auth-limits.js";
import { findAuthUser, savePassword, strictAuthAudit } from "../../repositories/auth-users.js";
import { withTransaction } from "../../db/index.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { AUDIT_ACTIONS } from "../audit.js";
import { normalizeAuthEmail } from "./auth-contacts.js";
import { deliverAuthMessage } from "./auth-message-delivery.js";
import { authError, requireNewPassword } from "./auth-security.js";
import { isActiveAccount, issueSession } from "./auth-session.js";
import { listCodeChannels } from "./code-channels.js";

const purpose = AuthPurpose.ACCREDITED_FIRST_ACCESS;
const deliveryPurpose = AuthPurpose.REQUEST_TRACKING;
const invalidCode = () => authError(400, "Código inválido ou expirado. Solicite um novo código.");

async function pendingAccount(client, { municipalityId, email, id }) {
  const { rows: [match] } = await client.query(`SELECT u.id FROM users u JOIN municipalities m ON m.id = u.municipality_id
    WHERE u.municipality_id = $1 AND lower(u.email) = $2 AND u.role = ANY($3::text[])
      AND u.active AND u.accreditation_activation_pending AND m.active AND ($5::uuid IS NULL OR u.id = $5)
      AND EXISTS (SELECT 1 FROM access_requests a WHERE a.municipality_id = $1 AND a.created_user_id = u.id AND a.status = $4)
    FOR UPDATE OF u`, [municipalityId, email, ACCREDITED_ROLES, AccessRequestStatus.APPROVED, id || null]);
  return match ? findAuthUser(match.id, client, false, municipalityId) : null;
}

export async function startAccreditedAccess(req, res) {
  const municipalityId = req.body?.municipalityId;
  const email = normalizeAuthEmail(req.body?.email);
  if (!isUuid(municipalityId) || !email) throw authError(400, "Informe um município e um e-mail válido.");
  const allowed = await allowAuthAttempt({ purpose, audience: AuthAudience.STAFF, municipalityId, identifier: email, ip: req.ip }, { limit: 5 });
  if (!allowed) throw Object.assign(authError(429, "Aguarde para tentar novamente."), { retryAfter: AUTH_RETRY_SECONDS });

  const permitted = await consumeAuthLimit([purpose, municipalityId, email], { limit: 1, seconds: AUTH_RETRY_SECONDS });
  const channels = await listCodeChannels(municipalityId, deliveryPurpose, { email: true, phone: false });
  if (!channels.includes(NotificationChannel.EMAIL)) throw authError(503, "A confirmação por e-mail está indisponível neste município.");
  const pending = permitted ? await withTransaction(async (client) => {
    const user = await pendingAccount(client, { municipalityId, email });
    if (!user) return null;
    return { user, ...await createChallenge(client, { user, purpose, destination: email }) };
  }) : null;

  res.set("Cache-Control", "no-store").json({ challengeId: pending?.challenge.id || randomUUID(), expiresIn: AUTH_CHALLENGE_SECONDS, retryAfter: AUTH_RETRY_SECONDS });
  if (pending) {
    const { challenge, code, user } = pending;
    void deliverAuthMessage({ purpose: deliveryPurpose, user, municipalityId, channel: NotificationChannel.EMAIL,
      code, challengeId: challenge.id, expiresAt: challenge.expires_at, email })
      .then((result) => recordChallengeDelivery(challenge.id, result)).catch(() => {});
  }
}

export async function finishAccreditedAccess(req, res) {
  const { municipalityId, challengeId, code } = req.body || {};
  const password = requireNewPassword(req.body?.password);
  if (!isUuid(municipalityId) || !isUuid(challengeId) || typeof code !== "string" || !/^\d{6}$/.test(code)) throw invalidCode();
  if (!await allowAuthAttempt({ purpose: `${purpose}:confirm`, audience: AuthAudience.STAFF, municipalityId, identifier: challengeId, ip: req.ip })) throw invalidCode();
  const candidate = await findChallenge(challengeId);
  if (candidate?.purpose !== purpose || candidate.municipality_id !== municipalityId) throw invalidCode();
  if (!await consumeAuthLimit([`${purpose}:account`, candidate.user_id], { limit: 10, seconds: AUTH_CHALLENGE_SECONDS })) throw invalidCode();

  const updated = await withTransaction(async (client) => {
    const user = await pendingAccount(client, { municipalityId, email: candidate.destination, id: candidate.user_id });
    if (!isActiveAccount(user) || !isAccreditedRole(user?.role)) return null;
    const challenge = await findChallenge(challengeId, client, true);
    if (!await consumeChallenge(client, { challenge, user, code, purpose, audience: AuthAudience.STAFF, municipalityId })) return null;
    await client.query("UPDATE users SET accreditation_activation_pending = FALSE WHERE id = $1 AND municipality_id = $2", [user.id, municipalityId]);
    await savePassword(client, user.id, await bcrypt.hash(password, 10));
    await strictAuthAudit(client, { userId: user.id, municipalityId, action: AUDIT_ACTIONS.PASSWORD_RESET, changes: { firstAccess: true } });
    return findAuthUser(user.id, client, false, municipalityId);
  });
  if (!updated) throw invalidCode();
  res.set("Cache-Control", "no-store").json(issueSession(updated));
}
