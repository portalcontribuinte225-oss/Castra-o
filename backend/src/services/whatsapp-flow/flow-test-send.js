import { GRAPH_API_BASE, getMunicipalityWhatsappConfig, getRuntimeConfig, toE164Brazil } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";

const FLOW_ID_PATTERN = /^\d{5,30}$/;
export const isFlowId = (value) => typeof value === "string" && FLOW_ID_PATTERN.test(value);

// Sends the Flow, still a draft, to a phone of the platform's test, by the municipality's own number. The Meta only delivers it while the
// conversation with that phone is open (a message received in the last 24 hours). Answers { sent } or { sent: false, reason }.
export async function sendFlowForTest({ municipalityId, phone, flowId, token }, { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) {
  const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(municipalityId));
  if (!isWhatsappReady(runtime)) return { sent: false, reason: "O WhatsApp do município ainda não está configurado para enviar." };
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toE164Brazil(phone),
    type: "interactive",
    interactive: {
      type: "flow",
      body: { text: "Solicite o procedimento para o seu animal pelo formulário abaixo." },
      action: {
        name: "flow",
        parameters: { flow_message_version: "3", flow_token: token, flow_id: flowId, flow_cta: "Solicitar", flow_action: "data_exchange", mode: "draft" },
      },
    },
  };
  try {
    const response = await fetchImpl(`${GRAPH_API_BASE}/${runtime.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${runtime.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok ? { sent: true } : { sent: false, reason: "A Meta recusou o envio. Confira se a conversa com esse número está aberta (mensagem recebida nas últimas 24 horas)." };
  } catch {
    return { sent: false, reason: "Não foi possível falar com a Meta agora." };
  }
}
