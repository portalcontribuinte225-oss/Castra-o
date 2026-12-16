import { NoticeField, NotificationEvent, NotificationLabel, noticeDetailFields } from "./notification-contract.js";
import { AuthPurpose } from "./auth-contract.js";
import { ADOPTION_VISIT_TEMPLATE_USE } from "./adoption-contract.js";
import { WARNING_TEMPLATE_USE } from "./attendance-automation-contract.js";
import { ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE, ATTENDANCE_RESUME_TEMPLATE_USE } from "./whatsapp-attendance-contract.js";

export const WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY = "whatsapp_active_templates";
export const WHATSAPP_CATALOG_CONFIG_KEY = "whatsapp_catalog";
// Which notice each template sends and which field fills each numbered variable, as chosen on the templates screen.
export const WHATSAPP_TEMPLATE_LINKS_CONFIG_KEY = "whatsapp_template_links";
export const WHATSAPP_APPROVED_STATUS = "APPROVED";
// Meta's sample template stays out of the system's notice catalog.
export const WHATSAPP_TEST_TEMPLATE = Object.freeze({ name: "3p_direct_integration_test_template", language: "en_US" });
export const isWhatsappTestTemplate = (name) => name === WHATSAPP_TEST_TEMPLATE.name;
// Reason for a template whose name is simply not one of the system's notices (not a defect of the template).
export const WHATSAPP_NOT_A_NOTICE_REASON = "O nome não indica um aviso do sistema.";
export const WHATSAPP_MAX_VARIABLES = 20;
// The longest body text kept from Meta; a longer body is treated as missing.
export const WHATSAPP_MAX_BODY_LENGTH = 1100;
export const WHATSAPP_TEMPLATE_PREFIX = "castracao_";

export const WhatsappTemplateField = Object.freeze({
  TUTOR_NAME: "tutor_name",
  PROTOCOL: NoticeField.PROTOCOL,
  SCHEDULE_DATE: NoticeField.SCHEDULE_DATE,
  SCHEDULE_TIME: NoticeField.SCHEDULE_TIME,
  SCHEDULE_LOCATION_NAME: NoticeField.SCHEDULE_LOCATION_NAME,
  SCHEDULE_ADDRESS: NoticeField.SCHEDULE_ADDRESS,
  SCHEDULE_ADDRESS_URL: "schedule_address_url",
  ANIMAL_NAME: "animal_name",
  SPECIES: "species",
  CITY: "city",
  NOTIFICATION_MESSAGE: "notification_message",
  DOCUMENT_NAME: NoticeField.DOCUMENT_NAME,
  DOCUMENT_STATUS: NoticeField.DOCUMENT_STATUS,
  REQUEST_TYPE: NoticeField.REQUEST_TYPE,
  REQUEST_IDENTIFICATION: "request_identification",
  REJECTION_REASON: NoticeField.REJECTION_REASON,
  GUIDANCE: "guidance",
  CHANGED_FIELDS: "changed_fields",
  CONTACT_NAME: "contact_name",
  VISIT_CONFIRMATION_URL: "visit_confirmation_url",
});

export const whatsappFieldLabels = Object.freeze({
  [WhatsappTemplateField.TUTOR_NAME]: "Nome do tutor",
  [WhatsappTemplateField.PROTOCOL]: "Protocolo",
  [WhatsappTemplateField.SCHEDULE_DATE]: "Data do agendamento",
  [WhatsappTemplateField.SCHEDULE_TIME]: "Horário do agendamento",
  [WhatsappTemplateField.SCHEDULE_LOCATION_NAME]: "Local do atendimento",
  [WhatsappTemplateField.SCHEDULE_ADDRESS]: "Endereço do local",
  [WhatsappTemplateField.SCHEDULE_ADDRESS_URL]: "Link do endereço",
  [WhatsappTemplateField.ANIMAL_NAME]: "Nome do animal",
  [WhatsappTemplateField.SPECIES]: "Espécie",
  [WhatsappTemplateField.CITY]: "Município",
  [WhatsappTemplateField.NOTIFICATION_MESSAGE]: "Mensagem do aviso",
  [WhatsappTemplateField.DOCUMENT_NAME]: "Documento",
  [WhatsappTemplateField.DOCUMENT_STATUS]: "Situação do documento",
  [WhatsappTemplateField.REQUEST_TYPE]: "Tipo de solicitação",
  [WhatsappTemplateField.REQUEST_IDENTIFICATION]: "Identificação da solicitação",
  [WhatsappTemplateField.REJECTION_REASON]: "Motivo do indeferimento",
  [WhatsappTemplateField.GUIDANCE]: "Orientação",
  [WhatsappTemplateField.CHANGED_FIELDS]: "Dados de contato alterados",
  [WhatsappTemplateField.CONTACT_NAME]: "Nome do contato",
  [WhatsappTemplateField.VISIT_CONFIRMATION_URL]: "Link de confirmação da visita",
});

export const WhatsappUseKind = Object.freeze({ NOTICE: "notice", ACCESS: "access", ATTENDANCE: "attendance" });
export const WhatsappAccessLayout = Object.freeze({ CODE: "code", UTILITY: "utility" });

const field = WhatsappTemplateField;
const scheduleFields = [field.TUTOR_NAME, field.SCHEDULE_DATE, field.SCHEDULE_TIME, field.SCHEDULE_LOCATION_NAME, field.PROTOCOL];
const visitFields = [field.SCHEDULE_DATE, field.SCHEDULE_TIME, field.SCHEDULE_LOCATION_NAME];
const codeVariables = ["Código de verificação"];
const reminderTemplateName = "lembrete_agendamento_procedimento";

// Named templates keep the position of each field in their approved body. Custom links use the data relevant to the selected notice.
function notice(key, namePart, fields) {
  return Object.freeze({
    key, kind: WhatsappUseKind.NOTICE, label: NotificationLabel[key], namePart,
    fields: Object.freeze([...fields]), variables: Object.freeze(fields.map((item) => whatsappFieldLabels[item])),
    availableFields: Object.freeze([field.TUTOR_NAME, field.PROTOCOL, ...noticeDetailFields[key]]),
  });
}

function code(key, namePart) {
  return Object.freeze({ key, kind: WhatsappUseKind.ACCESS, label: NotificationLabel[key], namePart, layout: WhatsappAccessLayout.CODE,
    variables: Object.freeze([...codeVariables]), fields: Object.freeze([]), availableFields: Object.freeze([]) });
}

function accountNotice(key, namePart, availableFields) {
  return Object.freeze({
    key, kind: WhatsappUseKind.ACCESS, label: NotificationLabel[key], namePart, layout: WhatsappAccessLayout.UTILITY,
    fields: Object.freeze([field.TUTOR_NAME]), variables: Object.freeze([whatsappFieldLabels[field.TUTOR_NAME]]),
    availableFields: Object.freeze(availableFields),
  });
}

// A template of the service desk: a utility template whose variables are chosen among the data of the attendance.
function attendance(key, label, namePart, fields) {
  return Object.freeze({
    key, kind: WhatsappUseKind.ATTENDANCE, label, namePart, layout: WhatsappAccessLayout.UTILITY,
    fields: Object.freeze([...fields]), variables: Object.freeze(fields.map((item) => whatsappFieldLabels[item])),
    availableFields: Object.freeze([...fields]),
  });
}

// Notice keys are NotificationEvent values, access keys are AuthPurpose values and the service desk has its own key.
export const whatsappUses = Object.freeze([
  notice(NotificationEvent.REQUEST_REGISTERED, "solicitacao_registrada", [field.PROTOCOL, field.NOTIFICATION_MESSAGE]),
  notice(NotificationEvent.DOCUMENTS_REVIEWED, "documentos_analisados", [field.TUTOR_NAME, field.PROTOCOL, field.DOCUMENT_NAME, field.DOCUMENT_STATUS]),
  notice(NotificationEvent.SCHEDULE_CONFIRMED, "agendamento_confirmado", scheduleFields),
  notice(NotificationEvent.SCHEDULE_REMINDER, reminderTemplateName,
    [field.TUTOR_NAME, field.PROTOCOL, ...visitFields]),
  notice(NotificationEvent.SCHEDULE_CHANGED, "agendamento_alterado", scheduleFields),
  notice(NotificationEvent.NO_SHOW, "nao_comparecimento", [field.TUTOR_NAME, field.SCHEDULE_DATE, field.SCHEDULE_TIME]),
  notice(NotificationEvent.COMPLETED, "atendimento_concluido", [field.PROTOCOL, field.NOTIFICATION_MESSAGE]),
  notice(NotificationEvent.REQUEST_REJECTED, "solicitacao_indeferida", [field.PROTOCOL, field.NOTIFICATION_MESSAGE]),
  code(AuthPurpose.PASSWORD_RESET, "codigo_recuperacao_senha"),
  code(AuthPurpose.VERIFY_PHONE, "codigo_confirmacao_contato"),
  code(AuthPurpose.REQUEST_TRACKING, "codigo_acesso_solicitacao"),
  accountNotice(AuthPurpose.CONTACT_CHANGED, "contato_alterado", [field.TUTOR_NAME, field.CHANGED_FIELDS]),
  accountNotice(AuthPurpose.TUTOR_DATA_UPDATED, "dados_tutor_alterados", [field.TUTOR_NAME]),
  attendance(ATTENDANCE_RESUME_TEMPLATE_USE, "Retomar atendimento", "retomar_atendimento", [field.CONTACT_NAME, field.CITY, field.PROTOCOL]),
  attendance(WARNING_TEMPLATE_USE, "Aviso de inatividade", "aviso_inatividade", [field.CONTACT_NAME, field.CITY, field.PROTOCOL]),
  attendance(ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE, "Aviso de encerramento", "atendimento_encerrado", []),
  attendance(ADOPTION_VISIT_TEMPLATE_USE, "Convite para visita de adoção", "convite_visita_adocao",
    [field.ANIMAL_NAME, ...visitFields, field.SCHEDULE_ADDRESS, field.VISIT_CONFIRMATION_URL]),
]);

export function getWhatsappUse(key) {
  return whatsappUses.find((use) => use.key === key) || null;
}

// Recognizes the municipality's existing reminder name and the convention for new templates.
export function parseWhatsappTemplateName(name) {
  if (name === reminderTemplateName) return name;
  if (typeof name !== "string" || !name.startsWith(WHATSAPP_TEMPLATE_PREFIX)) return null;
  const part = name.slice(WHATSAPP_TEMPLATE_PREFIX.length).replace(/_v\d+$/, "");
  return /^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(part) ? part : null;
}

// Older configurations could link a cancellation template to the absence notice.
export function isRetiredWhatsappTemplate(name) {
  return parseWhatsappTemplateName(name) === "agendamento_cancelado";
}

function retiredTemplateReason(name) {
  return isRetiredWhatsappTemplate(name) ? "O aviso de agendamento cancelado saiu de uso." : "";
}

const NOTICE_BUTTONS = new Set(["QUICK_REPLY", "PHONE_NUMBER", "URL"]);

function buttonsReason(entry) {
  if (entry.category === "AUTHENTICATION") {
    return entry.buttons.length === 1 && entry.buttons[0] === "OTP_COPY_CODE" ? "" : "O template de código precisa do botão de copiar código.";
  }
  return entry.buttons.every((button) => NOTICE_BUTTONS.has(button)) ? "" : "Botão com variável ou de código não é suportado.";
}

function structuralReason(entry) {
  const retired = retiredTemplateReason(entry.name);
  if (retired) return retired;
  if (!entry.hasBody) return "O template não tem corpo de texto.";
  if (entry.parameterFormat !== "POSITIONAL") return "Variáveis com nome ainda não são suportadas.";
  if (!entry.bodySequential) return "As variáveis do corpo precisam ser numeradas em sequência: {{1}}, {{2}}…";
  if (entry.header !== "NONE" && entry.header !== "TEXT") return "Cabeçalho com variável ou mídia não é suportado.";
  if (entry.extraComponents) return "O template tem componentes que o sistema não suporta.";
  return "";
}

function categoryReason(category, use) {
  if (use.layout === WhatsappAccessLayout.UTILITY && category !== "UTILITY") return "Este aviso precisa de um template de utilidade.";
  if (use.layout === WhatsappAccessLayout.CODE) return category === "AUTHENTICATION" ? "" : "Códigos de acesso precisam ser um template de autenticação.";
  return category === "AUTHENTICATION" ? "Escolha uma finalidade de código para este template de autenticação." : "";
}

export function whatsappUsesForCategory(category) {
  return whatsappUses.filter((use) => !categoryReason(category, use));
}

export function templateStructureReason(entry, use) {
  return structuralReason(entry) || (use ? categoryReason(entry.category, use) : "") || buttonsReason(entry);
}

function variableCountReason(entry, use, fields) {
  const mapped = fields && use.layout !== WhatsappAccessLayout.CODE;
  const expected = mapped ? fields.length : use.variables.length;
  if (entry.bodyVariables === expected) return "";
  const detail = mapped ? `a configuração tem ${expected}. Configure o template de novo.` : `o esperado é ${expected}.`;
  return `O corpo tem ${entry.bodyVariables} variável(is); ${detail}`;
}

// Which uses a catalog entry can serve, judged by its structure and never by its status: the notice of its link when the templates
// screen configured one, otherwise the notice its name indicates.
export function recognizeWhatsappTemplate(entry, link = null) {
  const part = parseWhatsappTemplateName(entry?.name);
  const use = link ? getWhatsappUse(link.use) : whatsappUses.find(({ namePart }) => namePart === part);
  if (!entry || !use) return { uses: [], reason: retiredTemplateReason(entry?.name) || WHATSAPP_NOT_A_NOTICE_REASON };
  const reason = templateStructureReason(entry, use) || variableCountReason(entry, use, link?.fields);
  return reason ? { uses: [], reason } : { uses: [use.key], reason: "" };
}

export function isWhatsappTemplateUsable(entry, useKey, link = null) {
  return Boolean(entry) && entry.status === WHATSAPP_APPROVED_STATUS && recognizeWhatsappTemplate(entry, link).uses.includes(useKey);
}

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max && !CONTROL_CHARACTERS.test(trimmed) ? trimmed : "";
}

export function cleanTemplateIdentity(name, language) {
  const cleanName = cleanText(name, 512);
  const cleanLanguage = cleanText(language, 20);
  return cleanName && cleanLanguage ? { name: cleanName, language: cleanLanguage } : null;
}

// Stored value: { active: { <use key>: { name, language } } }. Only known uses with a valid identity survive.
export function normalizeActiveTemplates(stored) {
  const source = stored?.active || {};
  const active = {};
  for (const use of whatsappUses) {
    const identity = cleanTemplateIdentity(source[use.key]?.name, source[use.key]?.language);
    if (identity && !isRetiredWhatsappTemplate(identity.name)) active[use.key] = identity;
  }
  return active;
}

// Turning a template on replaces whichever template was active for each of its uses.
export function activateTemplate(active, entry, link = null) {
  const next = { ...active };
  for (const key of recognizeWhatsappTemplate(entry, link).uses) next[key] = { name: entry.name, language: entry.language };
  return next;
}

export function deactivateTemplate(active, name, language) {
  return Object.fromEntries(Object.entries(active).filter(([, item]) => !(item.name === name && item.language === language)));
}

export function activeUseKeys(active, name, language) {
  return Object.entries(active).filter(([, item]) => item.name === name && item.language === language).map(([key]) => key);
}

const knownFields = new Set(Object.values(WhatsappTemplateField));

function validStoredFields(use, fields) {
  if (!Array.isArray(fields) || fields.length > WHATSAPP_MAX_VARIABLES) return false;
  // Keep existing notice positions readable until the municipality edits that link.
  return use.kind === WhatsappUseKind.NOTICE ? fields.every((field) => knownFields.has(field))
    : fields.every((field) => use.availableFields.includes(field));
}

// Stored value: { links: [{ name, language, use, fields }] }, one link per template.
export function normalizeTemplateLinks(stored) {
  const source = Array.isArray(stored?.links) ? stored.links : [];
  const links = [];
  for (const item of source) {
    const identity = cleanTemplateIdentity(item?.name, item?.language);
    const use = getWhatsappUse(item?.use);
    if (!identity || !use || !validStoredFields(use, item.fields)) continue;
    if (isRetiredWhatsappTemplate(identity.name) || findTemplateLink(links, identity.name, identity.language)) continue;
    links.push({ ...identity, use: item.use, fields: [...item.fields] });
  }
  return links;
}

export function findTemplateLink(links, name, language) {
  return links.find((link) => link.name === name && link.language === language) || null;
}

// The field that fills each numbered variable when the template sends the use: what its link chose, or the use's own order.
export function templateFields(useKey, link = null) {
  if (link && link.use === useKey) return [...link.fields];
  return [...(getWhatsappUse(useKey)?.fields || [])];
}

// Why a link cannot be saved for a catalog entry ("" when it can).
export function templateLinkIssue(entry, use, fields) {
  const selected = getWhatsappUse(use);
  if (!selected) return "Escolha um aviso do sistema.";
  const structural = templateStructureReason(entry, selected);
  if (structural) return structural;
  if (!Array.isArray(fields) || fields.some((value) => !selected.availableFields.includes(value))) return "Escolha uma variável do sistema para cada número.";
  return variableCountReason(entry, selected, fields);
}
