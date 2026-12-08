import bcrypt from "bcryptjs";
import { AUDIT_ACTIONS } from "../audit.js";
import { AuthAudience, AuthErrorCode, AuthPurpose, AUTH_CHALLENGE_SECONDS, AUTH_RETRY_SECONDS } from "../../../../shared/auth-contract.js";
import { getTutorProfile, publicTutorProfile, saveVerifiedContact, updateTutorDetails } from "../../repositories/tutor-profiles.js";
import { findAuthUser, savePassword, strictAuthAudit } from "../../repositories/auth-users.js";
import { withTransaction } from "../../db/index.js";
import { createChallenge, findChallenge, consumeChallenge, recordChallengeDelivery } from "../../repositories/auth-challenges.js";
import { consumeAuthLimit, allowAuthAttempt } from "../../repositories/auth-limits.js";
import { authError, requireNewPassword } from "./auth-security.js";
import { deliverAuthMessage } from "./auth-message-delivery.js";
import { isActiveAccount, issueSession } from "./auth-session.js";
import { readTutorContactChanges, readTutorDetails, TUTOR_EDITABLE_FIELDS } from "./tutor-input.js";

function requireTutor(req) {
  if (req.user.role !== AuthAudience.TUTOR) throw authError(403, "Acesso restrito ao tutor.");
}

async function lockTutorSession(req, client) {
  const user = await findAuthUser(req.user.id, client, true, req.user.municipalityId);
  if (!isActiveAccount(user) || user.role !== AuthAudience.TUTOR || user.municipality_id !== req.authUser.municipality_id
    || user.password !== req.authUser.password || user.session_version !== req.authUser.session_version) {
    throw authError(401, "Sessão expirada.", AuthErrorCode.SESSION_INVALID);
  }
  return user;
}

export async function profile(req, res) {
  requireTutor(req);
  const current = await getTutorProfile(req.user.id, req.user.municipalityId);
  if (!current) throw authError(404, "Perfil indisponível.");
  res.set("Cache-Control", "no-store").json({ profile: await publicTutorProfile(current) });
}

export async function updateProfile(req, res) {
  requireTutor(req);
  const { id: userId, municipalityId } = req.user;
  const { version, password: submittedPassword, ...changes } = req.body || {};
  if (!Number.isInteger(version) || version < 0 || (submittedPassword !== undefined && typeof submittedPassword !== "string")
    || Object.entries(changes).some(([key, value]) =>
    !TUTOR_EDITABLE_FIELDS.includes(key) || typeof value !== "string")) {
    throw authError(400, "O cadastro contém campos inválidos.");
  }
  const password = submittedPassword ? requireNewPassword(submittedPassword) : "";
  const contacts = readTutorContactChanges(changes);
  if (password && !await allowAuthAttempt({ purpose: "change-password", audience: AuthAudience.TUTOR,
    identifier: userId, municipalityId, ip: req.ip })) {
    throw authError(429, "Muitas tentativas. Aguarde alguns minutos.");
  }
  const conflict = () => authError(409, "Seu cadastro foi atualizado. Recarregue seus dados antes de salvar.");
  const { profile, user } = await withTransaction(async (client) => {
    const account = await lockTutorSession(req, client);
    const current = await getTutorProfile(userId, municipalityId, client);
    if (!current) throw authError(404, "Perfil indisponível.");
    if (current.version !== version) throw conflict();
    if (password && await bcrypt.compare(password, account.password)) throw authError(400, "Escolha uma senha diferente da atual.");

    const before = await publicTutorProfile(current, client);
    let profile = before;
    if (Object.keys(changes).length) {
      const input = { ...before, ...readTutorDetails({ ...before, ...changes }), ...contacts };
      if (!input.name) throw authError(400, "Informe o nome do tutor.");
      const fields = TUTOR_EDITABLE_FIELDS.filter((field) => before[field] !== input[field]);
      if (fields.length) {
        const saved = await updateTutorDetails(client, { userId, municipalityId, version, input, fields });
        if (!saved) throw conflict();
        await strictAuthAudit(client, { actorId: userId, userId, municipalityId, action: AUDIT_ACTIONS.TUTOR_DATA_UPDATE, changes: { fields } });
        profile = await publicTutorProfile(saved, client);
      }
    }
    if (!password) return { profile };

    await savePassword(client, userId, await bcrypt.hash(password, 10));
    await strictAuthAudit(client, { actorId: userId, userId, municipalityId, action: AUDIT_ACTIONS.PASSWORD_CHANGE });
    return { profile, user: await findAuthUser(userId, client, false, municipalityId) };
  });
  res.set("Cache-Control", "no-store").json({ profile, ...(user ? { session: issueSession(user) } : {}) });
}

export async function requestContactChallenge(req, res) {
  requireTutor(req);
  const kind = req.body?.kind;
  if (kind !== "email" && kind !== "phone") throw authError(400, "Contato inválido.");
  if (typeof req.body?.value !== "string") throw authError(400, "Contato inválido.");
  const value = kind === "email" ? req.body.value.trim().toLowerCase() : req.body.value.replace(/\D/g, "");
  if (kind === "email" ? value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) : !/^\d{10,11}$/.test(value)) throw authError(400, "Informe um contato válido.");
  const currentPassword = req.body?.currentPassword;
  if (typeof currentPassword !== "string" || Buffer.byteLength(currentPassword, "utf8") > 72) throw authError(400, "Informe a senha atual.");
  if (!await allowAuthAttempt({ purpose: "contact-password", audience: AuthAudience.TUTOR, identifier: req.user.id, municipalityId: req.user.municipalityId, ip: req.ip })) throw authError(429, "Aguarde alguns minutos.");
  const purpose = kind === "email" ? AuthPurpose.VERIFY_EMAIL : AuthPurpose.VERIFY_PHONE;
  if (!await consumeAuthLimit(["contact-send", req.user.id, purpose], { limit: 1, seconds: AUTH_RETRY_SECONDS })) throw authError(429, "Aguarde 60 segundos para solicitar outro código.");
  const pending = await withTransaction(async (client) => {
    const user = await lockTutorSession(req, client);
    if (!await bcrypt.compare(currentPassword, user.password)) throw authError(400, "Senha atual inválida.");
    return { ...await createChallenge(client, { user, purpose, destination: value }), user };
  });
  let delivery;
  try {
    delivery = await deliverAuthMessage({ purpose, user: pending.user, municipalityId: req.user.municipalityId,
      email: kind === "email" ? value : "", phone: kind === "phone" ? value : "", code: pending.code,
      challengeId: pending.challenge.id, expiresAt: pending.challenge.expires_at });
    await recordChallengeDelivery(pending.challenge.id, delivery);
  } catch { delivery = [{ status: "failed", reason: "Não foi possível enviar o código." }]; }
  res.set("Cache-Control", "no-store").json({ challengeId: pending.challenge.id, expiresIn: AUTH_CHALLENGE_SECONDS, retryAfter: AUTH_RETRY_SECONDS, delivery });
}

export async function confirmContactChallenge(req, res) {
  requireTutor(req);
  const candidate = await findChallenge(req.params.id);
  if (!candidate || candidate.user_id !== req.user.id) throw authError(400, "Código inválido ou expirado.");
  const allowed = await allowAuthAttempt({ purpose: "contact-confirm", audience: AuthAudience.TUTOR, identifier: req.user.id, municipalityId: req.user.municipalityId, ip: req.ip });
  if (!allowed) throw authError(429, "Muitas tentativas. Aguarde alguns minutos.");
  const result = await withTransaction(async (client) => {
    const user = await lockTutorSession(req, client);
    const challenge = await findChallenge(candidate.id, client, true);
    const purpose = challenge?.purpose;
    if (purpose !== AuthPurpose.VERIFY_EMAIL && purpose !== AuthPurpose.VERIFY_PHONE) return null;
    const consumed = await consumeChallenge(client, { challenge, user, code: req.body?.code, purpose,
      audience: AuthAudience.TUTOR, municipalityId: req.user.municipalityId });
    if (!consumed) return null;
    const kind = purpose === AuthPurpose.VERIFY_EMAIL ? "email" : "phone";
    await saveVerifiedContact(client, { userId: user.id, municipalityId: user.municipality_id, kind, value: challenge.destination });
    await strictAuthAudit(client, { actorId: user.id, userId: user.id, municipalityId: user.municipality_id, action: AUDIT_ACTIONS.TUTOR_CONTACT_CHANGE, changes: { kind } });
    const current = await getTutorProfile(user.id, user.municipality_id, client);
    return { user, kind, profile: await publicTutorProfile(current, client) };
  });
  if (!result) throw authError(400, "Código inválido ou expirado.");
  try {
    await deliverAuthMessage({ purpose: AuthPurpose.CONTACT_CHANGED, user: result.user, municipalityId: result.user.municipality_id,
      email: result.user.profile_email, phone: result.user.profile_phone, changedFields: [result.kind === "email" ? "e-mail" : "telefone"],
      emailVerified: Boolean(result.user.email_verified_at), phoneVerified: Boolean(result.user.phone_verified_at) });
  } catch { /* Contact was already committed; notification failure cannot undo verification. */ }
  res.set("Cache-Control", "no-store").json({ profile: result.profile });
}
