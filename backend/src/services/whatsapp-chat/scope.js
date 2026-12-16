import { FUNDAI_SLUG } from "../whatsapp-flow/flow-contract.js";
import { flowSessionPhone } from "../whatsapp-flow/flow-session.js";

export function chatPhone(phone) {
  const digits = String(phone);
  return flowSessionPhone(/^55\d{10}$/.test(digits) ? digits.slice(0, 4) + "9" + digits.slice(4) : digits);
}

export const isFundaiAccount = wabaId => String(wabaId) === "1128752859860519";

export const isFundai = (slug, wabaId) => slug === FUNDAI_SLUG && isFundaiAccount(wabaId);

export function chatConfigured({ slug, wabaId, start }) {
  return isFundai(slug, wabaId) && Boolean(start && !start.flowId);
}

export function chatInput(message) {
  const { type, interactive } = message;
  return {
    id: interactive?.button_reply?.id || interactive?.list_reply?.id || "",
    text: type === "text" ? String(message.text?.body || "").trim().slice(0, 300) : "",
    withheld: message.image?.withheld === true || message.document?.withheld === true,
    mediaId: ["image", "document"].includes(type) ? message[type]?.id : undefined,
  };
}

export function chatEnabled(scope) {
  return chatConfigured(scope) && Boolean(chatPhone(scope.phone));
}
