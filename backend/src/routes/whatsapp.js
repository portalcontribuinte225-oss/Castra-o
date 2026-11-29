import { Router } from "express";
import { auth, requireMaster } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isValidPhone } from "../utils.js";
import { DeliveryCode, DeliveryStatus } from "../../../shared/notification-contract.js";
import { WHATSAPP_TEST_TEMPLATE } from "../../../shared/whatsapp-templates-contract.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig, sendWhatsappTemplateComponents } from "../services/whatsapp.js";
import { isWhatsappReady } from "../services/whatsapp-credentials.js";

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

export default router;
