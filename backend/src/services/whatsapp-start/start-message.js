import { buildAccessUrl } from "../../../../shared/request-access-contract.js";
import { WhatsappStartOption as Option } from "../../../../shared/whatsapp-start-contract.js";

const MENU_OPTIONS = Object.freeze([
  { id: Option.PROCEDURES, title: "Solicitar procedimentos" },
  { id: Option.TRACK, title: "Acompanhar solicitação" },
  { id: Option.MICROCHIP, title: "Consultar microchip" },
  { id: Option.ADOPTIONS, title: "Animais para adoção" },
  { id: Option.ATTENDANT, title: "Falar com atendente" },
]);

export const START_MENU_TEXT = "Como podemos ajudar? Escolha um serviço da Proteção Animal.";
// When the Meta refuses the Flow (blocked, unpublished or unavailable), the conversation goes on with a person.
export const FLOW_UNAVAILABLE_TEXT = "O formulário de solicitação está indisponível no momento. Encaminhamos sua conversa para a nossa equipe, que vai continuar o atendimento por aqui.";

export function startMenuContent() {
  return {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: START_MENU_TEXT },
      action: { button: "Ver serviços", sections: [{ title: "Serviços", rows: MENU_OPTIONS }] },
    },
  };
}

export function startPortalText(option, { name, slug, publicUrl }) {
  if (!publicUrl) return "O link do portal Proteção Animal está indisponível no momento.";
  switch (option) {
    case Option.TRACK: {
      const accessUrl = buildAccessUrl({ publicUrl, slug });
      return accessUrl ? `Acompanhe sua solicitação pelo protocolo no portal: ${accessUrl}`
        : `Abra o portal, selecione ${name} e escolha “Acompanhar solicitação”: ${publicUrl}`;
    }
    case Option.MICROCHIP:
      return `Entre na sua conta no portal Proteção Animal para consultar o microchip dos seus animais: ${publicUrl}`;
    case Option.ADOPTIONS:
      return `Acesse o portal, selecione ${name} e veja a seção “Animais para adoção”: ${publicUrl}`;
  }
}
