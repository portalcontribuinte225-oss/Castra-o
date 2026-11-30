import { WhatsappStartMode } from "../../../../shared/whatsapp-start-contract.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig, postWhatsappServiceMessage, toE164Brazil } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { flowMessageContent } from "./flow-message.js";

// Sends the Flow, still a draft, to a phone of the platform's test, by the municipality's own number. The Meta only delivers it while the
// conversation with that phone is open (a message received in the last 24 hours). Answers { sent } or { sent: false, reason }.
export async function sendFlowForTest({ municipalityId, phone, flowId, token }, {
  database, fetchImpl, timeoutMs = 5000, logger = console,
} = {}) {
  const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(municipalityId, database));
  if (!isWhatsappReady(runtime)) {
    logger.warn("[whatsapp-flow] Test send skipped", { reason: "whatsapp_not_configured" });
    return { sent: false, reason: "O WhatsApp do município ainda não está configurado para enviar." };
  }
  const content = flowMessageContent({ flowId, token, mode: WhatsappStartMode.DRAFT });
  logger.info("[whatsapp-flow] Test send started");
  const result = await postWhatsappServiceMessage(runtime, toE164Brazil(phone), content, { fetchImpl, timeoutMs });
  if (result.ok) {
    logger.info("[whatsapp-flow] Test send accepted by Meta");
    return { sent: true };
  }
  if (result.transportCode) {
    logger.warn("[whatsapp-flow] Test send transport failure", { reason: result.transportCode });
    return { sent: false, reason: "Não foi possível falar com a Meta agora." };
  }
  logger.warn("[whatsapp-flow] Test send rejected by Meta", {
    httpStatus: result.httpStatus, metaCode: Number.isSafeInteger(result.errorCode) ? result.errorCode : null,
  });
  return { sent: false, reason: "A Meta recusou o envio. Confira se a conversa com esse número está aberta (mensagem recebida nas últimas 24 horas)." };
}
