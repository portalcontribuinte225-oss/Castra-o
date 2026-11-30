import { FlowRequestAction } from "./flow-contract.js";

export const FLOW_MESSAGE_TEXT = "Solicite o procedimento para o seu animal pelo formulário abaixo.";

// The interactive message that opens the published Flow with the session's token.
export function flowMessageContent({ flowId, token }) {
  return {
    type: "interactive",
    interactive: {
      type: "flow",
      body: { text: FLOW_MESSAGE_TEXT },
      action: {
        name: "flow",
        parameters: {
          flow_message_version: "3", flow_token: token, flow_id: flowId,
          flow_cta: "Iniciar solicitação", flow_action: FlowRequestAction.DATA_EXCHANGE,
        },
      },
    },
  };
}
