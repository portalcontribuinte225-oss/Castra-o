import { isProcedureRequest } from "./request-contract.js";

// Time to create a password after verifying the contact. This token cannot open a tutor session by itself.
export const REQUEST_ACCESS_TOKEN_SECONDS = 900;

// The code sent to open the page: six digits.
export const ACCESS_CODE_PATTERN = /^\d{6}$/;

export function normalizeRequestProtocol(value) {
  if (typeof value !== "string" || value.length > 32) return "";
  const protocol = value.trim().replace(/^#\s*/, "");
  return /^\d{6,10}\/\d{4}$/.test(protocol) ? protocol : "";
}

export function isPubliclyTrackableRequest(request) {
  return Boolean(request && !request.is_confidential && typeof request.request_type === "string"
    && request.request_type.trim() && isProcedureRequest(request.request_type.trim().toUpperCase()));
}

export const PublicRequestEvent = Object.freeze({
  RECEIVED: "received",
  SCHEDULE_CONFIRMED: "schedule-confirmed",
  DATE_CHANGED: "date-changed",
  COMPLETED: "completed",
  CLOSED: "closed",
  REJECTED: "rejected",
  DOCUMENTS_REVIEWED: "documents-reviewed",
  DOCUMENT_REPLACED: "document-replaced",
});

// The address that opens that page: `/?m=<municipality slug>&acessar`.
export const AccessLinkParam = Object.freeze({ MUNICIPALITY: "m", ACCESS: "acessar" });

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 80;

function readSlug(value) {
  return typeof value === "string" && value.length <= MAX_SLUG_LENGTH && SLUG_PATTERN.test(value) ? value : "";
}

// Empty when the slug is malformed.
export function buildAccessPath({ slug }) {
  const municipality = readSlug(slug);
  return municipality ? `/?${AccessLinkParam.MUNICIPALITY}=${municipality}&${AccessLinkParam.ACCESS}` : "";
}

// The whole link, on the public address of the system. Empty when that address is missing or is not http(s).
export function buildAccessUrl({ publicUrl, slug }) {
  const path = buildAccessPath({ slug });
  if (!path) return "";
  let base;
  try { base = new URL(String(publicUrl || "")); } catch { return ""; }
  return base.protocol === "https:" || base.protocol === "http:" ? `${base.origin}${path}` : "";
}

// Links from registration notices open the public protocol form in the indicated municipality.
export function readAccessLink(search) {
  const params = new URLSearchParams(typeof search === "string" ? search : "");
  if (!params.has(AccessLinkParam.ACCESS)) return null;
  return { slug: readSlug(params.get(AccessLinkParam.MUNICIPALITY)) };
}
