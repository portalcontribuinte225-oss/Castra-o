import { Router } from "express";
import { auth, requireConfigItem, requireWorkspaceAction, requireWorkspaceMenu, restrictedAuth } from "../middleware/auth.js";
import { WorkspaceAction, WorkspaceConfig, WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { login, me, changePassword } from "../services/auth/session-handlers.js";
import { recoveryOptions, forgotPassword, resetPassword } from "../services/auth/recovery-handlers.js";
import { profile, updateProfile, requestContactChallenge, confirmContactChallenge } from "../services/auth/profile-handlers.js";
import { getRequestTutor, updateRequestTutor } from "../services/auth/tutor-data-handlers.js";
import { internalUserRegistry, upsertInternalUser } from "../services/auth/internal-user-handlers.js";
import { finishAccreditedAccess, startAccreditedAccess } from "../services/auth/accredited-first-access.js";

const router = Router();
const endpoint = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
router.post("/login", endpoint(login));
router.get("/me", restrictedAuth, endpoint(me));
router.post("/change-password", restrictedAuth, endpoint(changePassword));
router.post("/forgot-password", endpoint(forgotPassword));
router.post("/recovery-options", endpoint(recoveryOptions));
router.post("/reset-password", endpoint(resetPassword));
router.post("/accredited-first-access", endpoint(startAccreditedAccess));
router.post("/accredited-first-access/confirm", endpoint(finishAccreditedAccess));
router.put("/users", auth, requireConfigItem(WorkspaceConfig.USERS), endpoint(upsertInternalUser));
router.get("/users/:id/professional-registry", auth, requireConfigItem(WorkspaceConfig.USERS), endpoint(internalUserRegistry));
router.get("/tutor/profile", auth, endpoint(profile));
router.patch("/tutor/profile", auth, endpoint(updateProfile));
router.post("/tutor/contact-challenges", auth, endpoint(requestContactChallenge));
router.post("/tutor/contact-challenges/:id/confirm", auth, endpoint(confirmContactChallenge));
router.get("/request-tutor/:requestId", auth, requireWorkspaceMenu(WorkspaceMenu.REQUESTS), endpoint(getRequestTutor));
router.put("/request-tutor/:requestId", auth, requireWorkspaceAction(WorkspaceAction.MANAGE_REQUESTS), endpoint(updateRequestTutor));
router.use((error, _req, res, _next) => {
  const status = error.code === "23505" ? 409 : error.status || 500;
  res.status(status).set("Cache-Control", "no-store").json({
    error: status === 409 && error.code === "23505" ? "Esta identidade já está cadastrada."
      : error.status ? error.message : "Não foi possível concluir a operação de autenticação.",
    ...(error.status && error.code ? { code: error.code } : {}),
    ...(error.status === 429 && error.retryAfter ? { retryAfter: error.retryAfter } : {}),
  });
});
export default router;
