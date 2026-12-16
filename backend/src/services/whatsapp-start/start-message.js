import { AttendanceNotice, defaultNotice, NOTICE_LIMIT, renderNotice } from "../../../../shared/attendance-automation-contract.js";
import { DEMO_WHATSAPP_HEADER, DEMO_WHATSAPP_WELCOME, welcomeButtons, welcomeSections } from "../../../../shared/attendance-settings-contract.js";
import { FUNDAI_GALLERY_PATH } from "../../../../shared/adoption-contract.js";
import { publicOrigin, readPublicUrl } from "../public-url.js";

const MENU_BUTTON = "Ver serviços";

export function adoptionGalleryReply(env) {
  const origin = readPublicUrl(env).url || publicOrigin(env.RENDER_EXTERNAL_URL);
  if (!origin.startsWith("https://")) return null;
  const text = "*Adoção responsável • Aether*\n\nConheça os animais na página de adoção da demonstração. Toque no botão abaixo para abrir.";
  const interactive = {
    type: "cta_url",
    body: { text },
    action: { name: "cta_url", parameters: { display_text: "Acessar adoção", url: origin + FUNDAI_GALLERY_PATH } },
    footer: { text: "Digite MENU para voltar ao início." },
  };
  return { text, content: { type: "interactive", interactive } };
}

export const FLOW_UNAVAILABLE_TEXT = "O formulário de solicitação está indisponível no momento. Encaminhamos sua conversa para a nossa equipe, que vai continuar o atendimento por aqui.";

// Build from the visible municipal menu, keeping each option's routing id and order.
export function startMenuContent(municipalityName, menu, { chat = false, welcome = defaultNotice(AttendanceNotice.WELCOME), name = "cidadão" } = {}) {
  const sections = chat ? welcomeSections(menu) : [{ title: "Serviços", rows: menu.map(({ id, name }) => ({ id, title: name })) }];
  const buttons = chat ? welcomeButtons(menu) : null;
  const fallback = buttons ? "Escolha uma opção." : "Escolha uma opção em " + MENU_BUTTON + ".";
  const greeting = chat && (!welcome.configured || (buttons && welcome.text === DEMO_WHATSAPP_WELCOME))
    ? (buttons ? "Olá! 👋 Esta é uma demonstração da Aether. Use apenas dados fictícios. Como podemos ajudar?" : DEMO_WHATSAPP_WELCOME)
    : renderNotice(welcome.text, { municipio: chat ? "Aether" : municipalityName, nome: name });
  const text = welcome.enabled && greeting.length <= NOTICE_LIMIT ? greeting : fallback;
  return {
    type: "interactive",
    interactive: {
      type: buttons ? "button" : "list",
      ...(chat ? {
        header: { type: "text", text: DEMO_WHATSAPP_HEADER },
        footer: { text: "CPF e documentos só na recepção. PARAR cancela avisos." },
      } : {}),
      body: { text },
      action: buttons ? { buttons } : { button: MENU_BUTTON, sections },
    },
  };
}

// Without a published Flow, the procedure request is made on the portal.
export function startPortalText({ name, publicUrl }) {
  if (!publicUrl) return "O portal da Proteção Animal está indisponível no momento. Tente de novo mais tarde.";
  return `Acesse o portal, selecione ${name} e escolha “Solicitar procedimento”: ${publicUrl}`;
}
