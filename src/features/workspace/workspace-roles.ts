import { isGlobalRole, normalizeText } from "../../utils";

export const userRoleLabels = {
  master: "Master",
  suporte: "Suporte",
  admin_municipal: "Administrador municipal",
  analista: "Analista",
  tutor: "Tutor",
  ong: "ONG",
  protetor: "Protetor",
  servidor_publico: "Servidor público",
};

export function userRoleLabel(role = "") {
  return userRoleLabels[role] || role || "Usuário";
}

export function canManageAiSettings(role = "") {
  return isGlobalRole(role) || normalizeText(role) === "admin_municipal";
}
