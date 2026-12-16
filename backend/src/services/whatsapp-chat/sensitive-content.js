import { renderTemplateBody } from "../notifications/whatsapp-template-parameters.js";

export const hiddenNumber = "[número ocultado]";

// Apply only to displayed content, never destinations, opaque IDs, receipt keys,
// Flow tokens or authentication metadata. Protocols use a slash, not a dash.
const numbers = /(?<!\d)(?:\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}|\d(?:[.\s-]?\d){10,18})(?!\d)/gu;
const labeled = /(\b(?:rg|cnh|cpf|identidade|conta(?: corrente| bancária)?|ag[eê]ncia bancária|cart[aã]o)\b(?:\s*(?:n[º°o]?|n[uú]mero|[=:._#-])){0,4}\s*)\d(?:[.\s/-]?\d){3,18}(?:-?[xX])?/giu;
const credentials = /\b(?:senha|password|cvv|cvc|pin)(?:\s*[:=]\s*[^\s,;]+|\s+\d{3,12}\b)/giu;
const formattedId = /\b\d{2}\.\d{3}\.\d{3}-[\dxX]\b/g;

export function maskNumbers(text) {
  if (typeof text !== "string") return text;
  const normalized = text.normalize("NFKC").replace(/[\u200B-\u200F\u2060\uFEFF]/g, "");
  const filtered = normalized.replace(labeled, "$1" + hiddenNumber).replace(credentials, hiddenNumber)
    .replace(formattedId, hiddenNumber).replace(numbers, hiddenNumber);
  return filtered === normalized ? text : filtered;
}

export function confidentialText(text) {
  if (typeof text !== "string") return false;
  if (maskNumbers(text) !== text) return true;
  if (!text.includes("%")) return false;
  try {
    const decoded = decodeURIComponent(text);
    return maskNumbers(decoded) !== decoded;
  } catch { return false; }
}

function protectedParameters(components) {
  return components?.some(part => part.parameters?.some(param => confidentialText(param.text)
    || confidentialText(param.payload) || confidentialText(param.document?.filename)
    || confidentialText(param.document?.caption) || confidentialText(param.image?.caption))) || false;
}

export function confidentialTemplate(template, components) {
  return protectedParameters(components) || confidentialText(renderTemplateBody(template?.bodyText, components || []));
}

export function confidentialMessage(body) {
  const card = body.interactive;
  const action = card?.action;
  const details = action?.parameters;
  const media = body.image || body.document || body.video;
  const fields = [body.text?.body, media?.filename, media?.caption, card?.body?.text, card?.header?.text,
    card?.footer?.text, action?.button, details?.display_text, details?.url, details?.flow_cta];
  for (const item of action?.buttons || []) fields.push(item.reply?.title);
  for (const section of action?.sections || []) {
    fields.push(section.title);
    for (const row of section.rows || []) fields.push(row.title, row.description);
  }
  return fields.some(confidentialText) || protectedParameters(body.template?.components);
}
