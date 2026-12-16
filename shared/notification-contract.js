import { MOBILE_PHONE_MESSAGE, isMobilePhone, onlyPhoneDigits } from "./phone-contract.js";
import { AuthPurpose } from "./auth-contract.js";
import { LEGACY_REJECTION_CANCEL_REASON } from "./request-contract.js";

export const NotificationEvent = Object.freeze({
  REQUEST_REGISTERED: "request_registered",
  DOCUMENTS_REVIEWED: "documents_reviewed",
  SCHEDULE_CONFIRMED: "schedule_confirmed",
  SCHEDULE_REMINDER: "schedule_reminder",
  SCHEDULE_CHANGED: "schedule_changed",
  NO_SHOW: "no_show",
  COMPLETED: "completed",
  REQUEST_REJECTED: "request_rejected",
});

export const NoticeField = Object.freeze({
  PROTOCOL: "protocol",
  SCHEDULE_DATE: "schedule_date",
  SCHEDULE_TIME: "schedule_time",
  SCHEDULE_LOCATION_NAME: "schedule_location_name",
  SCHEDULE_ADDRESS: "schedule_address",
  SCHEDULE_CONFIRMED: "schedule_confirmed",
  TRACKING_URL: "tracking_url",
  DOCUMENT_NAME: "document_name",
  DOCUMENT_STATUS: "document_status",
  REQUEST_TYPE: "request_type",
  REJECTION_REASON: "rejection_reason",
});

const visitFields = Object.freeze([NoticeField.SCHEDULE_DATE, NoticeField.SCHEDULE_TIME, NoticeField.SCHEDULE_LOCATION_NAME]);
const appointmentFields = Object.freeze([...visitFields, NoticeField.SCHEDULE_ADDRESS]);

// Request details that can be mapped in both e-mail and WhatsApp templates.
export const noticeDetailFields = Object.freeze({
  [NotificationEvent.REQUEST_REGISTERED]: visitFields,
  [NotificationEvent.DOCUMENTS_REVIEWED]: Object.freeze([NoticeField.DOCUMENT_NAME, NoticeField.DOCUMENT_STATUS]),
  [NotificationEvent.SCHEDULE_CONFIRMED]: appointmentFields,
  [NotificationEvent.SCHEDULE_REMINDER]: appointmentFields,
  [NotificationEvent.SCHEDULE_CHANGED]: appointmentFields,
  [NotificationEvent.NO_SHOW]: visitFields,
  [NotificationEvent.COMPLETED]: Object.freeze([]),
  [NotificationEvent.REQUEST_REJECTED]: Object.freeze([NoticeField.REQUEST_TYPE, NoticeField.REJECTION_REASON]),
});

export const NotificationLabel = Object.freeze({
  [NotificationEvent.REQUEST_REGISTERED]: "Solicitação registrada",
  [NotificationEvent.DOCUMENTS_REVIEWED]: "Análise de documentos",
  [NotificationEvent.SCHEDULE_CONFIRMED]: "Agendamento confirmado",
  [NotificationEvent.SCHEDULE_REMINDER]: "Lembrete de procedimento",
  [NotificationEvent.SCHEDULE_CHANGED]: "Agendamento alterado",
  [NotificationEvent.NO_SHOW]: "Não comparecimento",
  [NotificationEvent.COMPLETED]: "Atendimento concluído",
  [NotificationEvent.REQUEST_REJECTED]: "Solicitação indeferida",
  [AuthPurpose.PASSWORD_RESET]: "Recuperação de senha",
  [AuthPurpose.VERIFY_EMAIL]: "Confirmação de contato",
  [AuthPurpose.VERIFY_PHONE]: "Confirmação de contato",
  [AuthPurpose.REQUEST_TRACKING]: "Primeiro acesso",
  [AuthPurpose.CONTACT_CHANGED]: "Contato alterado",
  [AuthPurpose.TUTOR_DATA_UPDATED]: "Dados do tutor alterados",
});

// The reason the staff screen stores when the tutor did not come to a scheduled visit; it is what tells a no-show from any other cancellation.
export const NO_SHOW_CANCEL_REASON = "Não compareceu";

export const OTHER_REJECTION_REASON = "Outro";
export const REJECTION_REASONS = Object.freeze([
  "Documentação incompleta",
  "Animal inelegível",
  "Fora da área de atendimento",
  "Solicitação duplicada",
  "Tutor não localizado",
  OTHER_REJECTION_REASON,
]);
const MAX_REJECTION_REASON = 60;

// The reason the tutor is told: the one the staff chose, unless it says nothing ("Outro", or the bare "Indeferido" kept when none was
// given). The staff's internal note is never shared.
export function rejectionReasonText(workflow) {
  const reason = typeof workflow?.rejectionReason === "string" ? workflow.rejectionReason.replace(/\s+/g, " ").trim() : "";
  return reason && reason !== OTHER_REJECTION_REASON && reason !== LEGACY_REJECTION_CANCEL_REASON ? reason.slice(0, MAX_REJECTION_REASON).trim() : "";
}

export const NotificationChannel = Object.freeze({ EMAIL: "email", WHATSAPP: "whatsapp", SMS: "sms" });
export const DeliveryStatus = Object.freeze({ SENT: "sent", FAILED: "failed", SKIPPED: "skipped" });
export const DeliveryCode = Object.freeze({
  WHATSAPP_PRIVATE_DATA: "whatsapp_private_data",
  WHATSAPP_OPT_OUT: "whatsapp_opt_out",
  WHATSAPP_PAUSED: "whatsapp_paused",
  WHATSAPP_DUPLICATE: "whatsapp_duplicate",
  WHATSAPP_NO_CONSENT: "whatsapp_no_consent",
  NOT_CONFIGURED: "not_configured",
  INVALID_CREDENTIALS: "invalid_credentials",
  INSUFFICIENT_BALANCE: "insufficient_balance",
  INVALID_RESPONSE: "invalid_response",
  INVALID_RECIPIENT: "invalid_recipient",
  RATE_LIMITED: "rate_limited",
  PROVIDER_REJECTED: "provider_rejected",
  TIMEOUT: "timeout",
  TRANSPORT_FAILED: "transport_failed",
  PREPARATION_FAILED: "preparation_failed",
  CHANNEL_DISABLED: "channel_disabled",
  QUOTA_UNAVAILABLE: "quota_unavailable",
  TEMPLATE_UNAVAILABLE: "template_unavailable",
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmailAddress = (value) => typeof value === "string" && value.length <= 254 && EMAIL_PATTERN.test(value.trim());
const isFilled = (value) => value !== undefined && value !== null && value !== "";

// The contacts of a follow-up the municipality can use: the e-mail, and the mobile phone only when it has a phone channel (WhatsApp or SMS).
// A contact that is not usable comes back empty.
export function followUpContacts(value, { phoneEnabled = false } = {}) {
  return {
    email: isEmailAddress(value?.email) ? value.email.trim().toLowerCase() : "",
    phone: phoneEnabled && typeof value?.phone === "string" && value.phone.length <= 30 && isMobilePhone(value.phone) ? onlyPhoneDigits(value.phone) : "",
  };
}

// Accepting the follow-up needs at least one contact that can be reached, and a contact that is given must be valid.
export function validateFollowUp(value, { phoneEnabled = false } = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.enabled !== "boolean") {
    return "Informe se deseja receber avisos sobre a solicitação.";
  }
  if (!value.enabled) return "";
  if (isFilled(value.email) && !isEmailAddress(value.email)) return "Informe um e-mail válido para receber avisos.";
  if (phoneEnabled && isFilled(value.phone) && !followUpContacts(value, { phoneEnabled }).phone) return MOBILE_PHONE_MESSAGE;
  const { email, phone } = followUpContacts(value, { phoneEnabled });
  return email || phone ? "" : "Informe ao menos um contato válido para receber os avisos.";
}

export function normalizeFollowUp(value, options = {}) {
  const error = validateFollowUp(value, options);
  if (error) throw Object.assign(new Error(error), { status: 400 });
  return value.enabled ? { enabled: true, ...followUpContacts(value, options) } : { enabled: false, email: "", phone: "" };
}
