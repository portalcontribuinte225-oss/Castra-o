import { Router } from "express";
import { MEDICATION_SETTINGS_CONFIG_ITEM } from "../../../shared/config-permission-contract.js";
import { auth, requireConfigItem } from "../middleware/auth.js";
import { isUuid } from "../repositories/request-tracking.js";
import { auditCtx } from "../services/audit.js";
import { loadMedicationCatalog, saveMedication } from "../services/medication-settings/medication-catalog.js";
import { pickMunicipalityId } from "../tenant.js";
import { sendFailure } from "./route-failure.js";

const router = Router();
router.use(auth, requireConfigItem(MEDICATION_SETTINGS_CONFIG_ITEM));

function medicationEndpoint(action, fallback) {
  return async (req, res) => {
    const municipalityId = pickMunicipalityId(req);
    if (!isUuid(municipalityId)) return res.status(400).json({ error: "Selecione um município." });
    try {
      const result = await action(req, municipalityId);
      res.json(result);
    } catch (error) {
      if (error?.status === 400 && error.details) return res.status(400).json({ error: error.message, details: error.details });
      sendFailure(res, error, fallback);
    }
  };
}

router.get("/", medicationEndpoint(
  (req, municipalityId) => loadMedicationCatalog(municipalityId, req.user),
  "Não foi possível carregar os medicamentos.",
));
router.put("/:id", medicationEndpoint(
  (req, municipalityId) => saveMedication(municipalityId, req.params.id, req.body, { audit: auditCtx(req), user: req.user }),
  "Não foi possível salvar o medicamento.",
));

export default router;
