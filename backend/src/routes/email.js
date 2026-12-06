import { Router } from "express";
import { sendFailure } from "./route-failure.js";
import { auth, requireConfigItem } from "../middleware/auth.js";
import { isUuid } from "../repositories/request-tracking.js";
import { auditCtx } from "../services/audit.js";
import { getEmailSettings } from "../services/email-settings.js";
import { setEmailUseActive } from "../services/email-uses.js";
import { isMasterUser, pickMunicipalityId } from "../tenant.js";
import { IntegrationConfigItem } from "../../../shared/config-permission-contract.js";

const router = Router();
router.use(auth);
const requireEmailItem = requireConfigItem(IntegrationConfigItem.EMAIL);

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

// Non-global users are held to their own municipality by pickMunicipalityId; a global one may choose any valid id.
function municipalityOf(req, { required }) {
  const municipalityId = pickMunicipalityId(req) || null;
  if (municipalityId && !isUuid(municipalityId)) throw badRequest("Município inválido.");
  if (required && !municipalityId) throw badRequest("Município não identificado.");
  return municipalityId;
}

async function respondWithSettings(res, municipalityId) {
  res.set("Cache-Control", "no-store").json(await getEmailSettings({ municipalityId }));
}

// The master may look at the platform without a municipality; everyone else with the permission sees one municipality.
router.get("/settings", requireEmailItem, async (req, res) => {
  try {
    await respondWithSettings(res, municipalityOf(req, { required: !isMasterUser(req.user) }));
  } catch (error) {
    sendFailure(res, error, "Não foi possível consultar a integração de e-mail.");
  }
});

router.put("/uses/active", requireEmailItem, async (req, res) => {
  try {
    const municipalityId = municipalityOf(req, { required: true });
    await setEmailUseActive({ municipalityId, use: req.body?.use, active: req.body?.active, audit: auditCtx(req) });
    await respondWithSettings(res, municipalityId);
  } catch (error) {
    sendFailure(res, error, "Não foi possível alterar a mensagem de e-mail.");
  }
});

export default router;
