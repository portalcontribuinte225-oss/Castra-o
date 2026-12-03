import { REQUESTS_MENU_ITEM } from "../../../shared/staff-notifications-contract.js";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";

const storageKey = "castragestao:workspace-navigation";
const defaultLocation = { view: REQUESTS_MENU_ITEM };

export type WorkspaceLocation = {
  view: string;
  configArea?: string;
  configTab?: string;
  clinicalRecord?: { municipalityId: string; animalId: string };
};

export function readWorkspaceLocation(userId?: string): WorkspaceLocation {
  if (!userId) return defaultLocation;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    if (saved?.userId !== userId || typeof saved.location?.view !== "string") return defaultLocation;
    const { view, configArea, configTab, clinicalRecord } = saved.location;
    return {
      view,
      configArea: typeof configArea === "string" ? configArea : undefined,
      configTab: typeof configTab === "string" ? configTab : undefined,
      clinicalRecord: typeof clinicalRecord?.municipalityId === "string" && typeof clinicalRecord.animalId === "string"
        ? { municipalityId: clinicalRecord.municipalityId, animalId: clinicalRecord.animalId }
        : undefined,
    };
  } catch {
    return defaultLocation;
  }
}

export function saveWorkspaceLocation(userId: string, location: WorkspaceLocation) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify({ userId, location }));
  } catch {
    // Navigation still works when browser storage is unavailable.
  }
}

export function clearWorkspaceLocation() {
  try { sessionStorage.removeItem(storageKey); } catch { /* Browser storage may be unavailable. */ }
}

export function resolveWorkspaceView(view: string, allowedViews: string[]) {
  if (allowedViews.includes(view)) return view;
  return allowedViews.includes(REQUESTS_MENU_ITEM) ? REQUESTS_MENU_ITEM : allowedViews[0] || "";
}

export function selectedClinicalAnimal(location: WorkspaceLocation, municipalityId: string) {
  return location.view === ClinicalRecordPermission.READ && location.clinicalRecord?.municipalityId === municipalityId
    ? location.clinicalRecord.animalId : "";
}
