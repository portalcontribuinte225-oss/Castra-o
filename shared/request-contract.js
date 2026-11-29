export const RequestStatus = Object.freeze({
  NEW: "NOVA", SCHEDULED: "AGENDADA", COMPLETED: "REALIZADA", CANCELLED: "CANCELADA", REJECTED: "INDEFERIDA",
});
export const LEGACY_REJECTION_CANCEL_REASON = "Indeferido";

export function requestStatusOf(request) {
  const reason = request?.workflow_data?.cancelReason ?? request?.workflowData?.cancelReason ?? request?.cancel_reason;
  return request?.status === RequestStatus.CANCELLED && reason === LEGACY_REJECTION_CANCEL_REASON
    ? RequestStatus.REJECTED : request?.status;
}

// Who registered the request: the person, on the public form or on WhatsApp, or the staff, at the counter. Only the staff's is internal:
// a request made on WhatsApp follows every rule of a public one.
export const RequestOrigin = Object.freeze({ PUBLIC: "PUBLICA", INTERNAL: "INTERNA", WHATSAPP: "WHATSAPP" });
// The marks a request carries besides its status: assigned to someone, rescheduled, or made from an animal's microchip, death or transfer.
export const RequestTag = Object.freeze({
  ASSIGNED: "ATRIBUIDA", RESCHEDULED: "REAGENDADA", MICROCHIP: "MICROCHIP", DEATH: "OBITO", TRANSFER: "TROCA_TUTOR",
});
export const REQUEST_CONTACT_CPF_KEY = "requestContactCpf";

export function withoutRequestContactCpf(workflow) {
  if (!workflow || !Object.hasOwn(workflow, REQUEST_CONTACT_CPF_KEY)) return workflow;
  const { [REQUEST_CONTACT_CPF_KEY]: _contactCpf, ...visible } = workflow;
  return visible;
}

export const RequestKind = Object.freeze({
  PROCEDURE: "PROCEDIMENTO", DEATH: "ANIMAL_OBITO", TRANSFER: "TROCA_TUTOR",
  // Reserved for recognizing retired records already stored in the database.
  COMPLAINT: "DENUNCIA",
});
export const NON_PROCEDURE_REQUEST_KINDS = Object.freeze([RequestKind.DEATH, RequestKind.TRANSFER, RequestKind.COMPLAINT]);

export function isRetiredRequest(request) {
  return request?.request_type === RequestKind.COMPLAINT;
}

export function isProcedureRequest(kind) {
  return !NON_PROCEDURE_REQUEST_KINDS.includes(kind);
}
