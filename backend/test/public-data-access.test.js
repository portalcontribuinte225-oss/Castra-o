import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import adoptionsRouter from "../src/routes/adoptions.js";
import scheduleRouter from "../src/routes/schedule.js";
import { pool } from "../src/db/index.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { AdoptionStatus } from "../../shared/adoption-contract.js";

const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY = "22222222-2222-4222-8222-222222222222";
const ANIMAL_ID = "33333333-3333-4333-8333-333333333333";
const CPF = "52998224725";
const clientFetch = globalThis.fetch;

async function fixture(t) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET };
  process.env.JWT_SECRET = "public-data-route-tests-only";
  const users = new Map(); const calls = [];
  const adoption = {
    id: ANIMAL_ID, animal_name: "Luna", species: "Canino", sex: "Fêmea", status: "disponivel", municipality_id: MUNICIPALITY,
    photo_url: "public-photo", photos: ["public-photo"], created_at: "2026-11-01", health: ["Vacinada"], description: "Animal disponível",
    interests: [{ name: "PRIVATE_PERSON", cpf: CPF, phone: "PRIVATE_PHONE" }, { name: "ANOTHER_PRIVATE_PERSON", cpf: "11144477735" }],
    adoption_tutor: { cpf: "PRIVATE_ADOPTER_CPF", email: "PRIVATE_EMAIL" }, adoption_notes: "PRIVATE_CASE_NOTE",
    animal_microchip: "PRIVATE_LINKED_MICROCHIP", animal_id: "PRIVATE_RECORD_ID", created_by_name: "PRIVATE_CREATOR",
    future_sensitive_column: "PRIVATE_FUTURE_FIELD",
  };
  const matchesAdoption = (values) => values[0] === ANIMAL_ID && (values.length === 1 || values[1] === MUNICIPALITY);
  const query = async (sql, values = []) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    if (sql.startsWith("SELECT id, name, slug FROM municipalities")) return { rows: [MUNICIPALITY, OTHER_MUNICIPALITY].includes(values[0]) ? [{ id: values[0] }] : [] };
    calls.push({ sql, values });
    if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK" || sql.includes("pg_advisory_xact_lock")) return { rows: [] };
    if (sql.startsWith("SELECT interests, status, selected_interest_id FROM adoptions")) {
      const rows = matchesAdoption(values) ? [{ interests: structuredClone(adoption.interests), status: adoption.status, selected_interest_id: adoption.selected_interest_id }] : [];
      await new Promise((resolve) => setImmediate(resolve));
      return { rows };
    }
    if (sql.startsWith("UPDATE adoptions SET interests")) {
      assert.ok(matchesAdoption(values.slice(1)));
      adoption.interests = JSON.parse(values[0]);
      return { rows: [] };
    }
    if (sql.includes("WHERE a.id = $1")) return { rows: matchesAdoption(values) ? [structuredClone(adoption)] : [] };
    if (sql.includes("FROM adoptions")) return { rows: [structuredClone(adoption)] };
    if (sql.includes("INSERT INTO adoptions")) return { rows: [structuredClone(adoption)] };
    if (sql.startsWith("SELECT id FROM municipalities")) return { rows: [{id:values[0]}] };
    if (sql.includes("FROM config")) return { rows: [] };
    if (sql.includes("SELECT id, status, schedule_date, animals, workflow_data") && sql.includes("FROM requests")) return { rows: [] };
    if (sql.includes("INSERT INTO schedule_days")) return { rows: [{ id: ANIMAL_ID, date: values[0], municipality_id: values[4] }] };
    if (sql.includes("SELECT * FROM schedule_days")) return { rows: [{ id: ANIMAL_ID, municipality_id: MUNICIPALITY, date: "2027-01-01" }] };
    throw new Error(`Unexpected access test SQL: ${sql}`);
  };
  pool.query = query;
  let adoptionLock = Promise.resolve();
  pool.connect = async () => {
    let unlock;
    let inTransaction = false;
    return {
      async query(sql, values) {
        if (sql === "BEGIN") inTransaction = true;
        if (sql.startsWith("SELECT interests, status, selected_interest_id FROM adoptions") && sql.endsWith("FOR UPDATE")) {
          assert.ok(inTransaction);
          const previousLock = adoptionLock;
          adoptionLock = new Promise((resolve) => { unlock = resolve; });
          await previousLock;
        }
        if (sql.startsWith("UPDATE adoptions SET interests")) assert.ok(unlock);
        if (sql === "COMMIT" || sql === "ROLLBACK") {
          unlock?.();
          unlock = undefined;
          inTransaction = false;
        }
        return query(sql, values);
      },
      release() { assert.equal(inTransaction, false); },
    };
  };
  const app = express(); app.use(express.json()); app.use("/adoptions", adoptionsRouter); app.use("/schedule", scheduleRouter);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections(); await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query; pool.connect = previous.connect;
    if (previous.secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous.secret;
  });
  async function request(path, { method = "GET", role, body, municipalityId = MUNICIPALITY } = {}) {
    const user = role ? { id: "44444444-4444-4444-8444-444444444444", role, municipalityId } : null;
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${registerTestSession(users, user)}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }
  return { request, calls, adoption };
}

function assertPublicView(row, count) {
  assert.equal(row.animal_name, "Luna"); assert.equal(row.interestCount, count);
  assert.equal(row.interests, undefined); assert.equal(row.adoption_tutor, undefined); assert.equal(row.adoption_notes, undefined);
  assert.equal(row.animal_microchip, undefined); assert.equal(row.created_by_name, undefined);
  assert.equal(JSON.stringify(row).includes("PRIVATE_"), false);
}

test("tutor cannot mutate schedule or adoption data or list/remove other people's interests", async (t) => {
  const { request, calls } = await fixture(t);
  const operations = [
    ["POST", "/schedule", {}], ["POST", "/schedule/bulk", { days: [] }],
    ["PATCH", `/schedule/${ANIMAL_ID}`, { vacancies: 0 }], ["DELETE", `/schedule/${ANIMAL_ID}`],
    ["POST", "/adoptions", { animal_name: "Luna" }], ["PATCH", `/adoptions/${ANIMAL_ID}`, { status: "adotado" }],
    ["DELETE", `/adoptions/${ANIMAL_ID}`], ["GET", `/adoptions/${ANIMAL_ID}/interests`], ["DELETE", `/adoptions/${ANIMAL_ID}/interest/0`],
  ];
  for (const [method, path, body] of operations) assert.equal((await request(path, { method, role: "tutor", body })).status, 403, `${method} ${path}`);
  assert.equal(calls.length, 0);
});

test("anonymous users and tutors get a public adoption whitelist and aggregate count only", async (t) => {
  const { request, calls } = await fixture(t);
  for (const role of [undefined, "tutor"]) {
    const response = await request(`/adoptions?municipalityId=${MUNICIPALITY}`, { role });
    assert.equal(response.status, 200); assertPublicView(response.body[0], 2);
  }
  assert.equal(calls.every(({ sql, values }) => values[sql.includes("FROM config") ? 1 : 0] === MUNICIPALITY), true);
});

test("public interest registration returns no previous interests, adopter contact or private notes", async (t) => {
  const { request } = await fixture(t);
  for (const role of [undefined, "tutor", "analista"]) {
    const response = await request(`/adoptions/${ANIMAL_ID}/interest`, { method: "POST", role,
      body: { name: "Applicant", phone: "48999991234", municipalityId: MUNICIPALITY } });
    assert.equal(response.status, 200); assertPublicView(response.body, role === undefined ? 3 : role === "tutor" ? 4 : 5);
    assert.equal(JSON.stringify(response.body).includes("48999991234"), false);
  }
});

test("simultaneous registrations keep the animal available and closed statuses refuse interest", async (t) => {
  const { request, adoption } = await fixture(t);
  const original = structuredClone(adoption.interests);
  const path = `/adoptions/${ANIMAL_ID}/interest`;
  const register = (name) => request(path, { method: "POST", body: { name, phone: "48999991234", municipalityId: MUNICIPALITY } });
  const registrations = await Promise.all([register("First applicant"), register("Second applicant")]);
  assert.deepEqual(registrations.map(({ status }) => status), [200, 200]);
  assert.deepEqual(registrations.map(({ body }) => body.interestCount).sort(), [3, 4]);
  assert.deepEqual(adoption.interests.slice(0, 2), original);
  const added = adoption.interests.slice(2);
  assert.deepEqual(added.map(({ name }) => name).sort(), ["First applicant", "Second applicant"]);
  assert.equal(new Set(added.map(({ id }) => id)).size, 2);
  assert.equal(adoption.status, AdoptionStatus.AVAILABLE);

  for (const status of [AdoptionStatus.IN_PROGRESS, AdoptionStatus.ADOPTED]) {
    adoption.status = status;
    assert.equal((await register("Another applicant")).status, 409);
    assert.equal(adoption.status, status);
    assert.equal(adoption.interests.length, 4);
  }
});

test("old interests get distinct persistent IDs and removal by an already removed ID leaves other entries intact", async (t) => {
  const { request, adoption } = await fixture(t);
  adoption.interests[1] = { ...adoption.interests[0] };
  adoption.status = AdoptionStatus.IN_PROGRESS;
  const listPath = `/adoptions/${ANIMAL_ID}/interests`;
  const list = (municipalityId) => request(listPath, { role: "analista", municipalityId });
  const remove = (id, municipalityId) => request(`/adoptions/${ANIMAL_ID}/interest/${id}`, { method: "DELETE", role: "analista", municipalityId });

  assert.equal((await list(OTHER_MUNICIPALITY)).status, 404);
  const [first, second] = await Promise.all([list(), list()]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const ids = first.body.map(({ id }) => id);
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual(second.body.map(({ id }) => id), ids);
  assert.equal((await remove(ids[0], OTHER_MUNICIPALITY)).status, 404);
  assert.equal((await remove(0)).status, 400);
  assert.deepEqual((await remove(ids[0])).body.interests.map(({ id }) => id), [ids[1]]);
  const repeated = await remove(ids[0]);
  assert.equal(repeated.status, 200);
  assert.deepEqual(repeated.body.interests.map(({ id }) => id), [ids[1]]);
  assert.equal(repeated.body.status, AdoptionStatus.IN_PROGRESS);

  const last = await remove(ids[1]);
  assert.deepEqual(last.body.interests, []);
  assert.equal(last.body.status, AdoptionStatus.IN_PROGRESS);
});

test("legacy validation-key adoption consultation routes no longer exist", async (t) => {
  const { request, calls } = await fixture(t);
  const legacy = await request("/adoptions/consult", { method: "POST", body: { cpf: CPF, validationKey: "legacy-key", municipalityId: MUNICIPALITY } });
  assert.equal(legacy.status, 404);
  assert.equal((await request(`/adoptions/by-key/legacy-key?cpf=${CPF}&municipalityId=${MUNICIPALITY}`)).status, 404);
  assert.equal(calls.length, 0);
});

test("internal adoption operators retain scoped private reads and accredited accounts receive public adoption data", async (t) => {
  const { request, calls } = await fixture(t);
  for (const role of ["admin_municipal", "analista", "servidor_publico"]) {
    const response = await request(`/adoptions?municipalityId=${OTHER_MUNICIPALITY}`, { role });
    assert.equal(response.status, 200); assert.equal(response.body[0].interests[0].name, "PRIVATE_PERSON");
    const interests = await request(`/adoptions/${ANIMAL_ID}/interests`, { role });
    assert.equal(interests.status, 200); assert.equal(interests.body[0].phone, "PRIVATE_PHONE");
  }
  for (const role of ["ong", "protetor"]) {
    const response = await request(`/adoptions?municipalityId=${OTHER_MUNICIPALITY}`, { role });
    assert.equal(response.status, 200);
    assert.equal(response.body[0].interests, undefined);
    assert.equal((await request(`/adoptions/${ANIMAL_ID}/interests`, { role })).status, 403);
  }
  assert.equal(calls.filter(({ sql }) => sql.includes("FROM adoptions a")).every(({ values }) => values[0] === MUNICIPALITY), true);
});

test("public agenda stays readable while internal creation ignores forged municipality", async (t) => {
  const { request, calls } = await fixture(t);
  assert.equal((await request(`/schedule?municipalityId=${MUNICIPALITY}`)).status, 200);
  const created = await request("/schedule", { method: "POST", role: "analista", body: { date: "2027-01-01", vacancies: 10, municipalityId: OTHER_MUNICIPALITY } });
  assert.equal(created.status, 201); assert.equal(created.body.municipality_id, MUNICIPALITY);
  assert.equal(calls.find(({ sql }) => sql.includes("INSERT INTO schedule_days")).values[4], MUNICIPALITY);
});

test("availability HTTP returns aggregates and clamps tutor municipality without private request data", async (t) => {
  const { request, calls } = await fixture(t);
  const response = await request(`/schedule/availability?municipalityId=${OTHER_MUNICIPALITY}&from=2027-01-01&to=2027-01-01`, {role:"tutor"});
  assert.equal(response.status,200); assert.equal(Array.isArray(response.body.days),true);
  assert.equal(JSON.stringify(response.body).includes("PRIVATE_"),false);
  assert.equal(JSON.stringify(response.body).includes("municipality_id"),false);
  const reads = calls.filter(({sql})=>sql.includes("SELECT id, status, schedule_date, animals, workflow_data") && sql.includes("FROM requests"));
  assert.equal(reads.length,1); assert.equal(reads[0].values[0],MUNICIPALITY);
  assert.equal((await request(`/schedule/availability?municipalityId=${MUNICIPALITY}&from=invalid`)).status,400);
});
