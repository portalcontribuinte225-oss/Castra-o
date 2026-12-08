import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import dashboardRouter from "../src/routes/dashboard.js";
import { pool } from "../src/db/index.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { ACTIVE_ADOPTION_VISITS, AdoptionStatus, AdoptionVisitStatus } from "../../shared/adoption-contract.js";
import { WorkspaceMenu } from "../../shared/config-permission-contract.js";

const CITY = "11111111-1111-4111-8111-111111111111";
const OTHER_CITY = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const FROM = "2026-11-01";
const TO = "2026-11-30";
const THROUGH = "2026-11-26";

async function fixture(t, allowedMenuItems = [WorkspaceMenu.DASHBOARD]) {
  const originalQuery = pool.query;
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "dashboard-adoption-route-tests";
  const users = new Map();
  const queries = [];
  pool.query = async (sql, values) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    if (sql.includes("FROM config")) {
      assert.equal(values[1], CITY);
      const value = values[0] === "permission_groups" ? [{ id: "staff", allowedMenuItems }] : {
        users: [{ id: USER, permissionGroupId: "staff" }],
      };
      return { rows: [{ value }] };
    }
    assert.equal([...sql.matchAll(/municipality_id = \$1/g)].length, 5);
    queries.push({ sql, values });
    assert.deepEqual(values.slice(5, 10), [AdoptionStatus.AVAILABLE, AdoptionStatus.IN_PROGRESS,
      AdoptionStatus.ADOPTED, ACTIVE_ADOPTION_VISITS, AdoptionVisitStatus.CANCELLED]);
    assert.match(sql, /visit_at >= NOW\(\)/);
    assert.match(sql, /\$2::date IS NULL OR adopted_at >=/);
    assert.match(sql, /LEAST\(\$3::date, \$5::date\)/);
    assert.match(sql, /visit_date <= \$4::date/);
    assert.match(sql, /\$11::date IS NULL OR visit_date >= \$11::date/);
    assert.match(sql, /\$3::date IS NULL OR visit_date <= \$3::date/);
    assert.doesNotMatch(sql, /updated_at/);
    assert.match(sql, /GROUP BY status/);
    assert.match(sql, /GROUP BY municipality_id, visit_date, occurrence_key, visit_time/);
    return { rows: [{
      available: values[0] === CITY ? 2 : 8, inProgress: 1, interests: 4, upcomingVisits: 1,
      adoptions: [{ date: FROM, count: 1, waitingDays: 2, timedCount: 1 }],
      visits: [{ status: AdoptionVisitStatus.PENDING, count: 1 }],
      reservations: [{ municipalityId: values[0] ?? CITY, date: THROUGH, occurrenceKey: "day:normal", time: "09:00", count: 1 }],
    }] };
  };
  const app = express();
  app.use("/dashboard", dashboardRouter);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = originalQuery;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });
  async function read({ role = "analista", ...parameters } = {}) {
    const query = new URLSearchParams({ from: FROM, to: TO, reservationsThrough: THROUGH });
    for (const [key, value] of Object.entries(parameters)) {
      if (value === undefined) query.delete(key);
      else query.set(key, value);
    }
    const token = role && registerTestSession(users, { id: USER, role, municipalityId: CITY });
    const res = await fetch(`http://127.0.0.1:${server.address().port}/dashboard/adoption?${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    return { status: res.status, body: await res.json() };
  }
  return { read, queries };
}

test("reads only the authorized municipality and returns aggregated data to a user with Dashboard access", async (t) => {
  const { read, queries } = await fixture(t);
  assert.deepEqual(await read({ municipalityId: OTHER_CITY }), {
    status: 200,
    body: {
      available: 2, inProgress: 1, interests: 4, upcomingVisits: 1,
      adoptions: [{ date: FROM, count: 1, waitingDays: 2, timedCount: 1 }],
      visits: [{ status: AdoptionVisitStatus.PENDING, count: 1 }],
      reservations: [{ municipalityId: CITY, date: THROUGH, occurrenceKey: "day:normal", time: "09:00", count: 1 }],
    },
  });
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].values.slice(1, 4), [FROM, TO, THROUGH]);
  assert.ok(queries.every(({ values }) => values[0] === CITY));
});

test("allows authorized global aggregation and selection, and validates dates and the selected municipality", async (t) => {
  const { read, queries } = await fixture(t);
  assert.equal((await read({ role: "master" })).status, 200);
  assert.ok(queries.every(({ values }) => values[0] === null));
  assert.equal((await read({ role: "master", municipalityId: OTHER_CITY })).status, 200);
  assert.equal(queries[1].values[0], OTHER_CITY);
  assert.equal((await read({ role: "master", municipalityId: "invalid" })).status, 400);
  assert.equal((await read({ from: "2026-02-30" })).status, 400);
  assert.equal((await read({ from: "2026-12-01" })).status, 400);
  assert.equal((await read({ from: "" })).status, 400);
  assert.equal((await read({ reservationsFrom: "2026-11-27" })).status, 400);
  assert.equal(queries.length, 2);
});

test("accepts open and one-sided periods independently of the window for slot reservations", async (t) => {
  const { read, queries } = await fixture(t);
  assert.equal((await read({ from: undefined, to: undefined, reservationsThrough: undefined })).status, 200);
  assert.equal((await read({ from: undefined, to: undefined, reservationsFrom: FROM })).status, 200);
  assert.equal((await read({ from: undefined, reservationsThrough: undefined })).status, 200);
  assert.equal((await read({ to: undefined, from: "2027-01-01", reservationsFrom: "2027-01-05", reservationsThrough: "2027-02-10" })).status, 200);
  assert.deepEqual(queries.map(({ values }) => [values[1], values[2], values[3], values[10]]), [
    [null, null, null, null],
    [null, null, THROUGH, FROM],
    [null, TO, null, null],
    ["2027-01-01", null, "2027-02-10", "2027-01-05"],
  ]);
});

test("requires authentication and the Dashboard menu permission before loading any metrics", async (t) => {
  const { read, queries } = await fixture(t, [WorkspaceMenu.SCHEDULE, WorkspaceMenu.ADOPTION]);
  assert.equal((await read({ role: null })).status, 401);
  assert.equal((await read({ role: "tutor" })).status, 403);
  assert.equal((await read()).status, 403);
  assert.equal(queries.length, 0);
});
