import type { RegisteredAnimal, ReusableDocumentCandidate } from "./registered-animal-types";
import { MicrochipDeclaration } from "../../../shared/animal-contract.js";

export function animalForRequest(animal: RegisteredAnimal) {
  const microchip = animal.confirmedMicrochip || animal.declaredMicrochip || animal.microchip || "";
  return { ...animal, breedDescription: animal.breedDescription || animal.breed || "", coat: animal.coat || "",
    hasChip: microchip ? MicrochipDeclaration.YES : MicrochipDeclaration.NO, microchip };
}

export function pickReusableDocuments(candidates: ReusableDocumentCandidate[]) {
  const selected: Record<string, ReusableDocumentCandidate> = {};
  for (const candidate of candidates) {
    if (!candidate.eligible || !candidate.reuseRef) continue;
    const previous = selected[candidate.documentId];
    if (!previous || new Date(candidate.receivedAt || 0).getTime() > new Date(previous.receivedAt || 0).getTime()) selected[candidate.documentId] = candidate;
  }
  return selected;
}
