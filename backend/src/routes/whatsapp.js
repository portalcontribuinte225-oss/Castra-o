import { Router } from "express";
import { auth, requireMaster } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isValidPhone } from "../utils.js";
import { DeliveryCode, DeliveryStatus } from "../../../shared/notification-contract.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig, sendWhatsappTemplateComponents } from "../services/whatsapp.js";
import { isWhatsappReady } from "../services/whatsapp-credentials.js";
import { guardNotice } from "../services/whatsapp-chat/preferences.js";
import { resolveWhatsappTestTemplate } from "../services/whatsapp-test-template.js";
import { buildBodyComponents, previewRequest } from "../services/notifications/whatsapp-template-parameters.js";
import { publishFundaiFlow, checkFlowHealth, registerFlowKey } from "../services/whatsapp-flow/flow-health.js";
import { calendarStatus, setCalendar } from "../services/whatsapp-flow/calendar-setup.js";
import { isFlowId } from "../services/whatsapp-flow/flow-contract.js";
import { isUuid } from "../repositories/request-tracking.js";
import { pool } from "../db/index.js";
import { AUDIT_ACTIONS, auditCtx, logAudit } from "../services/audit.js";

const router = Router();

// The reason of a test the Meta refused, in the platform's words: the provider's own answer is never shown.
function testRefusalReason(result) {
  return result.templateStatus !== undefined || result.code === DeliveryCode.TEMPLATE_UNAVAILABLE
    ? "A Meta recusou o modelo de confirmação de solicitação. Confira se ele está aprovado e disponível na conta." : "O provedor recusou o envio de teste.";
}

// The test uses the municipality's approved registration notice and fills it with sample data.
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
    const template = await resolveWhatsappTestTemplate(mId, config);
    if (!template) {
      return res.json({
        status: DeliveryStatus.SKIPPED,
        reason: config.wabaId ? "A conta não tem um modelo de confirmação de solicitação aprovado e compatível."
          : "Informe o ID da conta do WhatsApp Business para localizar o modelo de confirmação de solicitação.",
      });
    }
    const components = buildBodyComponents(template.fields, {
      ...previewRequest(), tutor_name: "Teste do WhatsApp", protocol: "TESTE",
      notification_message: "Mensagem de teste da integração WhatsApp.",
    });
    const blocked = await guardNotice({
      municipalityId: mId, runtime: config, template, components, phone, event: "test", identity: template.name,
    });
    if (blocked) return res.json(blocked);
    const result = await sendWhatsappTemplateComponents(
      { ...config, templateName: template.name, languageCode: template.language }, phone, components,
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

router.get("/chat-calendar", auth, requireMaster, async (req, res) => {
  const municipalityId = flowScope(req, res);
  if (!municipalityId) return;
  try {
    res.set("Cache-Control", "no-store").json(await calendarStatus(municipalityId));
  } catch {
    res.status(500).json({ error: "Não foi possível consultar o calendário." });
  }
});

router.post("/chat-calendar", auth, requireMaster, async (req, res) => {
  const municipalityId = flowScope(req, res);
  if (!municipalityId) return;
  if (typeof req.body?.enabled !== "boolean") return res.status(400).json({ error: "Informe se deseja ativar o calendário." });
  try {
    const audit = { ...auditCtx(req), action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "whatsapp_calendar", entityId: municipalityId,
      changes: { enabled: req.body.enabled } };
    res.set("Cache-Control", "no-store").json(await setCalendar(municipalityId, req.body.enabled, { audit }));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível configurar a agenda." });
  }
});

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

router.post("/flow-check/publish", auth, requireMaster, async (req, res) => {
  const municipalityId = flowScope(req, res);
  if (!municipalityId) return;
  const flowId = String(req.body?.flowId || "");
  if (!isFlowId(flowId) || req.body?.confirm !== true) return res.status(400).json({ error: "Confirme a publicação do Flow." });
  try {
    const result = await publishFundaiFlow({ municipalityId, flowId });
    await logAudit(pool, {
      ...auditCtx(req), municipalityId, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "whatsapp_flow", entityId: flowId,
      changes: { key: "publish", municipalityId },
    });
    res.set("Cache-Control", "no-store").json(result);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Confira o status de publicação do Flow." });
  }
});

export default router;
