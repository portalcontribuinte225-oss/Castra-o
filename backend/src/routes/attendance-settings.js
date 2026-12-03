import { Router } from "express";
import { sendFailure } from "./route-failure.js";
import { auth, requireConfigItem } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isUuid } from "../repositories/request-tracking.js";
import { auditCtx } from "../services/audit.js";
import { loadAttendanceMenu, saveAttendanceMenu } from "../services/attendance-settings/attendance-menu.js";
import { loadAttendanceSectors } from "../services/whatsapp-attendance/attendance-access.js";
import { ATTENDANCE_SETTINGS_CONFIG_ITEM } from "../../../shared/config-permission-contract.js";

const router = Router();
router.use(auth, requireConfigItem(ATTENDANCE_SETTINGS_CONFIG_ITEM));

// The municipality of the operation: the user's own; the global administration chooses it.
router.use((req, res, next) => {
  const municipalityId = pickMunicipalityId(req);
  if (!isUuid(String(municipalityId || ""))) return res.status(400).json({ error: "Selecione um município." });
  req.settingsMunicipalityId = String(municipalityId);
  res.set("Cache-Control", "no-store");
  next();
});

// The START menu with the active sectors an option may go to, each with how many people attend it.
router.get("/", async (req, res) => {
  try {
    const [menu, sectors] = await Promise.all([loadAttendanceMenu(req.settingsMunicipalityId), loadAttendanceSectors(req.settingsMunicipalityId)]);
    res.json({ menu, sectors });
  } catch (error) {
    sendFailure(res, error, "Não foi possível carregar as configurações da central de atendimento.");
  }
});

router.put("/menu", async (req, res) => {
  try {
    const sectors = await loadAttendanceSectors(req.settingsMunicipalityId);
    const menu = await saveAttendanceMenu(req.settingsMunicipalityId, req.body?.menu, {
      activeSectorIds: new Set(sectors.map(({ id }) => id)), audit: auditCtx(req),
    });
    res.json({ menu, sectors });
  } catch (error) {
    sendFailure(res, error, "Não foi possível salvar o menu.");
  }
});

export default router;
