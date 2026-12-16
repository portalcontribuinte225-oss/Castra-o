// Only bounded, non-personal codes are retained. Never echo provider details,
// contact names, raw descriptions or endpoint payloads to the settings page.
const explanations = Object.freeze({
  DEFERRED: "A Meta adiou a análise do aumento de limite. Consulte o Gerenciador do WhatsApp.",
  FAILED: "A Meta não aprovou o aumento de limite. Confira o motivo no Gerenciador do WhatsApp.",
  NEED_MORE_INFO: "A Meta pediu mais informações para aumentar o limite. Confira a conta empresarial.",
  ACCOUNT: "A Meta enviou um aviso sobre a conta. Confira o Gerenciador do WhatsApp.",
  SECURITY: "Evento de segurança no WhatsApp. Confira os acessos e a verificação em duas etapas.",
  QUALITY: "O número recebeu um alerta de qualidade. Confira os envios e as preferências dos contatos.",
  CATEGORY: "Mudança de categoria. Revise os modelos pausados na Meta e sincronize o catálogo. Marketing permanece bloqueado.",
  FLOW: "Alerta de funcionamento em um formulário do WhatsApp. Confira o Gerenciador do WhatsApp.",
  REVIEW: "A Meta informou uma alteração na análise da conta. Confira o status no Gerenciador do WhatsApp.",
  LIMIT: "A Meta atualizou os limites da conta. Consulte o Gerenciador do WhatsApp.",
});

export function advisory(field, value) {
  if (field === "account_alerts") {
    const info = value.alert_info;
    if (!["ACTIVE", "NONE"].includes(info?.alert_status)) return null;
    const action = /^INCREASED_CAPABILITIES_ELIGIBILITY_(DEFERRED|FAILED|NEED_MORE_INFO)$/.exec(info.alert_type)?.[1];
    return [action ? "limit" : "accountAlert", action || "ACCOUNT", info.alert_status === "ACTIVE"];
  }
  if (field === "security") return ["security", "SECURITY", true];
  if (field === "phone_number_quality_update" && ["FLAGGED", "UNFLAGGED", "DOWNGRADE", "UPGRADE"].includes(value.event)) {
    return ["phoneQuality", "QUALITY", ["FLAGGED", "DOWNGRADE"].includes(value.event)];
  }
  if (field === "business_capability_update") return ["capability", "LIMIT", true];
  if (["account_review_update", "business_status_update"].includes(field)) {
    return [field, "REVIEW", (value.decision || value.event) !== "APPROVED"];
  }
  return null;
}

const healthEvents = new Set(["ENDPOINT_AVAILABILITY", "ENDPOINT_ERROR_RATE", "ENDPOINT_LATENCY", "CLIENT_ERROR_RATE"]);
export function flowSignals(value) {
  const id = String(value.flow_id || "");
  if (!/^\d{1,25}$/.test(id)) return [];
  if (value.event === "FLOW_STATUS_CHANGE" && ["THROTTLED", "BLOCKED", "DEPRECATED", "PUBLISHED"].includes(value.new_status)) {
    return [["flow:" + id + ":status", "FLOW", value.new_status !== "PUBLISHED"]];
  }
  if (healthEvents.has(value.event)) {
    const state = value.alert_state || value.alert_status;
    if (["ACTIVE", "FIRING", "RESOLVED", "NONE", "CLEARED"].includes(state)) {
      return [["flow:" + id + ":" + value.event, "FLOW", ["ACTIVE", "FIRING"].includes(state)]];
    }
  }
  return [["flowNotice", "FLOW", true]];
}

export function advisoryText(key, flag, active) {
  if (!active) return "";
  if (key.startsWith("category/")) return explanations.CATEGORY;
  return Object.hasOwn(explanations, flag.code) ? explanations[flag.code] : "";
}

export function flowUnavailable(flags, id) {
  return Object.entries(flags || {}).some(([key, flag]) => key.startsWith("flow:" + id + ":") && flag.blocked);
}
