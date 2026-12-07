import test from "node:test";
import assert from "node:assert/strict";
import { requestsMenuAllowed, userHasConfigItem, userHasWorkspaceAction, userHasWorkspaceMenu } from "../src/services/config-permission.js";
import { IntegrationConfigItem, CHANNEL_CONFIG_ITEMS, WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceConfig, WorkspaceMenu } from "../../shared/config-permission-contract.js";
import { ClinicalRecordPermission } from "../../shared/animal-history-contract.js";
import { NotificationChannel } from "../../shared/notification-contract.js";
import { REQUESTS_MENU_ITEM } from "../../shared/staff-notifications-contract.js";
import { permissionConfigs, permissionGroup } from "./fixtures/permission-groups.js";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const SMS = IntegrationConfigItem.SMS;

const manager = { id: "aaaaaaaa-0000-4000-8000-000000000001", role: "admin_municipal", municipalityId: A, email: "manager@example.test" };
const analyst = { id: "aaaaaaaa-0000-4000-8000-000000000002", role: "analista", municipalityId: A, email: "Analyst@Example.test" };

// A fake config table: rows are `<key>:<municipality>`; every read is recorded.
function database(rows = {}) {
  const store = new Map(Object.entries(rows)); const reads = [];
  return { reads, query: async (_sql, values) => { reads.push(values); const value = store.get(`${values[0]}:${values[1]}`); return { rows: value === undefined ? [] : [{ value }] }; } };
}
const allowed = (user, db, item = SMS) => userHasConfigItem(user, item, { database: db });
const withGroup = (municipalityId, items, member = analyst, extra = {}) => permissionConfigs(municipalityId, {
  users: [{ id: member.id, permissionGroupId: "g" }], groups: [permissionGroup("g", items, extra)],
});

test("each channel has the permission item of its tab", () => {
  assert.deepEqual(CHANNEL_CONFIG_ITEMS, { [NotificationChannel.WHATSAPP]: "whatsapp_settings", [NotificationChannel.SMS]: "sms_settings", [NotificationChannel.EMAIL]: "email_settings" });
});

test("the global administration passes with no database read, and anyone outside the staff or without a municipality never does", async () => {
  const db = database();
  for (const role of ["master", "suporte"]) assert.equal(await allowed({ id: "x", role }, db), true, role);
  for (const role of ["tutor", "ong", "protetor", "", undefined]) assert.equal(await allowed({ id: "x", role, municipalityId: A }, db), false, String(role));
  assert.equal(await allowed(null, db), false);
  assert.equal(await allowed({ id: "x", role: "analista" }, db), false, "no municipality");
  assert.deepEqual(db.reads, []);
});

test("a user with no group falls back to the role: only the manager of the municipality passes", async () => {
  const db = database();
  assert.equal(await allowed(manager, db), true);
  assert.equal(await allowed(analyst, db), false);
  assert.equal(await allowed({ ...analyst, role: "servidor_publico" }, db), false);
});

test("the analyst follows the group and the municipal manager retains administrative access", async () => {
  const db = database(withGroup(A, [SMS]));
  assert.equal(await allowed(analyst, db), true);
  assert.equal(await allowed(analyst, db, IntegrationConfigItem.EMAIL), false);
  assert.equal(await allowed(analyst, db, IntegrationConfigItem.WHATSAPP), false);
  assert.equal(await allowed(analyst, database(withGroup(A, [SMS], analyst, { allowedMenuItems: [] }))), false);
  const without = database(withGroup(A, [IntegrationConfigItem.EMAIL], manager));
  assert.equal(await allowed(manager, without), true);
  assert.equal(await allowed(manager, without, IntegrationConfigItem.EMAIL), true);
});

test("workspace actions honor explicit selection, ancestor screens, and the authenticated municipality", async () => {
  const action = (db, item, municipality = A) => userHasWorkspaceAction(analyst, municipality, item, db);
  const selected = [WorkspaceAction.QUICK_ATTENDANCE, WorkspaceAction.APPROVE_DOSAGES, WorkspaceAction.ISSUE_PRESCRIPTIONS];
  const group = (items, grants = selected) => database(withGroup(A, [WorkspaceConfig.MEDICATIONS], analyst, {
    allowedMenuItems: items, [WORKSPACE_ACTION_FIELD]: grants,
  }));
  const partial = group([WorkspaceMenu.REQUESTS, WorkspaceMenu.SETTINGS]);
  assert.equal(await action(partial, WorkspaceAction.ISSUE_PRESCRIPTIONS), true);
  assert.equal(await action(partial, WorkspaceAction.APPROVE_DOSAGES), true);
  assert.equal(await action(partial, WorkspaceAction.QUICK_ATTENDANCE), false);
  assert.equal(await action(partial, WorkspaceAction.MANAGE_REQUESTS), false);
  assert.equal(await userHasWorkspaceMenu(analyst, A, WorkspaceMenu.ANIMALS, partial), false);
  assert.equal(await action(partial, WorkspaceAction.ISSUE_PRESCRIPTIONS, B), false);
  assert.equal(await action(group([]), WorkspaceAction.ISSUE_PRESCRIPTIONS), false);
  assert.equal(await action(group([WorkspaceMenu.REQUESTS]), WorkspaceAction.APPROVE_DOSAGES), false);
  assert.equal(await action(group([WorkspaceMenu.REQUESTS], [...selected, WorkspaceAction.REGISTER_PROCEDURES]), WorkspaceAction.QUICK_ATTENDANCE), true);
});

test("master and municipal manager can run medication and attendance actions without CRMV", async () => {
  const restricted = database(withGroup(A, [], manager, { allowedMenuItems: [], [WORKSPACE_ACTION_FIELD]: [] }));
  for (const action of [WorkspaceAction.APPROVE_DOSAGES, WorkspaceAction.QUICK_ATTENDANCE]) {
    assert.equal(await userHasWorkspaceAction({ role: "master" }, A, action, restricted), true);
    assert.equal(await userHasWorkspaceAction(manager, A, action, restricted), true);
    assert.equal(await userHasWorkspaceAction(manager, B, action, restricted), false);
    assert.equal(await userHasWorkspaceAction({ role: "suporte" }, A, action, restricted), false);
  }
});

test("legacy grants keep their former workflow actions and an explicit empty list revokes them", async () => {
  const menus = [WorkspaceMenu.REQUESTS, WorkspaceMenu.ANIMALS, WorkspaceMenu.SETTINGS];
  const config = [WorkspaceConfig.MEDICATIONS, ClinicalRecordPermission.WRITE];
  const legacy = database(withGroup(A, config, analyst, { allowedMenuItems: menus }));
  const partial = database(withGroup(A, config, analyst, { allowedMenuItems: [WorkspaceMenu.REQUESTS, WorkspaceMenu.SETTINGS] }));
  const empty = database(withGroup(A, config, analyst, { allowedMenuItems: menus, [WORKSPACE_ACTION_FIELD]: [] }));
  for (const action of Object.values(WorkspaceAction)) {
    assert.equal(await userHasWorkspaceAction(analyst, A, action, legacy), true, action);
    assert.equal(await userHasWorkspaceAction(analyst, A, action, empty), false, action);
  }
  for (const action of [WorkspaceAction.QUICK_ATTENDANCE, WorkspaceAction.APPROVE_DOSAGES]) {
    assert.equal(await userHasWorkspaceAction(analyst, A, action, partial), false, action);
  }
});

test("an inactive, missing or unlinked group counts as no group", async () => {
  assert.equal(await allowed(analyst, database(withGroup(A, [SMS], analyst, { active: false }))), false);
  assert.equal(await allowed(manager, database(withGroup(A, [], manager, { active: false }))), true);
  const missing = permissionConfigs(A, { users: [{ id: analyst.id, permissionGroupId: "gone" }], groups: [permissionGroup("g", [SMS])] });
  assert.equal(await allowed(analyst, database(missing)), false);
  const unlinked = permissionConfigs(A, { users: [{ id: analyst.id, permissionGroupId: "" }], groups: [permissionGroup("g", [SMS])] });
  assert.equal(await allowed(analyst, database(unlinked)), false);
  const stranger = permissionConfigs(A, { users: [{ id: "someone-else", permissionGroupId: "g" }], groups: [permissionGroup("g", [SMS])] });
  assert.equal(await allowed(analyst, database(stranger)), false);
});

test("the team user is found only by the account id; an entry with the same e-mail gives nothing", async () => {
  const byEmail = permissionConfigs(A, { users: [{ id: "other-id", email: "analyst@example.TEST", permissionGroupId: "g" }], groups: [permissionGroup("g", [SMS])] });
  assert.equal(await allowed(analyst, database(byEmail)), false);
  const byId = permissionConfigs(A, { users: [{ id: analyst.id, email: "", permissionGroupId: "g" }], groups: [permissionGroup("g", [SMS])] });
  assert.equal(await allowed({ ...analyst, email: "" }, database(byId)), true);
});

test("a municipality's groups never decide for the users of another one", async () => {
  const db = database({ ...withGroup(B, [SMS, IntegrationConfigItem.EMAIL, IntegrationConfigItem.WHATSAPP]) });
  assert.equal(await allowed(analyst, db), false);
  assert.equal(db.reads.every((values) => values[1] === A), true);
  const other = { ...analyst, municipalityId: B };
  assert.equal(await allowed(other, db), true);
  assert.equal(db.reads.slice(-2).every((values) => values[1] === B), true);
  assert.equal(await allowed({ ...analyst, municipalityId: undefined, municipality_id: B }, db), true, "the snake-case field of the session row counts too");
});

test("malformed configuration is read as no group", async () => {
  for (const rows of [{ [`castragestao:teams:${A}`]: "x", [`permission_groups:${A}`]: {} }, { [`castragestao:teams:${A}`]: { users: "x" }, [`permission_groups:${A}`]: [null, 5] },
    { [`castragestao:teams:${A}`]: { users: [null, 5, { id: analyst.id, permissionGroupId: "g" }] }, [`permission_groups:${A}`]: [null, { id: "g", allowedConfigItems: "sms_settings" }] }]) {
    assert.equal(await allowed(analyst, database(rows)), false);
    assert.equal(await allowed(manager, database(rows)), true, "the manager, not among the team users, keeps the role fallback");
  }
});

test("the Requests permission follows only the entry with the account id, never another entry with the same e-mail", () => {
  const otherAccount = { id: manager.id, email: analyst.email, permissionGroupId: "denied" };
  const own = { id: analyst.id, email: analyst.email, permissionGroupId: "allowed" };
  const groups = [{ id: "allowed", allowedMenuItems: [REQUESTS_MENU_ITEM] }, { id: "denied", allowedMenuItems: ["dashboard"] }];
  const allows = (...users) => requestsMenuAllowed(analyst, { teams: { users }, groups });
  assert.equal(allows(otherAccount, own), true);
  assert.equal(allows({ ...own, permissionGroupId: "denied" }, { ...otherAccount, permissionGroupId: "allowed" }), false);
  assert.equal(allows(otherAccount), true, "without an entry of its own the account has no group");
  assert.equal(allows(), true);
});
