import { NoticeField, NotificationEvent, rejectionReasonText } from "../../../../shared/notification-contract.js";
import { RequestKind, RequestStatus } from "../../../../shared/request-contract.js";
import { DocumentReviewStatus, RequestDocumentStage } from "../../../../shared/document-reuse-contract.js";
import { displayScheduleDate } from "../../../../shared/schedule-contract.js";
import { WhatsappTemplateField } from "../../../../shared/whatsapp-templates-contract.js";

const requestTypeNames = new Map([
  [RequestKind.DEATH, "comunicação de óbito"],
  [RequestKind.TRANSFER, "troca de tutor"],
]);
export const rejectionGuidance = "Se tiver dúvidas, fale com a equipe do município.";
const whatsappFieldDefaults = Object.freeze({
  [NoticeField.SCHEDULE_DATE]: "data a confirmar",
  [NoticeField.SCHEDULE_TIME]: "hora a confirmar",
  [NoticeField.SCHEDULE_LOCATION_NAME]: "local a confirmar",
  [NoticeField.SCHEDULE_ADDRESS]: "endereço a confirmar",
  [NoticeField.DOCUMENT_NAME]: "Documento",
  [NoticeField.DOCUMENT_STATUS]: "Analisado",
  [NoticeField.REJECTION_REASON]: "o pedido não atende aos critérios de atendimento",
});

export function rejectionNoticeFields(request) {
  const kind = typeof request.request_type === "string" && request.request_type.trim();
  const type = request.notification_request_type || requestTypeNames.get(kind)
    || (kind && kind !== RequestKind.PROCEDURE ? kind : "procedimento");
  const reason = rejectionReasonText(request.workflow_data || request.workflowData);
  return { type, reason };
}

function requestIdentification(type, protocol) {
  return `Seu pedido de ${type}${protocol ? ` (protocolo ${protocol})` : ""}`;
}

export function documentReviewNotice(documents, documentStage) {
  const approved = documents.filter(({ status }) => status === DocumentReviewStatus.APPROVED).length;
  const rejected = documents.length - approved;
  if (documentStage === RequestDocumentStage.APPROVED && !rejected) {
    return { document: "Documentos obrigatórios", documentStatus: "Aprovados" };
  }
  const document = documents.map(({ documentName }) => documentName || "Documento").join(", ");
  const result = documents.length === 1
    ? approved ? "Aprovado" : "Precisa de correção"
    : [approved ? `${approved} ${approved === 1 ? "aprovado" : "aprovados"}` : "",
      rejected ? `${rejected} com correção pendente` : ""].filter(Boolean).join(" e ");
  const documentStatus = documentStage === RequestDocumentStage.APPROVED ? `${result}. Obrigatórios aprovados` : result;
  return { document, documentStatus };
}

export function notificationSchedule(request) {
  const workflow = request.workflow_data || request.workflowData || {};
  return {
    date: displayScheduleDate(request.schedule_date || request.preferredSchedule || request.appointment),
    time: workflow.scheduleSlotTime || workflow.scheduleTime || request.schedule_slot_time || request.schedule_time || request.scheduleSlotTime || request.scheduleTime || "",
    location: request.schedule_location_name || request.scheduleLocationName || "",
  };
}

function registrationNoticeDetails(request) {
  return { confirmed: request.status === RequestStatus.SCHEDULED, trackingUrl: request.access_link?.url };
}

// Only request data that can be sent to the applicant is available to templates.
export function notificationRequestFields(request) {
  const { date, time, location } = notificationSchedule(request);
  const { type, reason } = rejectionNoticeFields(request);
  const { confirmed, trackingUrl } = registrationNoticeDetails(request);
  return {
    [NoticeField.PROTOCOL]: request.protocol,
    [NoticeField.SCHEDULE_DATE]: date,
    [NoticeField.SCHEDULE_TIME]: time,
    [NoticeField.SCHEDULE_LOCATION_NAME]: location,
    [NoticeField.SCHEDULE_ADDRESS]: request.schedule_address || request.scheduleAddress,
    [NoticeField.SCHEDULE_CONFIRMED]: confirmed,
    [NoticeField.TRACKING_URL]: trackingUrl,
    [NoticeField.DOCUMENT_NAME]: request.document_notice?.document,
    [NoticeField.DOCUMENT_STATUS]: request.document_notice?.documentStatus,
    [NoticeField.REQUEST_TYPE]: type,
    [NoticeField.REJECTION_REASON]: reason,
  };
}

export function whatsappNoticeFields(request) {
  const data = notificationRequestFields(request);
  const values = {
    ...data,
    [WhatsappTemplateField.TUTOR_NAME]: request.tutor_name || "Solicitante",
    [WhatsappTemplateField.SCHEDULE_ADDRESS_URL]: request.schedule_address_url || request.scheduleAddressUrl || "link indisponível",
    [WhatsappTemplateField.ANIMAL_NAME]: request.animal_name || "animal",
    [WhatsappTemplateField.SPECIES]: request.species || "espécie não informada",
    [WhatsappTemplateField.CITY]: request.city || request.schedule_municipality || "município não informado",
    [WhatsappTemplateField.NOTIFICATION_MESSAGE]: request.notification_message || "Há uma atualização na solicitação.",
    [WhatsappTemplateField.REQUEST_IDENTIFICATION]: requestIdentification(data[NoticeField.REQUEST_TYPE], data[NoticeField.PROTOCOL]),
    [WhatsappTemplateField.GUIDANCE]: rejectionGuidance,
    [WhatsappTemplateField.CHANGED_FIELDS]: request[WhatsappTemplateField.CHANGED_FIELDS] || "contato",
    [WhatsappTemplateField.CONTACT_NAME]: request[WhatsappTemplateField.CONTACT_NAME] || "cidadão",
    [WhatsappTemplateField.VISIT_CONFIRMATION_URL]: request[WhatsappTemplateField.VISIT_CONFIRMATION_URL] || "",
  };
  for (const [field, fallback] of Object.entries(whatsappFieldDefaults)) {
    values[field] ||= fallback;
  }
  return Object.fromEntries(Object.values(WhatsappTemplateField).map((field) => [field, String(values[field] ?? "")]));
}

function visit({ date, time, location }) {
  return `${date ? ` em ${date}` : ""}${time ? `${date ? "," : ""} às ${time}` : ""}${location ? `${date || time ? "," : ""} em ${location}` : ""}`;
}

function registeredNoticeText(request, protocol) {
  const schedule = visit(notificationSchedule(request));
  const { confirmed, trackingUrl } = registrationNoticeDetails(request);
  const appointment = schedule ? ` ${confirmed ? "Agendamento confirmado" : "Horário solicitado"}${schedule}.` : "";
  const review = confirmed ? "" : " Sua solicitação está em análise.";
  const access = trackingUrl ? ` Para acompanhar com o protocolo, acesse: ${trackingUrl}` : "";
  return `Solicitação registrada. Protocolo: ${protocol}.${appointment}${review}${access}`;
}

const whatsappNoticeTexts = Object.freeze({
  [NotificationEvent.REQUEST_REGISTERED]: registeredNoticeText,
  [NotificationEvent.DOCUMENTS_REVIEWED]: (request, protocol) => {
    const fields = whatsappNoticeFields(request);
    const document = fields[NoticeField.DOCUMENT_NAME];
    const status = fields[NoticeField.DOCUMENT_STATUS];
    return `Há uma atualização na análise dos documentos da sua solicitação ${protocol}. ${document} · ${status}. Acesse o sistema para acompanhar sua solicitação.`;
  },
  [NotificationEvent.SCHEDULE_CONFIRMED]: (request, protocol) => `Seu agendamento foi confirmado${visit(notificationSchedule(request))}. Protocolo: ${protocol}.`,
  [NotificationEvent.SCHEDULE_REMINDER]: (request, protocol) => `Lembrete do seu atendimento de amanhã${visit(notificationSchedule(request))}. Siga as orientações da equipe. Protocolo: ${protocol}.`,
  [NotificationEvent.SCHEDULE_CHANGED]: (request, protocol) => `Seu agendamento foi alterado${visit(notificationSchedule(request))}. Protocolo: ${protocol}.`,
  [NotificationEvent.NO_SHOW]: (request, protocol) => `Registramos não comparecimento no atendimento${visit(notificationSchedule(request))}. Para mais informações, fale com nossa equipe. Protocolo: ${protocol}.`,
  [NotificationEvent.COMPLETED]: (_request, protocol) => `Seu atendimento foi concluído. Protocolo: ${protocol}.`,
  [NotificationEvent.REQUEST_REJECTED]: (request) => {
    const { type, reason } = rejectionNoticeFields(request);
    return `${requestIdentification(type, request.protocol)} foi analisado e não foi aprovado.${reason ? ` Motivo: ${reason}.` : ""} ${rejectionGuidance}`;
  },
});

// Existing WhatsApp templates can map a numbered variable to the complete notice.
export function buildWhatsappNoticeText(event, request) {
  const protocol = String(request.protocol || "");
  return whatsappNoticeTexts[event]?.(request, protocol) || `Há uma atualização na solicitação. Protocolo: ${protocol}.`;
}
