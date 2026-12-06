import { RequestStatus } from "./request-contract.js";

export const AccessRequesterType = Object.freeze({ ONG: "ONG", PROTECTOR: "PROTETOR" });

export const AccessRequesterDetails = Object.freeze({
  [AccessRequesterType.ONG]: { label: "ONG", sector: "ONGs", role: "ong" },
  [AccessRequesterType.PROTECTOR]: { label: "Protetor de animais", sector: "Protetores", role: "protetor" },
});

export const AccessRequestStatus = Object.freeze({ PENDING: "PENDENTE", APPROVED: "APROVADO", REJECTED: RequestStatus.REJECTED });

export const ACCREDITED_ROLES = Object.freeze(Object.values(AccessRequesterDetails).map(({ role }) => role));
export const isAccreditedRole = (role) => ACCREDITED_ROLES.includes(role);
