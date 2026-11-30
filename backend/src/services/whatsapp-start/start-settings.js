import { isFlowId } from "../whatsapp-flow/flow-contract.js";

// The START of a municipality is on when it names the published Flow of the procedure request.
export function readStartSettings(value) {
  return value && isFlowId(value.flowId) ? { flowId: value.flowId } : null;
}
