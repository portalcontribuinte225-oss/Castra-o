// The stages of an animal in the adoption program, as the adoption screen stores them.
export const AdoptionStatus = Object.freeze({
  AVAILABLE: "disponivel",
  IN_PROGRESS: "em_adocao",
  ADOPTED: "adotado",
});

export const AdoptionProcessAction = Object.freeze({ START: "start", CANCEL: "cancel", COMPLETE: "complete" });
export const AdoptionInterestStatus = Object.freeze({ SELECTED: "selected", NOT_SELECTED: "not_selected" });
export const AdoptionVisitStatus = Object.freeze({
  PENDING: "pending", CONFIRMED: "confirmed", CANCELLED: "cancelled", NO_ADOPTION: "no_adoption", COMPLETED: "completed",
});
export const ACTIVE_ADOPTION_VISITS = Object.freeze([AdoptionVisitStatus.PENDING, AdoptionVisitStatus.CONFIRMED]);
export const isActiveAdoptionVisit = (status) => ACTIVE_ADOPTION_VISITS.includes(status);
export const ADOPTION_VISIT_CONFIRM_PATH = "/confirmar-visita-adocao";
export const ADOPTION_VISIT_TEMPLATE_USE = "adoption_visit_invitation";
export const ADOPTION_REQUEST_SOURCE_LABEL = "Núcleo de adoção";
export const AdoptionVisitEvent = Object.freeze({ BOOKED: "visit_booked", RESCHEDULED: "visit_rescheduled" });

export function adoptionVisitBooking({ date, occurrenceKey, time }) {
  return { date, occurrenceKey, slotTime: time, count: 1, exactSlot: true, requireOccurrence: true };
}
export const ADOPTION_OPERATOR_ROLES = Object.freeze(["admin_municipal", "analista", "servidor_publico"]);
export const ADOPTION_SETTINGS_KEY = "castragestao:adoption-settings";

export function parseAdoptionAgeMonths(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,4})\s*(m[eê]s(?:es)?|anos?)$/i);
  if (!match) return null;
  const months = Number(match[1]) * (match[2].toLowerCase().startsWith("ano") ? 12 : 1);
  return months <= 1200 ? months : null;
}

export function formatAdoptionAgeMonths(months) {
  if (months === null || months === undefined) return "";
  if (months > 0 && months % 12 === 0) return `${months / 12} ${months === 12 ? "ano" : "anos"}`;
  return `${months} ${months === 1 ? "mês" : "meses"}`;
}

// The largest photo the adoption form accepts.
export const MAX_ADOPTION_PHOTO_BYTES = 2 * 1024 * 1024;

// The public address of an animal for adoption: the share button builds it and the server answers it with a preview.
export const FUNDAI_SLUG = "padrao";
const galleryPath = "/adocao";
export const FUNDAI_GALLERY_PATH = galleryPath + "?m=" + FUNDAI_SLUG;
export const ADOPTION_SHARE_PREFIX = galleryPath + "/";

export function isFundaiGalleryLink({ pathname, search }) {
  const slugs = new URLSearchParams(search).getAll("m");
  return pathname === galleryPath && slugs.length === 1 && slugs[0] === FUNDAI_SLUG;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function adoptionSharePath(id) {
  return `${ADOPTION_SHARE_PREFIX}${encodeURIComponent(String(id || ""))}`;
}

// The animal an opened address points to, or "" when it is not an adoption link.
export function readAdoptionShareId(pathname) {
  const match = /^\/adocao\/([^/?#]+)\/?$/.exec(String(pathname || ""));
  if (!match) return "";
  try {
    const id = decodeURIComponent(match[1]);
    return UUID_PATTERN.test(id) ? id : "";
  } catch {
    return "";
  }
}
