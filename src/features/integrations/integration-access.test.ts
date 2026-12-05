import { describe, expect, it } from "vitest";
import { IntegrationConfigItem } from "../../../shared/config-permission-contract.js";
import { visibleSettingsSections } from "../workspace/workspace-navigation";
import { canUseIntegration } from "./integration-access";

const group = (...items: string[]) => ({ id: "g", active: true, allowedMenuItems: ["config"], allowedConfigItems: items });

describe("integration access", () => {
  it("opens each integration tab with its own permission item", () => {
    for (const [screen, permission] of [["whatsapp", IntegrationConfigItem.WHATSAPP], ["email", IntegrationConfigItem.EMAIL], ["sms", IntegrationConfigItem.SMS]]) {
      const [section] = visibleSettingsSections(false, group(permission));
      expect(section.label).toBe("Integrações");
      expect(section.screens.map(({ id }) => id)).toEqual([screen]);
    }
  });

  it("follows the permission group when there is one, whatever the role", () => {
    expect(canUseIntegration(true, group(IntegrationConfigItem.SMS), IntegrationConfigItem.SMS, false)).toBe(true);
    expect(canUseIntegration(true, { ...group(IntegrationConfigItem.SMS), allowedMenuItems: [] }, IntegrationConfigItem.SMS, true)).toBe(false);
    expect(canUseIntegration(true, group(IntegrationConfigItem.SMS), IntegrationConfigItem.EMAIL, true)).toBe(false);
    expect(canUseIntegration(true, group(), IntegrationConfigItem.WHATSAPP, true)).toBe(false);
    expect(canUseIntegration(true, undefined, IntegrationConfigItem.SMS, true)).toBe(false);
    expect(canUseIntegration(true, { id: "g" }, IntegrationConfigItem.SMS, true)).toBe(false);
  });

  it("falls back to the role when there is no group", () => {
    expect(canUseIntegration(false, undefined, IntegrationConfigItem.SMS, true)).toBe(true);
    expect(canUseIntegration(false, undefined, IntegrationConfigItem.SMS, false)).toBe(false);
    expect(canUseIntegration(false, group(IntegrationConfigItem.SMS), IntegrationConfigItem.EMAIL, false)).toBe(false);
  });
});
