import type { AnyRecord } from "../../types";
import { ADOPTION_STATUS_ADOPTED, ADOPTION_STATUS_IN_PROGRESS } from "./adoption-status";

export function getAnimalGradient(animal: AnyRecord = {}) {
  if (animal.gradient) return animal.gradient;
  const gradients = ["photo-teal", "photo-sky", "photo-rose"];
  const str = String(animal.id || animal.animal_name || animal.name || "");
  const code = str.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return gradients[code % gradients.length];
}

export function normalizeAdoptionAnimal(animal: AnyRecord = {}): AnyRecord {
  const photos = Array.isArray(animal.photos)
    ? animal.photos.filter(Boolean)
    : (animal.photo_url ? [animal.photo_url] : []);
  const mainPhotoIndexRaw = Number.isInteger(animal.main_photo_index) ? animal.main_photo_index : Number(animal.mainPhotoIndex || 0);
  const mainPhotoIndex = Number.isFinite(mainPhotoIndexRaw) && mainPhotoIndexRaw >= 0 ? mainPhotoIndexRaw : 0;
  return {
    ...animal,
    name: animal.animal_name || animal.name || "",
    tone: animal.description || animal.tone || "",
    health: Array.isArray(animal.health) ? animal.health : [],
    photos,
    mainPhotoIndex,
    interests: Array.isArray(animal.interests) ? animal.interests : [],
    gradient: getAnimalGradient(animal),
  };
}

export function getAnimalPhotos(animal) {
  if (Array.isArray(animal.photos) && animal.photos.length > 0) return animal.photos;
  if (animal.photo_url) return [animal.photo_url];
  return [];
}

export function getAnimalMainPhoto(animal) {
  const photos = getAnimalPhotos(animal);
  return photos[animal.mainPhotoIndex || 0] || photos[0] || "";
}

const ADOPTION_HIGHLIGHT_DAYS = 15;

export function getAdoptionDaysInProgram(animal: AnyRecord = {}) {
  const createdAt = animal.created_at || animal.createdAt;
  if (!createdAt) return null;
  const createdDate = new Date(createdAt);
  if (Number.isNaN(createdDate.getTime())) return null;
  const diff = Date.now() - createdDate.getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

export function isAdoptionHighlighted(animal: AnyRecord = {}) {
  const days = getAdoptionDaysInProgram(animal);
  return animal.status !== ADOPTION_STATUS_ADOPTED && days !== null && days >= ADOPTION_HIGHLIGHT_DAYS;
}

export function sortAdoptionsForHighlight(animals: AnyRecord[] = []) {
  return [...animals].sort((left, right) => {
    const rightHighlight = Number(isAdoptionHighlighted(right));
    const leftHighlight = Number(isAdoptionHighlighted(left));
    if (rightHighlight !== leftHighlight) return rightHighlight - leftHighlight;
    return (getAdoptionDaysInProgram(right) || 0) - (getAdoptionDaysInProgram(left) || 0);
  });
}

export function getAdoptionStatusView(animal: AnyRecord = {}) {
  if (animal.status === ADOPTION_STATUS_ADOPTED) {
    return { label: "Adotado", className: "is-adopted" };
  }
  if (animal.status === ADOPTION_STATUS_IN_PROGRESS) {
    return { label: "Em triagem", className: "is-progress" };
  }
  return { label: "Disponivel", className: "is-available" };
}

export function getAdoptionInterestList(animal: AnyRecord = {}) {
  return Array.isArray(animal.interests) ? animal.interests : [];
}

export function formatAdoptionDate(value = "") {
  if (!value) return "";
  const parsed = new Date(String(value).includes("T") ? value : `${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("pt-BR");
}

export function adoptionAnimalKey(animal: AnyRecord) {
  return animal.id || animal.name;
}
