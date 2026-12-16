import { afterEach, expect, it, vi } from "vitest";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";
import { LEGACY_ENVIRONMENT_CONFIG_ITEM, SettingsScreen, WorkspaceConfig, WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { REQUESTS_MENU_ITEM } from "../../../shared/staff-notifications-contract.js";
import { clearWorkspaceLocation, readWorkspaceLocation, resolveSettingsLocation, resolveWorkspaceView, saveWorkspaceLocation, selectedClinicalAnimal, visibleSettingsSections } from "./workspace-navigation";

function stubSessionStorage() {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  return items;
}

afterEach(() => vi.unstubAllGlobals());

it("restores the clinical record for the same staff member and municipality after reload", () => {
  stubSessionStorage();
  const view = ClinicalRecordPermission.READ;
  saveWorkspaceLocation("user-a", { view, clinicalRecord: { municipalityId: "city-a", animalId: "animal-a" } });
  const restored = readWorkspaceLocation("user-a");

  expect(resolveWorkspaceView(restored.view, [REQUESTS_MENU_ITEM, view])).toBe(view);
  expect(selectedClinicalAnimal(restored, "city-a")).toBe("animal-a");
  expect(selectedClinicalAnimal(restored, "city-b")).toBe("");
  expect(readWorkspaceLocation("user-b").view).toBe(REQUESTS_MENU_ITEM);
  clearWorkspaceLocation();
  expect(readWorkspaceLocation("user-a").view).toBe(REQUESTS_MENU_ITEM);
});

it("falls back to an authorized area when access to the restored view is removed", () => {
  const savedView = ClinicalRecordPermission.READ;
  expect(resolveWorkspaceView(savedView, ["agenda", REQUESTS_MENU_ITEM])).toBe(REQUESTS_MENU_ITEM);
  expect(resolveWorkspaceView(savedView, ["agenda"])).toBe("agenda");
  expect(resolveWorkspaceView(savedView, [])).toBe("");
});

it("restores the settings tab in its new section and tolerates corrupt storage", () => {
  const items = stubSessionStorage();
  for (const [configArea, configTab, targetArea, targetScreen] of [
    [LEGACY_ENVIRONMENT_CONFIG_ITEM, SettingsScreen.BREEDS, WorkspaceConfig.ANIMAL_CLASSIFICATION, SettingsScreen.BREEDS],
    [LEGACY_ENVIRONMENT_CONFIG_ITEM, SettingsScreen.SCHEDULE_RULES, SettingsScreen.SCHEDULE_RULES, SettingsScreen.SCHEDULE_RULES],
    [LEGACY_ENVIRONMENT_CONFIG_ITEM, SettingsScreen.DOCUMENT_TYPES, WorkspaceConfig.REQUEST_SETTINGS, SettingsScreen.DOCUMENT_TYPES],
    [LEGACY_ENVIRONMENT_CONFIG_ITEM, SettingsScreen.NEIGHBORHOODS, "municipality", SettingsScreen.NEIGHBORHOODS],
    [SettingsScreen.SECTORS, undefined, "staff-settings", SettingsScreen.SECTORS],
    [WorkspaceConfig.ATTENDANCE, WorkspaceConfig.ATTENDANCE, WorkspaceConfig.ATTENDANCE, SettingsScreen.ATTENDANCE_MENU],
    [WorkspaceConfig.ATTENDANCE, undefined, WorkspaceConfig.ATTENDANCE, SettingsScreen.ATTENDANCE_MENU],
    [WorkspaceConfig.ATTENDANCE, "invalid", WorkspaceConfig.ATTENDANCE, SettingsScreen.ATTENDANCE_MENU],
    [SettingsScreen.ATTENDANCE_MENU, undefined, WorkspaceConfig.ATTENDANCE, SettingsScreen.ATTENDANCE_MENU],
  ]) {
    saveWorkspaceLocation("user-a", { view: WorkspaceMenu.SETTINGS, configArea, configTab });
    expect(readWorkspaceLocation("user-a")).toMatchObject({ configArea: targetArea, configTab: targetScreen });
  }
  for (const key of items.keys()) items.set(key, "invalid json");
  expect(readWorkspaceLocation("user-a").view).toBe(REQUESTS_MENU_ITEM);
});

it("lists settings in setup order and exposes standalone screens directly", () => {
  const sections = visibleSettingsSections(true);
  expect(sections.map(({ label }) => label)).toEqual(["Município", "Equipe e acessos", "Classificação animal", "Solicitações",
    "Regras de agenda", "Medicamentos", "Integrações", "Central de Atendimento"]);
  expect(sections[1].screens.map(({ id }) => id)).toEqual([SettingsScreen.SECTORS, SettingsScreen.PERMISSIONS, SettingsScreen.USERS]);
  expect(sections.filter(({ direct }) => direct).map(({ id }) => id)).toEqual([SettingsScreen.SCHEDULE_RULES, SettingsScreen.MEDICATIONS]);
});

it("restores each attendance submenu only while the shared permission is granted", () => {
  stubSessionStorage();
  const group = { allowedMenuItems: [WorkspaceMenu.SETTINGS], allowedConfigItems: [WorkspaceConfig.ATTENDANCE] };
  const sections = visibleSettingsSections(false, group);
  expect(sections).toHaveLength(1);
  const [central] = sections;
  expect(central).toMatchObject({ id: WorkspaceConfig.ATTENDANCE, direct: false });
  expect(central.screens.map(({ id, label }) => [id, label])).toEqual([
    [SettingsScreen.ATTENDANCE_MENU, "Menu"],
    [SettingsScreen.ATTENDANCE_HOURS, "Horários"],
    [SettingsScreen.ATTENDANCE_MESSAGES, "Mensagens automáticas"],
    [SettingsScreen.ATTENDANCE_INACTIVITY, "Inatividade"],
  ]);
  const restricted = visibleSettingsSections(false, { ...group, allowedConfigItems: [WorkspaceConfig.EMAIL] });
  for (const screen of central.screens) {
    saveWorkspaceLocation("staff", { view: WorkspaceMenu.SETTINGS, configArea: central.id, configTab: screen.id });
    const saved = readWorkspaceLocation("staff");
    expect(resolveSettingsLocation(saved, sections).screen).toBe(screen);
    expect(resolveSettingsLocation(saved, restricted).screen?.id).toBe(SettingsScreen.EMAIL);
  }
  expect(visibleSettingsSections(false, { ...group, allowedMenuItems: [] })).toEqual([]);
});

it("filters independent grants and the role, then falls back to a permitted screen", () => {
  const group = { allowedMenuItems: [WorkspaceMenu.SETTINGS], allowedConfigItems: [WorkspaceConfig.NEIGHBORHOODS, WorkspaceConfig.EMAIL] };
  const location = { view: WorkspaceMenu.SETTINGS, configArea: "municipality", configTab: SettingsScreen.GENERAL_DATA };
  const adminSections = visibleSettingsSections(true, group);
  expect(adminSections.map(({ screens }) => screens.map(({ id }) => id))).toEqual([[SettingsScreen.NEIGHBORHOODS], [SettingsScreen.EMAIL]]);
  expect(resolveSettingsLocation(location, adminSections).screen?.id).toBe(SettingsScreen.NEIGHBORHOODS);
  expect(resolveSettingsLocation(location, visibleSettingsSections(false, group)).screen?.id).toBe(SettingsScreen.EMAIL);
  expect(resolveSettingsLocation(location, visibleSettingsSections(true, { ...group, allowedMenuItems: [] })).screen).toBeUndefined();
});
