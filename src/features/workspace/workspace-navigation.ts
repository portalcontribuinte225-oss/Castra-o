import { REQUESTS_MENU_ITEM } from "../../../shared/staff-notifications-contract.js";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";
import { hasWorkspaceConfig, LEGACY_ENVIRONMENT_CONFIG_ITEM, SettingsScreen, WORKSPACE_SETTINGS_SECTIONS, WorkspaceMenu } from "../../../shared/config-permission-contract.js";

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
    return restoreSettingsLocation({
      view,
      configArea: typeof configArea === "string" ? configArea : undefined,
      configTab: typeof configTab === "string" ? configTab : undefined,
      clinicalRecord: typeof clinicalRecord?.municipalityId === "string" && typeof clinicalRecord.animalId === "string"
        ? { municipalityId: clinicalRecord.municipalityId, animalId: clinicalRecord.animalId }
        : undefined,
    });
  } catch {
    return defaultLocation;
  }
}

function restoreSettingsLocation(location: WorkspaceLocation): WorkspaceLocation {
  if (location.view !== WorkspaceMenu.SETTINGS) return location;
  const { configArea, configTab } = location;
  const current = WORKSPACE_SETTINGS_SECTIONS.find(({ id }) => id === configArea);
  if (current) {
    const screen = current.screens.find(({ id }) => id === configTab) ?? current.screens[0];
    return { ...location, configTab: screen.id };
  }

  const previousScreen = configArea === LEGACY_ENVIRONMENT_CONFIG_ITEM ? configTab || SettingsScreen.SCHEDULE_RULES : configArea;
  const section = WORKSPACE_SETTINGS_SECTIONS.find(({ screens }) => screens.some(({ id }) => id === previousScreen));
  return section ? { ...location, configArea: section.id, configTab: previousScreen } : location;
}

export function visibleSettingsSections(isAdministrator: boolean, group?: Record<string, unknown>) {
  return WORKSPACE_SETTINGS_SECTIONS.map((section) => ({
    ...section,
    screens: section.screens.filter(({ permission, administratorOnly }) =>
      (!administratorOnly || isAdministrator) && (group ? hasWorkspaceConfig(group, permission) : isAdministrator)),
  })).filter(({ screens }) => screens.length > 0);
}

export function resolveSettingsLocation(location: WorkspaceLocation, sections: ReturnType<typeof visibleSettingsSections>) {
  const section = sections.find(({ id }) => id === location.configArea) ?? sections[0];
  const screen = section?.screens.find(({ id }) => id === location.configTab) ?? section?.screens[0];
  return { section, screen };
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
