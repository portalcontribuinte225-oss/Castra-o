import { isFlowId } from "../whatsapp-flow/flow-contract.js";

// The START of a municipality is on when its settings exist. The published Flow of the procedure request is optional: without it,
// "Solicitar procedimentos" answers with the link of the portal.
export function readStartSettings(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return isFlowId(value.flowId) ? { flowId: value.flowId } : {};
}
