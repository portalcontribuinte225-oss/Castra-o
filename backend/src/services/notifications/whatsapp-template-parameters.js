import { whatsappNoticeFields } from "./notification-message.js";

const MAX_PARAMETER_LENGTH = 1024;
const EMPTY_PARAMETER = "não informado";

// The Cloud API rejects line breaks, tabs and long runs of spaces inside body parameters.
function parameterText(value) {
  return String(value).replace(/\s+/g, " ").trim().slice(0, MAX_PARAMETER_LENGTH) || EMPTY_PARAMETER;
}

// `fields` is the field of each numbered variable, as the template was configured or in the use's own order: parameter n receives fields[n - 1].
export function buildBodyComponents(fields, request) {
  const values = whatsappNoticeFields(request);
  const parameters = fields.map((field) => ({ type: "text", text: parameterText(Object.hasOwn(values, field) ? values[field] : "") }));
  return parameters.length ? [{ type: "body", parameters }] : [];
}

// The text the citizen received: the approved body with each {{n}} replaced by the parameter sent for it.
export function renderTemplateBody(bodyText, components) {
  const parameters = components.find((component) => component.type === "body")?.parameters || [];
  return String(bodyText || "").replace(/\{\{(\d+)\}\}/g, (match, position) => parameters[Number(position) - 1]?.text ?? match);
}

// What each field shows in the preview of a template being configured, from an example request.
export function previewFieldValues() {
  return whatsappNoticeFields(previewRequest());
}

export function previewRequest() {
  return {
    tutor_name: "Maria Silva", protocol: "123/2026", schedule_date: "2026-11-20", schedule_time: "09:00",
    schedule_location_name: "Unidade Veterinária Municipal", schedule_address: "Rua das Flores, 100",
    animal_name: "Rex", species: "Cão", city: "Município", changed_fields: "telefone", contact_name: "Maria Silva",
    visit_confirmation_url: "https://exemplo.com.br/confirmar-visita-adocao",
    document_notice: { document: "Comprovante de residência", documentStatus: "Precisa de correção" },
  };
}
