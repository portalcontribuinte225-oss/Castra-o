const MENU_BUTTON = "Ver serviços";

export const ATTENDANT_CONFIRMATION_TEXT = "Pronto! Encaminhamos sua conversa para a nossa equipe, que vai responder por aqui.";
export const SERVICE_UNAVAILABLE_TEXT = "No momento este serviço de WhatsApp está indisponível. Procure a prefeitura pelos canais oficiais.";
// When the Meta refuses the Flow (blocked, unpublished or unavailable), the conversation goes on with a person.
export const FLOW_UNAVAILABLE_TEXT = "O formulário de solicitação está indisponível no momento. Encaminhamos sua conversa para a nossa equipe, que vai continuar o atendimento por aqui.";

export function startMenuText(municipalityName) {
  return `Olá! Aqui é a Proteção Animal de ${municipalityName}. Como podemos ajudar? Escolha uma opção em ${MENU_BUTTON}.`;
}

// The list of the START with the options of the municipality, in their order.
export function startMenuContent(municipalityName, menu) {
  return {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: startMenuText(municipalityName) },
      action: { button: MENU_BUTTON, sections: [{ title: "Serviços", rows: menu.map(({ id, name }) => ({ id, title: name })) }] },
    },
  };
}

// Without a published Flow, the procedure request is made on the portal.
export function startPortalText({ name, publicUrl }) {
  if (!publicUrl) return "O portal da Proteção Animal está indisponível no momento. Tente de novo mais tarde.";
  return `Acesse o portal, selecione ${name} e escolha “Solicitar procedimento”: ${publicUrl}`;
}
