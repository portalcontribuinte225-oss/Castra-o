import { AttendanceNotice, defaultNotice, NOTICE_LIMIT, renderNotice } from "../../../../shared/attendance-automation-contract.js";
import { welcomeButtons } from "../../../../shared/attendance-settings-contract.js";

const MENU_BUTTON = "Ver serviços";

export const FLOW_UNAVAILABLE_TEXT = "O formulário de solicitação está indisponível no momento. Encaminhamos sua conversa para a nossa equipe, que vai continuar o atendimento por aqui.";

// Build from the visible municipal menu, keeping each option's routing id and order.
export function startMenuContent(municipalityName, menu, { chat = false, welcome = defaultNotice(AttendanceNotice.WELCOME), name = "cidadão" } = {}) {
  const rows = menu.map(({ id, name }) => ({ id, title: name }));
  const buttons = chat ? welcomeButtons(menu) : null;
  const fallback = buttons ? "Escolha uma opção." : "Escolha uma opção em " + MENU_BUTTON + ".";
  const greeting = chat && !welcome.configured
    ? "Olá! Como podemos ajudar?" + (buttons ? "" : "\nToque em *" + MENU_BUTTON + "*.")
    : renderNotice(welcome.text, { municipio: municipalityName, nome: name });
  const text = welcome.enabled && greeting.length <= NOTICE_LIMIT ? greeting : fallback;
  return {
    type: "interactive",
    interactive: {
      type: buttons ? "button" : "list",
      ...(chat ? {
        header: { type: "text", text: "Proteção Animal • FUNDAI" },
        footer: { text: "CPF e documentos só na recepção. Não envie por aqui." },
      } : {}),
      body: { text },
      action: buttons ? { buttons } : { button: MENU_BUTTON, sections: [{ title: "Serviços", rows }] },
    },
  };
}

// Without a published Flow, the procedure request is made on the portal.
export function startPortalText({ name, publicUrl }) {
  if (!publicUrl) return "O portal da Proteção Animal está indisponível no momento. Tente de novo mais tarde.";
  return `Acesse o portal, selecione ${name} e escolha “Solicitar procedimento”: ${publicUrl}`;
}
