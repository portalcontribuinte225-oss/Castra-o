import { RequestStatus } from "./request-contract.js";

export const AccessRequestStatus = Object.freeze({ PENDING: "PENDENTE", APPROVED: "APROVADO", REJECTED: RequestStatus.REJECTED });

export function accessRequestStatusOf(status) {
  return status === "RECUSADO" ? AccessRequestStatus.REJECTED : status;
}
