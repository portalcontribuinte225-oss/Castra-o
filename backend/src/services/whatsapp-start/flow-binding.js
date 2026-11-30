import { FLOW_PUBLISHED_STATUS } from "../whatsapp-flow/flow-contract.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { getRuntimeConfig, GRAPH_API_BASE } from "../whatsapp.js";

function configError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

// Only the cursor is reused. Graph pagination URLs can include the access token.
async function findAccountAsset({ wabaId, accessToken }, { edge, fields, id, fetchImpl, signal }) {
  const query = new URLSearchParams({ fields, limit: "100" });
  for (let page = 0; page < 10; page += 1) {
    const response = await fetchImpl(`${GRAPH_API_BASE}/${encodeURIComponent(wabaId)}/${edge}?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` }, signal, redirect: "error",
    });
    if (!response.ok) throw new Error("Graph asset lookup failed");
    const body = await response.json();
    if (!Array.isArray(body?.data)) throw new Error("Invalid Graph asset list");
    const result = body.data.find((entry) => entry?.id === id);
    if (result) return result;
    const cursor = body.paging?.cursors?.after;
    if (!body.paging?.next || typeof cursor !== "string" || !cursor || cursor === query.get("after")) return null;
    query.set("after", cursor);
  }
  return null;
}

// A START with a Flow, or a change of what it uses, needs the number and the Flow in the municipality's account and the Flow
// published. A START without a Flow answers with the portal and needs nothing from the Meta here.
export async function verifyStartFlowBinding(config, previous, { fetchImpl = globalThis.fetch } = {}) {
  if (!config.start?.flowId) return;
  if (previous?.start?.flowId === config.start.flowId
    && previous.phoneNumberId === config.phoneNumberId && previous.wabaId === config.wabaId
    && previous.tokenVariable === config.tokenVariable) return;

  const runtime = getRuntimeConfig(config);
  if (!isWhatsappReady(runtime)) throw configError("O token configurado para o START está indisponível.");
  const signal = AbortSignal.timeout(5000);
  let phone;
  let flow;
  try {
    [phone, flow] = await Promise.all([
      findAccountAsset(runtime, { edge: "phone_numbers", fields: "id", id: runtime.phoneNumberId, fetchImpl, signal }),
      findAccountAsset(runtime, { edge: "flows", fields: "id,status", id: config.start.flowId, fetchImpl, signal }),
    ]);
  } catch {
    throw configError("Não foi possível verificar o número e o Flow na conta da Meta.", 502);
  }
  if (!phone || !flow) throw configError("O número remetente e o Flow precisam pertencer à conta do WhatsApp Business do município.");
  if (flow.status !== FLOW_PUBLISHED_STATUS) throw configError("Publique o Flow na Meta antes de ligar o START.");
}
