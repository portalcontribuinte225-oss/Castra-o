import { randomUUID } from "node:crypto";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { updateAdoptionInterests } from "../repositories/adoptions.js";
import { isUuid } from "../repositories/request-tracking.js";
import { httpError } from "./http-error.js";

export function addAdoptionInterest(scope, entry) {
  const interest = { ...entry, id: randomUUID(), created_at: new Date().toISOString() };
  return updateAdoptionInterests(scope, ({ interests, status }) => {
    if (status && status !== AdoptionStatus.AVAILABLE) throw httpError(409, "Este animal não está recebendo novos interessados.");
    return { interests: [...interests, interest] };
  });
}

export function listAdoptionInterests(scope) {
  // Persist IDs for existing entries under the same lock used to add and remove interests.
  return updateAdoptionInterests(scope, ({ interests }) => {
    const ids = new Set();
    let changed = false;
    const identified = interests.map((interest) => {
      const id = interest?.id;
      if (isUuid(id) && !ids.has(id)) {
        ids.add(id);
        return interest;
      }
      changed = true;
      const newId = randomUUID();
      ids.add(newId);
      return { ...interest, id: newId };
    });
    if (changed) return { interests: identified };
  }, { returnAdoption: false });
}

export function removeAdoptionInterest(scope, interestId) {
  return updateAdoptionInterests(scope, ({ interests, selected_interest_id: selected }) => {
    if (selected === interestId) throw httpError(409, "O interessado está vinculado ao processo de adoção.");
    const remaining = interests.filter((interest) => interest?.id !== interestId);
    if (remaining.length === interests.length) return;
    return { interests: remaining };
  });
}
