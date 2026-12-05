import assert from "node:assert/strict";
import test from "node:test";
import { pool } from "../src/db/index.js";
import { clinicalRecordAccess } from "../src/services/config-permission.js";
import { animalHistory, downloadHistoryDocument, recordClinicalVisit, searchClinicalAnimals } from "../src/services/registered-animals/animal-history-handlers.js";
import { animalRequestFacts } from "../src/services/registered-animals/animal-history.js";
import { clinicalVisitInput } from "../src/services/registered-animals/clinical-visit.js";
import { completeAdoptionAnimal, registerAdoptionAnimal } from "../src/services/registered-animals/adoption-animal.js";
import { AnimalRecordType, ClinicalRecordPermission } from "../../shared/animal-history-contract.js";
import { ProcedureStatus } from "../../shared/request-procedure-contract.js";

const CITY = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const ANIMAL = "44444444-4444-4444-8444-444444444444";
const SECOND = "55555555-5555-4555-8555-555555555555";
const EVENT = "66666666-6666-4666-8666-666666666666";
const staff = { id: USER, role: "analista", municipalityId: CITY };
const group = { id: "clinical", allowedMenuItems: [ClinicalRecordPermission.READ], allowedConfigItems: [ClinicalRecordPermission.WRITE] };

function permissionValue(key) {
  if (key === "permission_groups") return [group];
  if (key === "castragestao:teams") return { users: [{ id: USER, permissionGroupId: group.id }] };
  return [];
}

function mockPool(t, query) {
  const previous = { query: pool.query, connect: pool.connect };
  pool.query = query;
  pool.connect = async () => ({ query, release() {} });
  t.after(() => Object.assign(pool, previous));
}

function response() {
  return {
    code: 200,
    set() { return this; },
    status(code) { this.code = code; return this; },
    json(value) { this.value = value; return this; },
  };
}

test("clinical permissions require the current municipality and separate reading from writing", async () => {
  const db = { query: async (_sql, [key]) => ({ rows: [{ value: key === "permission_groups" ? [{ ...group, allowedConfigItems: [] }] : permissionValue(key) }] }) };
  assert.deepEqual(await clinicalRecordAccess(staff, CITY, db), { read: true, write: false });
  assert.deepEqual(await clinicalRecordAccess(staff, OTHER, db), { read: false, write: false });
  assert.deepEqual(await clinicalRecordAccess({ ...staff, id: SECOND }, CITY, db), { read: false, write: false });
  assert.deepEqual(await clinicalRecordAccess({ ...staff, role: "tutor" }, CITY, db), { read: false, write: false });
});

test("search keeps the session municipality and checks both normalized identifiers", async (t) => {
  mockPool(t, async (sql, values) => {
    if (sql.includes("FROM config")) return { rows: [{ value: permissionValue(values[0]) }] };
    assert.match(sql, /x\.municipality_id=\$1/);
    assert.match(sql, /r\.municipality_id=\$1/);
    assert.deepEqual(values, [CITY, null, "123.456.789-00", "12345678900", "12345678900", "unconfirmed", 26]);
    return { rows: [{ id: ANIMAL, name: "Lua", tutor_name: "Tutora", cpf: "12345678900" }] };
  });
  const res = response();
  await searchClinicalAnimals({ user: staff, query: {}, body: { municipalityId: OTHER, query: "123.456.789-00", microchip: "unconfirmed" } }, res);
  assert.equal(res.value.animals[0].cpf, "12345678900");
  assert.equal(res.value.animals[0].microchipStatus, "absent");
});

test("the animal's future visits, completed procedures and prescription snapshots follow its ID", () => {
  const create = (requestTypeId, status, date, updatedAt) => ({ requestTypeId, status, schedule: { date, slotTime: "10:00" }, updatedAt });
  const request = {
    id: EVENT, protocol: "1", request_type: "PROCEDIMENTO", animal_id: ANIMAL,
    animals: [
      { id: ANIMAL, procedures: [create("a", ProcedureStatus.DONE, "2026-12-03", "2026-12-03T14:30Z")] },
      { id: SECOND, procedures: [
        create("b", ProcedureStatus.SCHEDULED, "2026-12-02"),
        create("c", ProcedureStatus.SCHEDULED, "2026-12-05"),
        create("d", ProcedureStatus.DONE, "2026-12-01", "2026-12-01T14:00Z"),
      ], prescriptions: [{ number: "2", professionalRegistry: "CRMV-SC 123", text: "Orientações", extra: "internal" }] },
    ],
  };
  const facts = animalRequestFacts([request], SECOND, staff, new Date("2026-12-03T15:00Z"));
  assert.equal(facts.nextSchedule.name, "c");
  assert.equal(facts.latestProcedure.name, "d");
  assert.equal(facts.receipts[0].professionalRegistry, "CRMV-SC 123");
  assert.equal(facts.receipts[0].extra, undefined);
  assert.equal(facts.procedures.some(({ name }) => name === "a"), false);
});

test("history and attachments require ownership and clinical data never enter the tutor response", async (t) => {
  let matchesOwner = true;
  mockPool(t, async (sql, values) => {
    if (sql.includes("SELECT a.* FROM animals a WHERE")) {
      assert.deepEqual(values, [SECOND, CITY, USER]);
      return { rows: matchesOwner ? [{ id: SECOND, name: "Lua" }] : [] };
    }
    if (sql.includes("WITH events")) {
      assert.match(sql, /a\.record_type<>\$6 AND r\.tutor_id=\$3/);
      assert.deepEqual(values.slice(0, 3), [SECOND, CITY, USER]);
      return { rows: [{ id: "record:" + EVENT, type: "CIRURGIA_REALIZADA", title: "Atendimento", occurred_at: "2026-12-01T10:00Z" }] };
    }
    if (sql.includes("FROM animal_tutors")) return { rows: [{ id: EVENT, tutor_name: "Tutora", cpf: "12345678900", active: true }] };
    assert.ok(!sql.includes("WITH ORDINALITY AS medication"), "tutor history must not read clinical medications");
    return { rows: [] };
  });
  const req = { user: { ...staff, role: "tutor" }, query: { municipalityId: OTHER }, params: { id: SECOND, requestId: EVENT, attachmentId: "attachment-a" } };
  const res = response();
  await animalHistory(req, res);
  assert.equal(res.value.tutor.cpf, undefined);
  assert.equal(res.value.tutor.cpfEnding, "00");
  assert.equal(res.value.history[0].clinical, undefined);
  assert.deepEqual(res.value.medications, []);
  matchesOwner = false;
  await assert.rejects(animalHistory(req, res), { status: 404 });
  await assert.rejects(downloadHistoryDocument(req, res), { status: 404 });
});

test("staff history exposes medications from visits outside the visible timeline page", async (t) => {
  const medication = { id: EVENT + ":1", name: "Medicamento de teste", dose: "Dose cadastrada", occurredAt: "2026-11-01T10:00:00Z" };
  mockPool(t, async (sql, values) => {
    if (sql.includes("FROM config") && sql.includes("WHERE key=$1")) {
      return { rows: [{ value: permissionValue(values[0]) }] };
    }
    if (sql.includes("SELECT a.* FROM animals a WHERE")) return { rows: [{ id: ANIMAL }] };
    if (sql.includes("WITH ORDINALITY AS medication")) {
      assert.match(sql, /a\.animal_id=\$1 AND a\.municipality_id=\$2 AND a\.record_type=\$3/);
      assert.deepEqual(values, [ANIMAL, CITY, AnimalRecordType.CLINICAL_VISIT]);
      return { rows: [medication] };
    }
    return { rows: [] };
  });
  const res = response();
  await animalHistory({ user: staff, query: { municipalityId: OTHER }, params: { id: ANIMAL } }, res);
  assert.deepEqual(res.value.history, []);
  assert.deepEqual(res.value.medications, [medication]);
});

test("records clinical authorship from the authenticated account with or without CRMV", async (t) => {
  const recorded = [];
  mockPool(t, async (sql, values) => {
    if (sql.includes("FROM config")) return { rows: [{ value: permissionValue(values[0]) }] };
    if (sql.includes("SELECT a.* FROM animals a WHERE")) return { rows: [{ id: ANIMAL }] };
    if (sql.includes("INSERT INTO animal_records")) {
      const [id, animalId, city, type, data, actor] = values;
      assert.deepEqual([animalId, city, type, actor], [ANIMAL, CITY, AnimalRecordType.CLINICAL_VISIT, USER]);
      recorded.push(JSON.parse(data));
      return { rows: [{ id }] };
    }
    return { rows: [] };
  });
  const req = { user: staff, authUser: { name: "Veterinária" }, query: {}, params: { id: ANIMAL },
    body: { visitId: EVENT, weight: "9,8", municipalityId: OTHER, professionalRegistry: "forged" } };
  await assert.rejects(recordClinicalVisit({ ...req, user: { ...staff, id: SECOND },
    authUser: { ...req.authUser, professional_registry: "CRMV-SC 123" } }, response()), { status: 403 });
  const withoutRegistry = response();
  await recordClinicalVisit(req, withoutRegistry);
  assert.equal(withoutRegistry.code, 201);
  assert.equal(Object.hasOwn(recorded[0], "professionalRegistry"), false);

  const withRegistry = response();
  await recordClinicalVisit({ ...req, authUser: { ...req.authUser, professional_registry: "CRMV-SC 123" },
    body: { ...req.body, visitId: SECOND } }, withRegistry);
  assert.equal(withRegistry.code, 201);
  assert.equal(recorded[1].professionalRegistry, "CRMV-SC 123");
  assert.deepEqual(recorded.map(({ professionalName, weightKg }) => ({ professionalName, weightKg })), [
    { professionalName: "Veterinária", weightKg: 9.8 }, { professionalName: "Veterinária", weightKg: 9.8 },
  ]);
  assert.throws(() => clinicalVisitInput({ medications: [{ dose: "10" }] }), { status: 400 });
});

test("adoption registers one identity without a chip and limits tutor changes to the municipality", async () => {
  const adoption = { id: EVENT, animal_name: "Lua", municipality_id: CITY };
  const calls = [];
  const client = { async query(sql, values) {
    calls.push({ sql, values });
    if (sql.includes("INSERT INTO animals") || sql.includes("SELECT a.* FROM animals")) return { rows: [{ id: ANIMAL }] };
    if (sql.includes("INSERT INTO animal_tutors")) return { rows: [{ id: SECOND }] };
    return { rows: [] };
  } };
  assert.equal((await registerAdoptionAnimal(client, { adoption, userId: USER })).id, ANIMAL);
  assert.ok(calls.some(({ values }) => values.includes(AnimalRecordType.ADOPTION_REGISTRATION)));
  await completeAdoptionAnimal(client, { adoption: { ...adoption, animal_id: ANIMAL }, microchip: "chip-123",
    tutor: { tutor: "Tutora", cpf: "12345678900" }, adoptedAt: new Date(), userId: USER });
  const custody = calls.find(({ sql }) => sql.includes("UPDATE animal_tutors"));
  assert.match(custody.sql, /municipality_id=\$2/);
  assert.deepEqual(custody.values, [ANIMAL, CITY]);
});
