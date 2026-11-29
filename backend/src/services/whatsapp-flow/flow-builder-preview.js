// The interactive preview of the Flow Builder sends its own flow_token ("flows-builder-…"), which the system never created. With the
// preview switched on (only in a demonstration or local environment), such a token opens a test session in the demonstration
// municipality: every rule runs, nothing the person sends is kept.
const BUILDER_TOKEN_PATTERN = /^flows-builder-[A-Za-z0-9]{1,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOW_VARIABLE = "WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN";
const MUNICIPALITY_VARIABLE = "WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID";

// A fictitious mobile phone (11 digits, area code and the 9, without the country code) for the preview's sessions.
export const BUILDER_PREVIEW_PHONE = "48900000000";
// The protocol a preview shows: the number the request would have taken, marked as a test.
export const BUILDER_PREVIEW_PROTOCOL_PREFIX = "TESTE-";

export const isBuilderToken = (token) => typeof token === "string" && BUILDER_TOKEN_PATTERN.test(token);

let warnedInvalidMunicipality = false;

// Off unless the variable says "true" and names the demonstration municipality by its id; a wrong id keeps it off, said once.
export function readBuilderPreview(env = process.env) {
  if (String(env?.[ALLOW_VARIABLE] ?? "").trim() !== "true") return { enabled: false, municipalityId: "" };
  const municipalityId = String(env?.[MUNICIPALITY_VARIABLE] ?? "").trim();
  if (UUID_PATTERN.test(municipalityId)) return { enabled: true, municipalityId };
  if (!warnedInvalidMunicipality) {
    warnedInvalidMunicipality = true;
    console.warn(`[whatsapp-flow] ${MUNICIPALITY_VARIABLE} ausente ou inválida: a Prévia do Flow Builder fica desligada.`);
  }
  return { enabled: false, municipalityId: "" };
}

export const isPreviewToken = (token, preview) => preview?.enabled === true && isBuilderToken(token);
