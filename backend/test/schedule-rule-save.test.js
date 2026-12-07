import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import scheduleRouter from "../src/routes/schedule.js";
import { pool } from "../src/db/index.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { SCHEDULE_RULES_KEY, ScheduleKind, SchedulePeriod, buildScheduleOccurrences, scheduleLocationAddress } from "../../shared/schedule-contract.js";
import { LEGACY_ENVIRONMENT_CONFIG_ITEM, WorkspaceConfig, WorkspaceMenu } from "../../shared/config-permission-contract.js";

const TOWN = "11111111-1111-4111-8111-111111111111";
const OTHER_TOWN = "22222222-2222-4222-8222-222222222222";
const DAY_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const RULE = {
  id: "agenda_existing", municipalityId: TOWN, description: "Original", kind: ScheduleKind.REGULAR,
  period: SchedulePeriod.SINGLE_DAY, start: "2027-01-30", locationName: "Centro", slots: [{ time: "21:30", vacancies: 8 }],
};

async function fixture(t, access = {}) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET };
  process.env.JWT_SECRET = "schedule-rule-route-tests-only";
  const users = new Map();
  const rules = new Map([[TOWN, [RULE]], [OTHER_TOWN, [{ ...RULE, id: "other", municipalityId: OTHER_TOWN }]]]);
  const days = new Map([[TOWN, [{
    id: DAY_ID, date: "30/01/2027", municipality_id: TOWN, schedule_rule_id: RULE.id, active: true,
    location_name: RULE.locationName, vacancies: 8, slots: RULE.slots,
  }]]]);
  const locks = new Map();
  let failDays = false;
  let writes = 0;
  pool.query = async (sql, values) => {
    const auth = resolveTestSession(sql, values, users);
    if (auth) return auth;
    if (sql.includes("SELECT value FROM config")) {
      const [key, municipalityId] = values;
      if (access.items && municipalityId === TOWN) {
        if (key === "castragestao:teams") return { rows: [{ value: { users: [{ id: USER_ID, permissionGroupId: "group" }] } }] };
        if (key === "permission_groups") return { rows: [{ value: [{ id: "group", allowedMenuItems: [WorkspaceMenu.SETTINGS], allowedConfigItems: access.items }] }] };
      }
      return { rows: [] };
    }
    throw new Error(`Unexpected schedule query: ${sql}`);
  };
  pool.connect = async () => {
    let lockedTown, release, nextRules, nextDays;
    let active = false;
    return {
      async query(sql, values = []) {
        if (sql === "BEGIN") { active = true; return { rows: [] }; }
        assert.ok(active);
        if (sql === "COMMIT" || sql === "ROLLBACK") {
          if (sql === "COMMIT") { rules.set(lockedTown, nextRules); days.set(lockedTown, nextDays); }
          active = false;
          release?.();
          return { rows: [] };
        }
        if (sql.includes("pg_advisory_xact_lock")) {
          if (values[0].startsWith("schedule:")) {
            lockedTown = values[0].slice("schedule:".length);
            const pending = locks.get(lockedTown);
            locks.set(lockedTown, new Promise((resolve) => { release = resolve; }));
            await pending;
            nextRules = structuredClone(rules.get(lockedTown) || []);
            nextDays = structuredClone(days.get(lockedTown) || []);
          } else {
            assert.equal(values[0], `config-values:${SCHEDULE_RULES_KEY}:${lockedTown}`);
          }
          return { rows: [] };
        }
        assert.ok(lockedTown);
        if (sql.includes("FROM config")) {
          assert.deepEqual(values, [SCHEDULE_RULES_KEY, lockedTown]);
          return { rows: [{ value: nextRules }] };
        }
        if (sql.includes("INSERT INTO config")) {
          assert.deepEqual(values.slice(0, 2), [SCHEDULE_RULES_KEY, lockedTown]);
          nextRules = JSON.parse(values[2]);
          writes++;
          return { rows: [] };
        }
        if (sql.startsWith("SELECT * FROM schedule_days")) {
          assert.equal(values[0], lockedTown);
          return { rows: nextDays.filter((day) => day.schedule_rule_id === values[1]) };
        }
        if (sql.includes("FROM requests")) {
          assert.equal(values[0], lockedTown);
          return { rows: access.bookings || [] };
        }
        if (sql.includes("FROM adoption_visits")) {
          assert.equal(values[0], lockedTown);
          return { rows: access.visits || [] };
        }
        if (sql.startsWith("DELETE FROM schedule_days")) {
          assert.equal(values[0], lockedTown);
          nextDays = nextDays.filter((day) => day.schedule_rule_id !== values[1] || !values[2].includes(day.id));
          return { rows: [] };
        }
        if (sql.startsWith("INSERT INTO schedule_days")) {
          assert.equal(values[1], lockedTown);
          if (failDays) throw new Error("Simulated schedule write failure");
          const rows = JSON.parse(values[0]).map((day) => ({ ...day, municipality_id: lockedTown }));
          nextDays = [...nextDays.filter((day) => !rows.some((row) => row.id === day.id)), ...rows];
          return { rows };
        }
        if (sql.includes("INSERT INTO audit_logs")) return { rows: [] };
        throw new Error(`Unexpected transaction query: ${sql}`);
      },
      release() { assert.equal(active, false); },
    };
  };
  const app = express();
  app.use(express.json());
  app.use("/schedule", scheduleRouter);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query;
    pool.connect = previous.connect;
    if (previous.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous.secret;
  });
  async function save(rule, { edit = true, role = "admin_municipal" } = {}) {
    const token = registerTestSession(users, { id: USER_ID, role, municipalityId: TOWN });
    const response = await fetch(`http://127.0.0.1:${server.address().port}/schedule/rules${edit ? "/" + rule.id : ""}`, {
      method: edit ? "PUT" : "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(rule),
    });
    return { status: response.status, body: await response.json() };
  }
  return { save, rules, days, writes: () => writes, failDays: () => { failDays = true; } };
}

test("a description edit preserves existing day identity and other municipal rules", async (t) => {
  const state = await fixture(t);
  const response = await state.save({ ...RULE, description: "Edited" });
  assert.equal(response.status, 200);
  assert.equal(response.body.rule.description, "Edited");
  assert.equal(response.body.days[0].id, DAY_ID);
  const [day] = buildScheduleOccurrences(response.body.days, state.rules.get(TOWN));
  assert.equal(day.occurrenceKey, `day:${DAY_ID}`);
  assert.equal(day.slots[0].time, "21:30");
  assert.equal(state.rules.get(OTHER_TOWN)[0].id, "other");
});

test("regular locations and each campaign date save and clear their own optional CEP", async (t) => {
  const state = await fixture(t);
  const regular = await state.save({ ...RULE, locationAddress: "Rua Central", locationCep: "88820-001" });
  assert.equal(regular.status, 200);
  assert.equal(regular.body.rule.locationCep, "88820001");
  const [regularDay] = buildScheduleOccurrences(regular.body.days, [regular.body.rule]);
  assert.equal(scheduleLocationAddress(regularDay), "Rua Central · CEP 88820-001");

  const campaign = { ...RULE, id: "campaign", kind: ScheduleKind.CAMPAIGN,
    occurrences: [
      { id: "first", date: "2027-02-05", locationName: "Centro", locationAddress: "Rua Central", locationCep: "88820001", slots: RULE.slots },
      { id: "second", date: "2027-02-12", locationName: "Vila Nova", locationAddress: "Rua Nova", locationCep: "88820-020", slots: RULE.slots },
    ] };
  const saved = await state.save(campaign, { edit: false });
  assert.equal(saved.status, 201);
  assert.deepEqual(buildScheduleOccurrences(saved.body.days, [saved.body.rule]).map(({ locationCep }) => locationCep), ["88820001", "88820020"]);

  campaign.occurrences[0].locationCep = "88820";
  assert.equal((await state.save(campaign)).status, 400);
  campaign.occurrences[0].locationCep = "";
  const edited = await state.save(campaign);
  assert.equal(edited.status, 200);
  assert.deepEqual(buildScheduleOccurrences(edited.body.days, [edited.body.rule]).map(scheduleLocationAddress), ["Rua Central", "Rua Nova · CEP 88820-020"]);
});

test("municipal administrators write schedule rules in their own municipality", async (t) => {
  const access = { items: [WorkspaceConfig.REQUEST_SETTINGS] };
  const state = await fixture(t, access);
  assert.equal((await state.save(RULE)).status, 200);
  assert.equal((await state.save({ ...RULE, id: "new_rule" }, { edit: false })).status, 201);
  access.items = [LEGACY_ENVIRONMENT_CONFIG_ITEM];
  assert.equal((await state.save({ ...RULE, description: "Updated through legacy grant" })).status, 200);
  access.items = [WorkspaceConfig.SCHEDULE_RULES];
  assert.equal((await state.save({ ...RULE, municipalityId: OTHER_TOWN })).status, 403);
  assert.equal((await state.save(RULE, { role: "analista" })).status, 403);
  assert.equal((await state.save({ ...RULE, description: "Updated through schedule rules grant" })).status, 200);
  assert.equal(state.rules.get(OTHER_TOWN)[0].id, "other");
});

test("invalid rules, wrong scope and a failure after the config write leave the saved rule and dates intact", async (t) => {
  const state = await fixture(t);
  assert.equal((await state.save({ ...RULE, period: SchedulePeriod.RECURRING, end: "2027-01-29", weekdays: [6], repeatEvery: 1 })).status, 400);
  assert.equal((await state.save({ ...RULE, slots: [...RULE.slots, ...RULE.slots] })).status, 400);
  assert.equal((await state.save(RULE, { role: "analista" })).status, 403);
  assert.equal((await state.save({ ...RULE, municipalityId: OTHER_TOWN })).status, 403);
  assert.equal((await state.save({ ...RULE, municipalityId: OTHER_TOWN }, { role: "master" })).status, 404);
  assert.equal(state.writes(), 0);
  state.failDays();
  assert.equal((await state.save({ ...RULE, description: "Unsaved", start: "2027-01-31" })).status, 500);
  assert.equal(state.writes(), 1);
  assert.deepEqual(state.rules.get(TOWN), [RULE]);
  assert.equal(state.days.get(TOWN)[0].id, DAY_ID);
});

test("concurrent creations update just their own rule and a repeated creation keeps the same saved day", async (t) => {
  const state = await fixture(t);
  const first = { ...RULE, id: "first", start: "2027-02-01" };
  const second = { ...RULE, id: "second", start: "2027-02-02" };
  const [created, other] = await Promise.all([state.save(first, { edit: false }), state.save(second, { edit: false })]);
  assert.equal(created.status, 201);
  assert.equal(other.status, 201);
  assert.deepEqual(state.rules.get(TOWN).map((rule) => rule.id).sort(), [RULE.id, first.id, second.id].sort());
  const retried = await state.save(first, { edit: false });
  assert.equal(retried.body.days[0].id, created.body.days[0].id);
  assert.equal(state.days.get(TOWN).length, 3);
  assert.equal(state.writes(), 2);
});
