import { randomUUID } from "node:crypto";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { updateAdoptionInterests } from "../repositories/adoptions.js";
import { isUuid } from "../repositories/request-tracking.js";

export function addAdoptionInterest(scope, entry) {
  const interest = { ...entry, id: randomUUID(), created_at: new Date().toISOString() };
  return updateAdoptionInterests(scope, ({ interests, status }) => ({
    interests: [...interests, interest],
    status: status === AdoptionStatus.ADOPTED ? status : AdoptionStatus.IN_PROGRESS,
  }));
}

export function listAdoptionInterests(scope) {
  // Persist IDs for existing entries under the same lock used to add and remove interests.
  return updateAdoptionInterests(scope, ({ interests, status }) => {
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
    if (changed) return { interests: identified, status };
  }, { returnAdoption: false });
}

export function removeAdoptionInterest(scope, interestId) {
  return updateAdoptionInterests(scope, ({ interests, status }) => {
    const remaining = interests.filter((interest) => interest?.id !== interestId);
    if (remaining.length === interests.length) return;
    return {
      interests: remaining,
      status: remaining.length === 0 && status === AdoptionStatus.IN_PROGRESS ? AdoptionStatus.AVAILABLE : status,
    };
  });
}
