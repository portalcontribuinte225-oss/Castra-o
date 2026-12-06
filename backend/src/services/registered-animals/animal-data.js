import { createHash } from "node:crypto";
import { AnimalStatus, MicrochipDeclaration, MicrochipStatus, MICROCHIP_FORMAT_MESSAGE, isValidMicrochip, normalizeChip } from "../../../../shared/animal-contract.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { authError } from "../auth/auth-security.js";

export const ANIMAL_FIELDS = ["name", "species", "sex", "breedType", "breedDescription", "coat", "birthDate", "age", "weight",
  "dewormed", "vaccinated", "illnessHistory", "food", "neighborhood"];
export const validUuid = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export { normalizeChip } from "../../../../shared/animal-contract.js";

export function requestMicrochipDeclaration(animal) {
  const raw = animal.declaredMicrochip ?? animal.microchip ?? "";
  const hasChip = animal.hasChip;
  if (hasChip && hasChip !== MicrochipDeclaration.YES) return "";
  const chip = typeof raw === "string" ? normalizeChip(raw) : "";
  if ((raw || hasChip === MicrochipDeclaration.YES) && !isValidMicrochip(chip)) throw authError(400, MICROCHIP_FORMAT_MESSAGE);
  return chip;
}

export function withoutAnimalSize(animal) {
  if (!animal || typeof animal !== "object" || Array.isArray(animal)) return animal;
  const { size: _size, ...profile } = animal;
  return profile;
}

export function normalizeAnimalData(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw authError(400, "Dados do animal inválidos.");
  const data = Object.fromEntries(ANIMAL_FIELDS.map((key) => [key, typeof input[key] === "string" ? input[key].trim().slice(0, key === "illnessHistory" ? 2000 : 300) : ""]));
  data.breedDescription ||= typeof input.breed === "string" ? input.breed.trim().slice(0, 300) : "";
  data.coat ||= typeof input.color === "string" ? input.color.trim().slice(0, 300) : "";
  data.birthDate ||= typeof input.birth_date === "string" ? input.birth_date.trim().slice(0, 30) : "";
  const declaredMicrochip = normalizeChip(input.declaredMicrochip || input.microchip);
  if (declaredMicrochip && (declaredMicrochip.length < 4 || declaredMicrochip.length > 32)) throw authError(400, "Microchip deve ter entre 4 e 32 caracteres.");
  return { ...data, declaredMicrochip };
}

// Materializing the same source changes its id, never its source identity fingerprint.
export function animalFingerprint(input) {
  const data = normalizeAnimalData(input);
  return createHash("sha256").update(JSON.stringify({ ...data, tutorship: input.tutorship || AnimalTutorship.WITH_TUTOR })).digest("hex");
}

export function animalView(row) {
  const metadata = row.metadata || {};
  const registration = metadata.registration || {};
  const confirmed = row.microchip || "";
  const declared = metadata.declaredMicrochip || "";
  return {
    ...Object.fromEntries(ANIMAL_FIELDS.map((key) => [key, registration[key] || ""])),
    id: row.id, name: row.name || "", species: row.species || "", sex: row.sex || "",
    breed: row.breed || "", breedDescription: row.breed || registration.breedDescription || "",
    breedType: registration.breedType || "",
    coat: row.color || "", birthDate: row.birth_date || "", age: registration.age || "",
    confirmedMicrochip: confirmed, declaredMicrochip: declared, microchip: confirmed || declared,
    hasChip: confirmed || declared ? "Sim" : "Nao",
    microchipStatus: confirmed ? MicrochipStatus.CONFIRMED : declared ? MicrochipStatus.DECLARED : MicrochipStatus.ABSENT,
    tutorship: metadata.tutorship || AnimalTutorship.WITH_TUTOR,
    status: row.status || AnimalStatus.ACTIVE,
  };
}

export function requireLiveAnimal(row) {
  if (!row || row.status === AnimalStatus.DECEASED) throw authError(409, "Este animal não está disponível para uma nova solicitação.");
}

export function registrationGap(row) {
  const animal = animalView(row);
  return ["species", "sex", "breedType"].some((key) => !animal[key])
    ? "O cadastro do animal está incompleto. Procure o atendimento para conferência." : "";
}
