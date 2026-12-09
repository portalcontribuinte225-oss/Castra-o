import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import express from "express";
import { AdoptionProcessAction, AdoptionStatus, AdoptionVisitStatus, adoptionVisitBooking } from "../../shared/adoption-contract.js";
import { ScheduleKind, allocateScheduleBookings } from "../../shared/schedule-contract.js";
import { pool } from "../src/db/index.js";
import adoptionsRouter from "../src/routes/adoptions.js";
import { adoptionInvitationDetails } from "../src/services/adoption-invitations.js";
import { scheduleReservationBookings } from "../src/services/schedule/schedule-booking.js";
import { completeAdoptionAnimal } from "../src/services/registered-animals/adoption-animal.js";
import { scheduleAdoptionProcedure } from "../src/services/adoption-procedures.js";
import { REQUEST_TYPES_CONFIG_KEY } from "../src/services/request-type-defaults.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";

const date = "2099-07-01";
const municipalityId = randomUUID();
const adoptionId = randomUUID();
const interest = { id: randomUUID(), name: "Maria", phone: "48999999999" };
const actor = { id: randomUUID(), name: "Equipe" };
const day = { id: randomUUID(), date, active: true, municipality_id: municipalityId, slots: [{ time: "14:00", vacancies: 1 }] };
const occurrenceKey = `day:${day.id}`;
const selection = { operationId: randomUUID(), occurrenceKey, date, time: "14:00" };

test("a visit uses one exact slot and preserves the rest of the standard agenda", () => {
  const days = [{ date, occurrenceKey, kind: ScheduleKind.REGULAR,
    slots: [{ time: "14:00", vacancies: 2 }, { time: "15:00", vacancies: 1 }] }];
  const visit = { date, occurrenceKey, time: "14:00" };
  const reservations = scheduleReservationBookings([{ schedule_date: date,
    visit_occurrence_key: occurrenceKey, visit_time: visit.time }]);
  const [reserved] = allocateScheduleBookings(days, [...reservations, adoptionVisitBooking(visit)]);
  assert.deepEqual(reserved.slots.map(({ remaining }) => remaining), [0, 1]);
  const [other] = allocateScheduleBookings(days, [adoptionVisitBooking({ ...visit, occurrenceKey: "day:removed" })]);
  assert.deepEqual(other.slots.map(({ remaining }) => remaining), [2, 1]);
});

test("acceptance selects one interest under the tenant row lock without creating a visit or a protocol", async (t) => {
  const otherInterest = { ...interest, id: randomUUID() };
  const foreignAdoptionId = randomUUID();
  const otherMunicipalityId = randomUUID();
  const record = { id: adoptionId, municipality_id: municipalityId, status: AdoptionStatus.AVAILABLE, interests: [interest, otherInterest] };
  const users = new Map();
  const { query, connect } = pool;
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "adoption-selection-route-tests";
  const token = registerTestSession(users, { id: actor.id, name: actor.name, role: "admin_municipal", municipalityId });
  const trace = [];
  let lockTail = Promise.resolve();
  pool.query = async (sql, values) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    assert.match(sql, /FROM municipalities/);
    assert.deepEqual(values, [municipalityId]);
    return { rows: [{ id: municipalityId }] };
  };
  pool.connect = async () => {
    let unlock;
    return { release() { unlock?.(); }, async query(sql, values) {
      trace.push(sql);
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
      if (sql.includes("FOR UPDATE")) {
        assert.equal(values[0], municipalityId);
        const previous = lockTail;
        lockTail = new Promise((resolve) => { unlock = resolve; });
        await previous;
        return { rows: values[1] === adoptionId ? [structuredClone(record)] : [] };
      }
      if (sql.startsWith("UPDATE adoptions")) {
        assert.deepEqual(values.slice(3), [adoptionId, municipalityId]);
        Object.assign(record, { status: values[0], selected_interest_id: values[1], process_history: JSON.parse(values[2]) });
      } else {
        assert.match(sql, /SELECT a\.\*.*FROM adoptions a/s);
        assert.deepEqual(values, [adoptionId, municipalityId]);
      }
      return { rows: [structuredClone(record)] };
    } };
  };
  const app = express();
  app.use(express.json());
  app.use("/adoptions", adoptionsRouter);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    Object.assign(pool, { query, connect });
    if (secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secret;
  });
  const accept = (interestId, id = adoptionId) => fetch(`http://127.0.0.1:${server.address().port}/adoptions/${id}?municipalityId=${otherMunicipalityId}`, {
    method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ process_action: AdoptionProcessAction.START, interest_id: interestId }),
  });
  assert.equal((await accept(interest.id, foreignAdoptionId)).status, 404);
  assert.equal((await accept(randomUUID())).status, 400);
  const results = await Promise.all([accept(interest.id), accept(otherInterest.id)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  const chosen = await results.find(({ status }) => status === 200).json();
  assert.equal(chosen.status, AdoptionStatus.IN_PROGRESS);
  assert.equal(chosen.selected_interest_id, record.selected_interest_id);
  assert.deepEqual(chosen.process_history.map(({ action, interestId }) => ({ action, interestId })),
    [{ action: AdoptionProcessAction.START, interestId: chosen.selected_interest_id }]);
  assert.equal(trace.filter((sql) => sql.startsWith("UPDATE adoptions")).length, 1);
  assert.ok(trace.every((sql) => !/adoption_visits|requests|document_sequences|schedule_days/i.test(sql)));
});

test("preview reads the invitation while explicit confirmation performs the update", async () => {
  const token = "a".repeat(43);
  const statements = [];
  const database = { async query(sql, params) {
    statements.push(sql);
    assert.equal(params[0], createHash("sha256").update(token).digest("hex"));
    return { rows: [{ status: params[2] || AdoptionVisitStatus.PENDING }] };
  } };
  assert.equal((await adoptionInvitationDetails(token, false, database)).status, AdoptionVisitStatus.PENDING);
  assert.equal((await adoptionInvitationDetails(token, true, database)).status, AdoptionVisitStatus.CONFIRMED);
  assert.match(statements[0], /^SELECT/);
  assert.match(statements[1], /^UPDATE/);
  await assert.rejects(adoptionInvitationDetails("invalid", true, database), { status: 404 });
});

test("delivery links the tutor and uses the tutor's neighborhood for an animal without microchip", async () => {
  const animalId = randomUUID();
  const relationshipId = randomUUID();
  const calls = [];
  const client = { async query(sql, values) {
    calls.push({ sql, values });
    if (sql.includes("SELECT") && sql.includes("FROM animals a") && !sql.includes("INSERT INTO")) {
      return { rows: [{ id: animalId, metadata: { registration: { coat: "caramelo" } }, microchip: null }] };
    }
    return { rows: [{ id: relationshipId }] };
  } };
  const animal = await completeAdoptionAnimal(client, { adoption: { id: adoptionId, municipality_id: municipalityId, animal_id: animalId },
    tutor: { tutor: "Maria", cpf: "00000000000", neighborhood: "Centro" }, adoptedAt: new Date(), userId: actor.id });
  assert.equal(animal.microchip, "");
  assert.equal(animal.neighborhood, "Centro");
  assert.ok(calls.some(({ sql, values }) => sql.includes("INSERT INTO animal_tutors") && values.includes(municipalityId) && values.includes("Centro")));
  assert.ok(calls.every(({ sql }) => !/INSERT INTO requests|document_sequences/i.test(sql)));
});

test("an identical procedure booking returns the existing protocol before reserving another vacancy", async () => {
  const request = { id: randomUUID(), protocol: "000001/2099", municipality_id: municipalityId };
  const trace = [];
  const database = { connect: async () => ({ release() {}, async query(sql, values) {
    trace.push(sql);
    if (sql.startsWith("SELECT * FROM adoptions")) {
      return { rows: [{ id: adoptionId, animal_id: randomUUID(), status: AdoptionStatus.ADOPTED }] };
    }
    if (sql.includes("FROM requests")) {
      assert.deepEqual(values, [municipalityId, adoptionId, selection.operationId]);
      return { rows: [request] };
    }
    return { rows: [] };
  } }) };
  const result = await scheduleAdoptionProcedure({ municipalityId, adoptionId, user: actor,
    body: { ...selection, procedureId: "catalog-procedure" } }, database);
  assert.deepEqual(result, { request, created: false });
  assert.ok(trace.every((sql) => !sql.includes("INSERT INTO requests")));
});

test("adoption books one vacancy and protocol for several procedures of the same animal", async () => {
  const animal = { id: randomUUID(), name: "Mel", species: "Canino", sex: "Fêmea", status: "ATIVO",
    metadata: { registration: { neighborhood: "Centro" } } };
  const tutor = { account_id: randomUUID(), tutor_name: "Maria", cpf: "52998224725", phone: "48999999999", neighborhood: "Centro" };
  const procedures = [{ id: "castration", name: "Castração" }, { id: "vaccine", name: "Vacinação" }];
  const requestTypeIds = procedures.map(({ id }) => id);
  const writes = [];
  const database = { connect: async () => ({ release() {}, async query(sql, values) {
    if (sql.startsWith("SELECT * FROM adoptions")) return { rows: [{ id: adoptionId, status: AdoptionStatus.ADOPTED, animal_id: animal.id }] };
    if (sql.includes("FROM animal_tutors t") && sql.includes("LEFT JOIN users")) return { rows: [tutor] };
    if (sql.includes("FROM animals a")) return { rows: [animal] };
    if (sql.includes("FROM municipalities m LEFT JOIN config")) return { rows: [{ key: REQUEST_TYPES_CONFIG_KEY, value: procedures }] };
    if (sql.includes("FROM schedule_days")) return { rows: [day] };
    if (sql.includes("FROM requests") || sql.includes("FROM config")) return { rows: [] };
    if (sql.includes("INSERT INTO document_counters")) {
      writes.push({ sequence: values[1] });
      return { rows: [{ seq: 1 }] };
    }
    if (sql.includes("INSERT INTO requests")) {
      const row = { id: values.at(-1), municipality_id: municipalityId, protocol: values[1], status: "NOVA",
        animals: JSON.parse(values[15]), request_type: values[16], schedule_date: values[20], workflow_data: JSON.parse(values[30]) };
      writes.push(row);
      return { rows: [row] };
    }
    return { rows: [] };
  } }) };
  const user = { ...actor, role: "admin_municipal", municipality_id: municipalityId };
  const args = { municipalityId, adoptionId, user };
  await assert.rejects(scheduleAdoptionProcedure({ ...args, body: { ...selection, requestTypeIds: [] } }, database), { status: 400 });
  const { request } = await scheduleAdoptionProcedure({ ...args, body: { ...selection, requestTypeIds } }, database);
  assert.equal(writes.length, 2);
  assert.ok(writes[0].sequence);
  assert.equal(request.protocol, writes[1].protocol);
  assert.equal(writes[1].request_type, "Castração, Vacinação");
  assert.equal(writes[1].animals.length, 1);
  assert.deepEqual(writes[1].animals[0].requestTypeIds, requestTypeIds);
  assert.equal(writes[1].workflow_data.scheduleSlotTime, selection.time);
});
