import { Router } from "express";
import { auth, requireMaster } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isValidPhone } from "../utils.js";
import { DeliveryCode, DeliveryStatus } from "../../../shared/notification-contract.js";
import { WHATSAPP_TEST_TEMPLATE } from "../../../shared/whatsapp-templates-contract.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig, sendWhatsappTemplateComponents } from "../services/whatsapp.js";
import { isWhatsappReady } from "../services/whatsapp-credentials.js";
import { checkFlowHealth, registerFlowKey } from "../services/whatsapp-flow/flow-health.js";
import { isFlowId } from "../services/whatsapp-flow/flow-contract.js";
import { isUuid } from "../repositories/request-tracking.js";
import { pool } from "../db/index.js";
import { AUDIT_ACTIONS, auditCtx, logAudit } from "../services/audit.js";

const router = Router();

// The reason of a test the Meta refused, in the platform's words: the provider's own answer is never shown.
function testRefusalReason(result) {
  return result.templateStatus !== undefined || result.code === DeliveryCode.TEMPLATE_UNAVAILABLE
    ? "O template de teste da Meta não está disponível nesta conta." : "O provedor recusou o envio de teste.";
}

// The connection test sends the Meta's own test template (fixed text, no parameters): it needs no template of the system to be active.
router.post("/test", auth, requireMaster, async (req, res) => {
  const { phone } = req.body || {};
  if (typeof phone !== "string" || !isValidPhone(phone)) {
    return res.status(400).json({ error: "Informe um telefone válido com DDD." });
  }
  const mId = pickMunicipalityId(req);
  if (!mId) return res.status(400).json({ error: "Município não identificado." });
  try {
    const config = getRuntimeConfig(await getMunicipalityWhatsappConfig(mId));
    if (!isWhatsappReady(config)) {
      return res.json({ status: "skipped", reason: "Escolha a key do token e informe o ID do número antes de testar." });
    }
    const result = await sendWhatsappTemplateComponents(
      { ...config, templateName: WHATSAPP_TEST_TEMPLATE.name, languageCode: WHATSAPP_TEST_TEMPLATE.language }, phone, [],
    );
    res.json({
      status: result.status,
      reason: result.status === DeliveryStatus.FAILED ? testRefusalReason(result) : result.reason,
      providerMessageId: result.providerMessageId || "",
    });
  } catch {
    res.status(500).json({ error: "Não foi possível enviar o teste de WhatsApp." });
  }
});

// The Flow of the START, checked with the Meta for the municipality: an integration setting, so only the master sees and fixes it.
function flowScope(req, res) {
  const municipalityId = pickMunicipalityId(req);
  if (!isUuid(String(municipalityId || ""))) {
    res.status(400).json({ error: "Município não identificado." });
    return null;
  }
  return municipalityId;
}

router.get("/flow-check", auth, requireMaster, async (req, res) => {
  const municipalityId = flowScope(req, res);
  if (!municipalityId) return;
  const flowId = String(req.query.flowId || "");
  if (flowId && !isFlowId(flowId)) return res.status(400).json({ error: "O ID do Flow tem só dígitos." });
  try {
    res.set("Cache-Control", "no-store").json(await checkFlowHealth({ municipalityId, flowId }));
  } catch {
    res.status(500).json({ error: "Não foi possível verificar o Flow." });
  }
});

// Sends the server's public key to the municipality's number and answers the verification again.
router.post("/flow-check/key", auth, requireMaster, async (req, res) => {
  const municipalityId = flowScope(req, res);
  if (!municipalityId) return;
  const flowId = String(req.body?.flowId || "");
  if (flowId && !isFlowId(flowId)) return res.status(400).json({ error: "O ID do Flow tem só dígitos." });
  try {
    const { phoneNumberId } = await registerFlowKey({ municipalityId });
    await logAudit(pool, {
      ...auditCtx(req), municipalityId, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "whatsapp_flow_key", entityId: phoneNumberId,
      changes: { key: "whatsapp_business_encryption", municipalityId },
    });
    res.set("Cache-Control", "no-store").json(await checkFlowHealth({ municipalityId, flowId }));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível cadastrar a chave no número." });
  }
});

export default router;
