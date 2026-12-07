import { AuthCodeAction, AuthPurpose } from "../../../shared/auth-contract.js";
import { AccreditationEmailUse, EmailUseKind, EmailVariable, getEmailUse } from "../../../shared/email-uses-contract.js";
import { NoticeField, NotificationEvent, noticeDetailFields } from "../../../shared/notification-contract.js";
import { notificationRequestFields, rejectionGuidance } from "./notifications/notification-message.js";
import { requestAppointment, ScheduleKind, scheduleSlotLabel } from "../../../shared/schedule-contract.js";

// What each e-mail says. The single EmailJS template (docs/emailjs-template.html) draws the layout and the identity of the municipality;
// the system writes the subject, the title, the greeting, the paragraphs, the data rows, the code and the button.

// The request type of a rejection goes in its sentence, so only the fields with a label become data rows.
const detailLabels = Object.freeze({
  [NoticeField.PROTOCOL]: "Protocolo",
  [NoticeField.SCHEDULE_DATE]: "Data",
  [NoticeField.SCHEDULE_TIME]: "Horário",
  [NoticeField.SCHEDULE_LOCATION_NAME]: "Local",
  [NoticeField.SCHEDULE_ADDRESS]: "Endereço",
  [NoticeField.DOCUMENT_NAME]: "Documentos",
  [NoticeField.DOCUMENT_STATUS]: "Resultado",
  [NoticeField.REJECTION_REASON]: "Motivo",
});

// Before the visit is confirmed, the registration shows the date and the time the tutor asked for.
const requestedLabels = Object.freeze({
  ...detailLabels,
  [NoticeField.SCHEDULE_DATE]: "Data solicitada",
  [NoticeField.SCHEDULE_TIME]: "Horário solicitado",
});

const TRACKING_LABEL = "Acompanhar solicitação";

const notices = Object.freeze({
  [NotificationEvent.REQUEST_REGISTERED]: ({ confirmed }) => ({
    subject: "Recebemos sua solicitação",
    paragraphs: ["Recebemos sua solicitação.",
      confirmed ? "Seu agendamento está confirmado." : "Ela está em análise e você vai receber um aviso a cada atualização."],
  }),
  [NotificationEvent.DOCUMENTS_REVIEWED]: () => ({
    subject: "Atualização nos seus documentos",
    paragraphs: ["A equipe analisou os documentos da sua solicitação.", "Acesse o sistema para acompanhar."],
  }),
  [NotificationEvent.SCHEDULE_CONFIRMED]: () => ({
    subject: "Seu agendamento foi confirmado",
    paragraphs: ["Seu agendamento foi confirmado. Confira os dados abaixo."],
  }),
  [NotificationEvent.SCHEDULE_REMINDER]: () => ({
    subject: "Lembrete: seu atendimento é amanhã",
    paragraphs: ["Seu atendimento é amanhã. Siga as orientações da equipe."],
  }),
  [NotificationEvent.SCHEDULE_CHANGED]: () => ({
    subject: "Seu agendamento foi alterado",
    paragraphs: ["Seu agendamento mudou. Confira os novos dados abaixo."],
  }),
  [NotificationEvent.NO_SHOW]: () => ({
    subject: "Registramos sua ausência no atendimento",
    paragraphs: ["Registramos o não comparecimento no atendimento. Para mais informações, fale com a equipe."],
  }),
  [NotificationEvent.COMPLETED]: () => ({
    subject: "Seu atendimento foi concluído",
    paragraphs: ["Seu atendimento foi concluído."],
  }),
  [NotificationEvent.REQUEST_REJECTED]: ({ requestType }) => ({
    subject: "Sua solicitação não foi aprovada",
    paragraphs: [`Seu pedido de ${requestType} foi analisado e não foi aprovado.`, rejectionGuidance],
  }),
});

function codeMessage(purpose, subject) {
  return ({ code, minutes }) => ({
    subject,
    paragraphs: [`Use o código abaixo para ${AuthCodeAction[purpose]}. Ele vale por ${minutes} ${minutes === "1" ? "minuto" : "minutos"}.`,
      "Não compartilhe este código. Se você não fez esse pedido, ignore este e-mail."],
    code,
  });
}

const accessMessages = Object.freeze({
  [AuthPurpose.PASSWORD_RESET]: codeMessage(AuthPurpose.PASSWORD_RESET, "Código para redefinir sua senha"),
  [AuthPurpose.VERIFY_EMAIL]: codeMessage(AuthPurpose.VERIFY_EMAIL, "Código para confirmar seu e-mail"),
  [AuthPurpose.REQUEST_TRACKING]: codeMessage(AuthPurpose.REQUEST_TRACKING, "Código para seu primeiro acesso"),
  [AuthPurpose.CONTACT_CHANGED]: ({ changedFields }) => ({
    subject: "Seus contatos foram atualizados",
    paragraphs: [changedFields ? `Os seus contatos foram atualizados: ${changedFields}.` : "Os seus contatos foram atualizados.",
      "Se não foi você, fale com a equipe."],
  }),
  [AuthPurpose.TUTOR_DATA_UPDATED]: () => ({
    subject: "Seus dados foram atualizados",
    paragraphs: ["A equipe atualizou os seus dados de cadastro.", "Se algo estiver errado, fale com a equipe."],
  }),
});

const accreditationMessages = Object.freeze({
  [AccreditationEmailUse.APPROVED]: {
    subject: "Seu credenciamento foi deferido",
    paragraphs: ["Seu credenciamento foi aprovado.",
      "No portal do seu município, selecione Entrar e depois Primeiro acesso. Use o e-mail informado no credenciamento."],
  },
  [AccreditationEmailUse.REJECTED]: {
    subject: "Seu credenciamento foi indeferido",
    paragraphs: ["Seu pedido de credenciamento foi analisado e não foi aprovado.",
      "Você pode enviar um novo pedido pelo menu Credenciamento no portal do seu município."],
  },
});

function greeting(name) {
  const person = String(name ?? "").trim();
  return person ? `Olá, ${person}.` : "Olá.";
}

// Only what the message has goes in: an e-mail without a code, data or a button leaves those variables to the sender, which sends them empty.
function emailContent(use, name, { subject, paragraphs, details = [], code = "", action = null }) {
  return {
    [EmailVariable.SUBJECT]: subject,
    [EmailVariable.TITLE]: getEmailUse(use).label,
    [EmailVariable.GREETING]: greeting(name),
    [EmailVariable.PARAGRAPHS]: paragraphs,
    ...(details.length ? { [EmailVariable.DETAILS]: details } : {}),
    ...(code ? { [EmailVariable.CODE]: code } : {}),
    ...(action ? { [EmailVariable.ACTION_URL]: action.url, [EmailVariable.ACTION_LABEL]: action.label } : {}),
  };
}

// A notice of a request: the data rows come from the fields the notice may show the tutor, and the registration offers the tracking link.
export function buildNoticeEmail(event, request) {
  const fields = notificationRequestFields(request);
  const appointment = requestAppointment(request);
  const campaign = appointment?.kind === ScheduleKind.CAMPAIGN && noticeDetailFields[event].includes(NoticeField.SCHEDULE_DATE);
  if (campaign) {
    fields[NoticeField.SCHEDULE_TIME] = scheduleSlotLabel(appointment);
    fields[NoticeField.SCHEDULE_LOCATION_NAME] = [appointment.publicName || "Buscão", appointment.locationName].filter(Boolean).join(" · ");
  }
  const confirmed = fields[NoticeField.SCHEDULE_CONFIRMED] === true;
  const labels = event === NotificationEvent.REQUEST_REGISTERED && !confirmed ? requestedLabels : detailLabels;
  const details = [NoticeField.PROTOCOL, ...noticeDetailFields[event]]
    .filter((field) => labels[field] && fields[field])
    .map((field) => ({ label: labels[field], value: String(fields[field]) }));
  if (campaign && appointment.addressUrl) details.push({ label: "Mapa", value: appointment.addressUrl });
  const trackingUrl = event === NotificationEvent.REQUEST_REGISTERED ? fields[NoticeField.TRACKING_URL] : "";
  const message = notices[event]({ confirmed, requestType: fields[NoticeField.REQUEST_TYPE] });
  const action = trackingUrl ? { url: trackingUrl, label: TRACKING_LABEL }
    : campaign && appointment.addressUrl ? { url: appointment.addressUrl, label: "Ver no mapa" } : null;
  return emailContent(event, request.tutor_name, { ...message, details, action });
}

// A message of the account: a code with its validity, or the warning that contacts or data changed.
export function buildAccessEmail(purpose, { name, code, minutes, changedFields }) {
  return emailContent(purpose, name, accessMessages[purpose]({ code, minutes, changedFields }));
}

export function buildAccreditationEmail(use, { responsible_name, protocol }, publicUrl) {
  const details = protocol ? [{ label: detailLabels[NoticeField.PROTOCOL], value: String(protocol) }] : [];
  return emailContent(use, responsible_name, { ...accreditationMessages[use], details,
    action: publicUrl ? { url: publicUrl, label: "Acessar o sistema" } : null });
}

// Example data for the preview on the e-mail screen. The link only makes the tracking button appear; the preview never shows it.
const PREVIEW_REQUEST = Object.freeze({
  protocol: "000123/2026", tutor_name: "Maria", schedule_date: "2026-12-15", schedule_location_name: "Unidade de atendimento",
  schedule_address: "Rua Exemplo, 100", workflow_data: { scheduleTime: "09:00", rejectionReason: "Motivo informado pela equipe" },
  document_notice: { document: "Documento de identidade", documentStatus: "Aprovado" }, access_link: { url: "https://exemplo.invalid" },
});
const PREVIEW_ACCESS = Object.freeze({ name: "Maria", code: "123456", minutes: "10", changedFields: "e-mail, telefone" });

// What the screen shows of a message: the same builders as the sending, with example data, so the preview never drifts from what goes out.
export function buildEmailPreview(use) {
  const content = Object.hasOwn(accreditationMessages, use)
    ? buildAccreditationEmail(use, { responsible_name: PREVIEW_ACCESS.name, protocol: PREVIEW_REQUEST.protocol }, PREVIEW_REQUEST.access_link.url)
    : getEmailUse(use).kind === EmailUseKind.NOTICE ? buildNoticeEmail(use, PREVIEW_REQUEST) : buildAccessEmail(use, PREVIEW_ACCESS);
  return {
    subject: content[EmailVariable.SUBJECT],
    title: content[EmailVariable.TITLE],
    greeting: content[EmailVariable.GREETING],
    paragraphs: content[EmailVariable.PARAGRAPHS],
    details: content[EmailVariable.DETAILS] || [],
    code: content[EmailVariable.CODE] || "",
    actionLabel: content[EmailVariable.ACTION_LABEL] || "",
  };
}
