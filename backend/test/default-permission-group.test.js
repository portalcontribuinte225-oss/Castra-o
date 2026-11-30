import test from "node:test";
import assert from "node:assert/strict";
import { buildDefaultPermissionGroup, buildOperationalPermissionGroup } from "../src/municipalityDefaults.js";
import { IntegrationConfigItem } from "../../shared/config-permission-contract.js";
import { ATTENDANCE_PERMISSIONS, ATTENDANCE_PERMISSION_FIELD } from "../../shared/whatsapp-attendance-contract.js";

test("the default group of a new municipality opens the three integration tabs", () => {
  const items = buildDefaultPermissionGroup().allowedConfigItems;
  for (const item of Object.values(IntegrationConfigItem)) assert.ok(items.includes(item), item);
  assert.equal(new Set(items).size, items.length);
  assert.deepEqual(buildOperationalPermissionGroup().allowedConfigItems, []);
});

test("the default group of a new municipality has every service desk permission; the operational group has none", () => {
  assert.deepEqual(buildDefaultPermissionGroup()[ATTENDANCE_PERMISSION_FIELD], [...ATTENDANCE_PERMISSIONS]);
  assert.equal(buildOperationalPermissionGroup()[ATTENDANCE_PERMISSION_FIELD], undefined);
});
