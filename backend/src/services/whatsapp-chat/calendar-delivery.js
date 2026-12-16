const formatErrors = new Set([100, 131008, 131009, 131051]);
const topics = Object.freeze({
  flow_cta: "texto do botão",
  flow_token: "identificação da sessão",
  flow_id: "identificação do Flow",
  flow_action_payload: "dados da ação",
  flow_action: "ação de abertura",
  flow_message_version: "versão do Flow",
  endpoint: "conexão da agenda",
  encryption: "criptografia",
  footer: "rodapé",
  draft: "rascunho",
  published: "publicação",
  mode: "modo de envio",
  permission: "permissão",
  application: "aplicativo",
  business: "conta comercial",
  other: "",
});

// Retain no free-form Graph text, recipient, request payload or token.
export function calendarRejection(status, error) {
  const code = Number.isSafeInteger(error?.code) ? error.code : 0;
  const subcode = Number.isSafeInteger(error?.error_subcode) ? error.error_subcode : 0;
  const detail = [error?.error_data?.details, error?.error_user_msg, error?.message].filter(s => typeof s === "string").join(" ").toLowerCase();
  const topic = Object.keys(topics).find(key => detail.includes(key)) || "other";
  const restricted = /policy|blocked|restricted|throttl|rate limit|permission|spam|opt.out|time window/.test(detail);
  return { code: "calendar:" + [status, code, subcode, topic].join(":"),
    offerList: status === 400 && !restricted && formatErrors.has(code) };
}

export function calendarRejectionText(value) {
  const match = /^calendar:(\d{3}):(\d{1,9}):(\d{1,10}):([a-z_]+)$/.exec(value);
  if (!match || !Object.hasOwn(topics, match[4])) return "";
  const [, status, code, subcode, topic] = match;
  const reference = code === "0" ? "HTTP " + status : code + (subcode !== "0" ? "/" + subcode : "");
  return "A Meta recusou o convite da agenda (" + reference + (topics[topic] ? " · " + topics[topic] : "") + ").";
}
