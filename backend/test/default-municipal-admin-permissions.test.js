import test from "node:test";
import assert from "node:assert/strict";
import { buildDefaultPermissionGroup } from "../src/municipalityDefaults.js";
import { completeDefaultAdminPermissions, planDefaultAdminPermissions } from "../src/services/default-municipal-admin-permissions.js";
import { WorkspaceAction, WorkspaceConfig, WorkspaceMenu, hasWorkspaceAction, hasWorkspaceConfig } from "../../shared/config-permission-contract.js";

const administrator = {
  id: "00000000-0000-4000-8000-000000000001", name: "Administrator", role: "admin_municipal", active: false,
  municipality_id: "00000000-0000-4000-8000-000000000002", is_default_admin: true,
};
const original = { id: buildDefaultPermissionGroup().id, name: "Old group", allowedMenuItems: [WorkspaceMenu.SETTINGS],
  allowedConfigItems: ["environment", WorkspaceConfig.USERS] };
const adminMember = { id: administrator.id, permissionGroupId: original.id, sectorIds: ["sector-a"], active: administrator.active };
const staffMember = { id: "staff", permissionGroupId: original.id, sectorIds: ["sector-b"] };

test("completes an exclusive default group without changing its membership or account status", () => {
  const teams = { users: [adminMember], sectors: [] };
  const result = planDefaultAdminPermissions(administrator, { teams, groups: [original] });
  assert.equal(result.teams, undefined);
  assert.deepEqual(result.groups, [buildDefaultPermissionGroup()]);
  assert.equal(teams.users[0].active, false);
  assert.equal(planDefaultAdminPermissions(administrator, { teams, groups: result.groups }), null);
});

test("moves only the default administrator out of a shared group and preserves sector links", () => {
  const teams = { users: [adminMember, staffMember], sectors: [{ id: "sector-a" }] };
  const result = planDefaultAdminPermissions(administrator, { teams, groups: [original] });
  const [unchanged, administratorGroup] = result.groups;
  assert.equal(unchanged, original);
  assert.notEqual(administratorGroup.id, original.id);
  assert.deepEqual(result.teams.users, [{ ...adminMember, permissionGroupId: administratorGroup.id }, staffMember]);
  assert.deepEqual(result.teams.sectors, teams.sectors);
  assert.equal(hasWorkspaceConfig(unchanged, WorkspaceConfig.MEDICATIONS), false);
  assert.equal(hasWorkspaceAction(administratorGroup, WorkspaceAction.QUICK_ATTENDANCE), true);
  assert.equal(hasWorkspaceAction(administratorGroup, WorkspaceAction.APPROVE_DOSAGES), true);
  assert.equal(planDefaultAdminPermissions(administrator, result), null);
});

test("preserves a custom group even when the administrator is its only member", () => {
  const custom = { ...original, id: "custom" };
  const result = planDefaultAdminPermissions(administrator, { teams: { users: [{ ...adminMember, permissionGroupId: custom.id }] }, groups: [custom] });
  assert.equal(result.groups[0], custom);
  assert.equal(result.teams.users[0].permissionGroupId, original.id);
  assert.equal(planDefaultAdminPermissions({ ...administrator, is_default_admin: false }, { teams: {}, groups: [] }), null);
  assert.equal(planDefaultAdminPermissions({ ...administrator, role: "analista" }, { teams: {}, groups: [] }), null);
});

test("previews without writes and updates only the requested municipality in one transaction", async () => {
  const scoped = administrator.municipality_id;
  const teams = { users: [adminMember, staffMember], sectors: [] };
  const stored = new Map([["castragestao:teams", teams], ["permission_groups", [original]]]);
  const events = [];
  const database = { connect: async () => ({
    async query(sql, parameters = []) {
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) events.push(sql);
      if (sql.includes("FROM users")) {
        assert.deepEqual(parameters, [scoped, "admin_municipal"]);
        return { rows: [administrator] };
      }
      if (sql.startsWith("SELECT value FROM config")) {
        assert.equal(parameters[1], scoped);
        return { rows: [{ value: stored.get(parameters[0]) }] };
      }
      if (sql.startsWith("INSERT INTO config")) {
        assert.equal(parameters[1], scoped);
        events.push(parameters[0]);
        stored.set(parameters[0], JSON.parse(parameters[2]));
      }
      return { rows: [] };
    },
    release() {},
  }) };
  assert.equal((await completeDefaultAdminPermissions(scoped, { database })).status, "pending");
  assert.deepEqual(events, ["BEGIN", "COMMIT"]);
  assert.equal(stored.get("castragestao:teams"), teams);
  assert.equal((await completeDefaultAdminPermissions(scoped, { apply: true, database })).status, "updated");
  assert.deepEqual(events.slice(2), ["BEGIN", "permission_groups", "castragestao:teams", "COMMIT"]);
  assert.deepEqual(stored.get("castragestao:teams").users[1], staffMember);
  assert.equal((await completeDefaultAdminPermissions(scoped, { apply: true, database })).status, "unchanged");
});
