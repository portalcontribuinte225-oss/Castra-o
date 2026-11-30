import { WhatsappStartMode } from "../../../../shared/whatsapp-start-contract.js";
import { isFlowId } from "../whatsapp-flow/flow-contract.js";
import { flowSessionPhone } from "../whatsapp-flow/flow-session.js";

export function readStartSettings(value) {
  if (!value || !isFlowId(value.flowId)) return null;
  if (value.mode === WhatsappStartMode.PUBLISHED) return { mode: value.mode, flowId: value.flowId };
  if (value.mode !== WhatsappStartMode.DRAFT || !Array.isArray(value.testPhones)) return null;
  const phones = value.testPhones.map((phone) => typeof phone === "string" ? flowSessionPhone(phone) : "");
  if (!phones.length || phones.some((phone) => !phone)) return null;
  return { mode: value.mode, flowId: value.flowId, testPhones: [...new Set(phones)] };
}

export function startSettingsForContact(value, phone) {
  const settings = readStartSettings(value);
  if (settings?.mode === WhatsappStartMode.DRAFT && !settings.testPhones.includes(flowSessionPhone(phone))) return null;
  return settings;
}
