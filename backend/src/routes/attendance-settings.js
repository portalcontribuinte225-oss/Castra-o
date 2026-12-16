import { recordOptOut } from "../services/whatsapp-chat/manual-opt-out.js";
import { currentProtectionStatus } from "../services/whatsapp-webhook/protection-alerts.js";
import { menuProcedures } from "../services/attendance-settings/direct-procedures.js";
import { Router } from "express";
import { sendFailure } from "./route-failure.js";
import { auth, requireConfigItem } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isUuid } from "../repositories/request-tracking.js";
import { auditCtx } from "../services/audit.js";
import { availableTemplates, loadSettings, saveSection } from "../services/attendance-settings/attendance-settings.js";
import { saveAttendanceMenu } from "../services/attendance-settings/attendance-menu.js";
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
    const [settings, sectors, templates, procedures] = await Promise.all([
      loadSettings(req.settingsMunicipalityId), loadAttendanceSectors(req.settingsMunicipalityId), availableTemplates(req.settingsMunicipalityId),
      menuProcedures(req.settingsMunicipalityId),
    ]);
    const protection = procedures && await currentProtectionStatus(req.settingsMunicipalityId);
    res.json({ ...settings, sectors, templates, ...(procedures && { procedures, protection }) });
  } catch (error) {
    sendFailure(res, error, "Não foi possível carregar as configurações da central de atendimento.");
  }
});

router.post("/notice-opt-out", async (req, res) => {
  try {
    res.json(await recordOptOut(req.settingsMunicipalityId, req.body?.phone, { audit: auditCtx(req) }));
  } catch (error) {
    sendFailure(res, error, "Não foi possível cancelar os avisos.");
  }
});

router.put("/menu", async (req, res) => {
  try {
    const [sectors, procedures] = await Promise.all([loadAttendanceSectors(req.settingsMunicipalityId), menuProcedures(req.settingsMunicipalityId)]);
    const menu = await saveAttendanceMenu(req.settingsMunicipalityId, req.body?.menu, {
      procedures, activeSectorIds: new Set(sectors.map(({ id }) => id)), audit: auditCtx(req),
    });
    res.json({ menu, sectors, ...(procedures && { procedures }) });
  } catch (error) {
    sendFailure(res, error, "Não foi possível salvar o menu.");
  }
});

for (const section of ["hours", "messages", "inactivity"]) {
  router.put(`/${section}`, async (req, res) => {
    try {
      res.json(await saveSection(req.settingsMunicipalityId, section, req.body, { audit: auditCtx(req) }));
    } catch (error) {
      sendFailure(res, error, "Não foi possível salvar as configurações da central.");
    }
  });
}

export default router;
