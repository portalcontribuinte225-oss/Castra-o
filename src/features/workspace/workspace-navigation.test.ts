import { afterEach, expect, it, vi } from "vitest";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";
import { REQUESTS_MENU_ITEM } from "../../../shared/staff-notifications-contract.js";
import { clearWorkspaceLocation, readWorkspaceLocation, resolveWorkspaceView, saveWorkspaceLocation, selectedClinicalAnimal } from "./workspace-navigation";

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

it("restores the settings tab and tolerates corrupt storage", () => {
  const items = stubSessionStorage();
  const location = { view: "config", configArea: "environment", configTab: "breeds" };
  saveWorkspaceLocation("user-a", location);
  expect(readWorkspaceLocation("user-a")).toMatchObject(location);
  for (const key of items.keys()) items.set(key, "invalid json");
  expect(readWorkspaceLocation("user-a").view).toBe(REQUESTS_MENU_ITEM);
});
