import { buildAccessUrl } from "../../../../shared/request-access-contract.js";
import { WhatsappStartOption as Option } from "../../../../shared/whatsapp-start-contract.js";

const MENU_OPTIONS = Object.freeze([
  { id: Option.PROCEDURES, title: "Solicitar procedimentos" },
  { id: Option.TRACK, title: "Acompanhar solicitação" },
  { id: Option.MICROCHIP, title: "Consultar microchip" },
  { id: Option.ADOPTIONS, title: "Animais para adoção" },
  { id: Option.ATTENDANT, title: "Falar com atendente" },
]);
const MENU_BUTTON = "Ver serviços";

export const ATTENDANT_CONFIRMATION_TEXT = "Pronto! Encaminhamos sua conversa para a nossa equipe, que vai responder por aqui.";
export const SERVICE_UNAVAILABLE_TEXT = "No momento este serviço de WhatsApp está indisponível. Procure a prefeitura pelos canais oficiais.";
// When the Meta refuses the Flow (blocked, unpublished or unavailable), the conversation goes on with a person.
export const FLOW_UNAVAILABLE_TEXT = "O formulário de solicitação está indisponível no momento. Encaminhamos sua conversa para a nossa equipe, que vai continuar o atendimento por aqui.";

export function startMenuText(municipalityName) {
  return `Olá! Aqui é a Proteção Animal de ${municipalityName}. Como podemos ajudar? Escolha uma opção em ${MENU_BUTTON}.`;
}

export function startMenuContent(municipalityName) {
  return {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: startMenuText(municipalityName) },
      action: { button: MENU_BUTTON, sections: [{ title: "Serviços", rows: MENU_OPTIONS }] },
    },
  };
}

export function textMessageContent(text) {
  return { type: "text", text: { body: text, preview_url: false } };
}

export function startPortalText(option, { name, slug, publicUrl }) {
  if (!publicUrl) return "O portal da Proteção Animal está indisponível no momento. Tente de novo mais tarde.";
  switch (option) {
    // Without a published Flow, the request is made on the portal.
    case Option.PROCEDURES:
      return `Acesse o portal, selecione ${name} e escolha “Solicitar procedimento”: ${publicUrl}`;
    case Option.TRACK: {
      const accessUrl = buildAccessUrl({ publicUrl, slug });
      return accessUrl ? `Acompanhe sua solicitação pelo protocolo no portal: ${accessUrl}`
        : `Abra o portal, selecione ${name} e escolha “Acompanhar solicitação”: ${publicUrl}`;
    }
    case Option.MICROCHIP:
      return `Entre na sua conta no portal da Proteção Animal para consultar o microchip dos seus animais: ${publicUrl}`;
    case Option.ADOPTIONS:
      return `Acesse o portal, selecione ${name} e veja a seção “Animais para adoção”: ${publicUrl}`;
  }
}
