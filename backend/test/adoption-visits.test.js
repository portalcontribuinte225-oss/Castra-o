import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { AdoptionStatus, AdoptionVisitStatus, adoptionVisitBooking } from "../../shared/adoption-contract.js";
import { ScheduleKind, allocateScheduleBookings } from "../../shared/schedule-contract.js";
import { adoptionInvitationDetails } from "../src/services/adoption-invitations.js";
import { bookAdoptionVisit } from "../src/services/adoption-visits.js";
import { scheduleReservationBookings } from "../src/services/schedule/schedule-booking.js";
import { completeAdoptionAnimal } from "../src/services/registered-animals/adoption-animal.js";
import { scheduleAdoptionProcedure } from "../src/services/adoption-procedures.js";

const date = "2099-07-01";
const municipalityId = randomUUID();
const adoptionId = randomUUID();
const interest = { id: randomUUID(), name: "Maria", phone: "48999999999" };
const actor = { id: randomUUID(), name: "Equipe" };
const day = { id: randomUUID(), date, active: true, municipality_id: municipalityId, slots: [{ time: "14:00", vacancies: 1 }] };
const occurrenceKey = `day:${day.id}`;
const selection = { operationId: randomUUID(), interestId: interest.id, occurrenceKey, date, time: "14:00" };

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

function bookingDatabase(reservations = []) {
  let visit;
  const trace = [];
  const database = { connect: async () => ({ release() {}, async query(sql, params = []) {
    trace.push(sql);
    if (sql.includes("pg_advisory_xact_lock") || ["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
    if (sql.includes("FROM config")) {
      assert.equal(params[1], municipalityId);
      return { rows: [] };
    }
    assert.equal(params[0], sql.startsWith("INSERT INTO adoption_visits") ? selection.operationId : municipalityId);
    if (sql.startsWith("SELECT * FROM adoptions")) return { rows: [{ status: AdoptionStatus.AVAILABLE, interests: [interest] }] };
    if (sql.includes("FROM adoption_visits v") && !sql.includes("FROM requests")) return { rows: visit ? [visit] : [] };
    if (sql.includes("FROM schedule_days")) return { rows: [day] };
    if (sql.includes("FROM requests")) return { rows: reservations };
    if (sql.startsWith("INSERT INTO adoption_visits")) {
      visit = { id: params[0], adoptionId, status: AdoptionVisitStatus.PENDING, visitAt: "2099-07-01T17:00:00Z" };
      return { rows: [] };
    }
    if (sql.startsWith("UPDATE adoptions SET")) return { rows: [] };
    throw new Error(`Unexpected visit booking query: ${sql}`);
  } }) };
  return { database, trace };
}

test("booking a visit retries without a duplicate insert or a numbered request", async () => {
  const { database, trace } = bookingDatabase();
  const args = { municipalityId, adoptionId, body: selection, actor };
  assert.equal((await bookAdoptionVisit(args, database)).created, true);
  assert.equal((await bookAdoptionVisit(args, database)).created, false);
  assert.equal(trace.filter((sql) => sql.startsWith("INSERT INTO adoption_visits")).length, 1);
  assert.ok(trace.every((sql) => !/INSERT INTO requests|document_sequences/i.test(sql)));
});

test("an occupied last slot rolls back the visit and leaves the selection untouched", async () => {
  const { database, trace } = bookingDatabase([{ schedule_date: date, visit_occurrence_key: occurrenceKey, visit_time: "14:00" }]);
  await assert.rejects(bookAdoptionVisit({ municipalityId, adoptionId, body: selection, actor }, database), { status: 409 });
  assert.equal(trace.at(-1), "ROLLBACK");
  assert.ok(trace.every((sql) => !sql.startsWith("UPDATE adoptions")));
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
