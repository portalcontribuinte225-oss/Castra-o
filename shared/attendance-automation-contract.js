import { ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE } from "./whatsapp-attendance-contract.js";

export const AttendanceNotice = Object.freeze({
  WELCOME: "welcome", PROTOCOL: "protocol", QUEUE: "queue", ASSIGNED: "assigned", TRANSFER: "transfer",
  CLOSED_HOURS: "outsideHours", BREAK: "break", HOLIDAY: "holiday", WARNING: "warning",
  AUTO_CLOSE: "autoClose", CLOSE: "close", UNAVAILABLE: "unavailable",
});

export const WaitAction = Object.freeze({ START: "wait", CANCEL: "cancel-wait", PAUSE: "pause", RESUME: "resume" });
export const NOTICE_LIMIT = 1024;
export const WARNING_TEMPLATE_USE = "attendance_warning";
const N = AttendanceNotice;
const common = ["nome", "municipio"];
const ticket = [...common, "protocolo"];
const schedule = [...common, "horario", "retorno"];
const item = (label, text, variables, enabled = false, use = "") => ({ label, text, variables, enabled, use });

export const noticeCatalog = Object.freeze({
  [N.WELCOME]: item("Boas-vindas", "Olá! Aqui é a Proteção Animal de {{municipio}}. Como podemos ajudar? Escolha uma opção em Ver serviços.", common, true),
  [N.PROTOCOL]: item("Abertura de protocolo", "O protocolo do seu atendimento é {{protocolo}}.", ticket),
  [N.QUEUE]: item("Entrada na fila", "Pronto! Encaminhamos sua conversa para a nossa equipe, que vai responder por aqui.", [...ticket, "setor"], true),
  [N.ASSIGNED]: item("Início do atendimento", "Olá! Meu nome é {{atendente}} e vou atender você.", [...ticket, "atendente", "setor"]),
  [N.TRANSFER]: item("Transferência de setor", "Seu atendimento foi transferido para {{setor}}.", [...ticket, "setor"]),
  [N.CLOSED_HOURS]: item("Fora do expediente", "Estamos fora do expediente. Retornaremos em {{retorno}}.", schedule),
  [N.BREAK]: item("Intervalo", "Estamos em intervalo. Retornaremos em {{retorno}}.", schedule),
  [N.HOLIDAY]: item("Feriado e recesso", "Hoje não há expediente. Retornaremos em {{retorno}}.", schedule),
  [N.WARNING]: item("Aviso de inatividade", "Ainda precisa de ajuda? Sem resposta, encerraremos o atendimento em {{tempo}}.", [...ticket, "tempo"], true, WARNING_TEMPLATE_USE),
  [N.AUTO_CLOSE]: item("Encerramento automático", "Encerramos o atendimento {{protocolo}} por falta de resposta. Se precisar, envie outra mensagem.", ticket, true, ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE),
  [N.CLOSE]: item("Encerramento manual", "Seu atendimento foi encerrado pela equipe. Se precisar de ajuda novamente, envie uma nova mensagem por aqui.", ticket, true, ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE),
  [N.UNAVAILABLE]: item("Serviço indisponível", "No momento este serviço de WhatsApp está indisponível. Procure a prefeitura pelos canais oficiais.", common, true),
});

export const noticeKeys = Object.freeze(Object.values(N));
export const exampleVariables = Object.freeze({
  nome: "Ana", municipio: "São José", protocolo: "000123/2026", atendente: "Luana", setor: "Proteção Animal",
  horario: "Segunda a sexta, das 8h às 17h", retorno: "15/03 às 08:00", tempo: "30 minutos",
});

export function defaultNotice(key) {
  const { enabled, text, use } = noticeCatalog[key];
  return { enabled, text, template: use === ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE ? use : "" };
}

export function renderNotice(text, values) {
  return text.replace(/\{\{([a-z]+)\}\}/g, (_, field) => values[field] ?? "");
}

export function noticeError(key, value) {
  if (!noticeKeys.includes(key) || typeof value?.enabled !== "boolean" || typeof value.text !== "string") return "Mensagem inválida.";
  if (!value.text.trim() || value.text.length > NOTICE_LIMIT) return `Escreva uma mensagem com até ${NOTICE_LIMIT} caracteres.`;
  const definition = noticeCatalog[key];
  const literal = value.text.replace(/\{\{([a-z]+)\}\}/g, (match, name) => definition.variables.includes(name) ? "" : match);
  if (/[{}]/.test(literal)) return "Use apenas as variáveis disponíveis para esta mensagem.";
  if (value.template !== "" && value.template !== definition.use) return "Modelo incompatível com a mensagem.";
  return "";
}

export const defaultInactivity = Object.freeze({
  enabled: false, minutes: 240, warningMinutes: 30, businessOnly: true, skipHolidays: true, allowPause: true,
});

export function inactivityError(value, warn) {
  if (!value || ["enabled", "businessOnly", "skipHolidays", "allowPause"].some((key) => typeof value[key] !== "boolean")) return "Configuração de inatividade inválida.";
  if (!Number.isSafeInteger(value.minutes) || value.minutes < 1 || !Number.isSafeInteger(value.warningMinutes) || value.warningMinutes < 1) {
    return "Informe tempos positivos em minutos inteiros.";
  }
  return warn && value.warningMinutes >= value.minutes ? "A antecedência do aviso deve ser menor que o tempo de inatividade." : "";
}

export function readMessages(stored) {
  return Object.fromEntries(noticeKeys.map((key) => {
    const value = stored?.[key];
    return [key, noticeError(key, value) ? defaultNotice(key) : value];
  }));
}
