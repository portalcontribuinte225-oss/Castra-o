import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import requestsRouter from "../src/routes/requests.js";
import { pool } from "../src/db/index.js";
import { CLOSED_WITHOUT_ATTENDANCE, ProcedureAction, ProcedureActionErrorCode, ProcedureStatus, deriveRequestStatus, resolveRequestProcedures } from "../../shared/request-procedure-contract.js";
import { DocumentSequence, documentNumberYear } from "../../shared/document-number-contract.js";
import { buildScheduleOccurrences, requestScheduleBookings, scheduleLocalDate } from "../../shared/schedule-contract.js";
import { allocateScheduleAvailability } from "./fixtures/schedule-availability.js";
import { RECEPTION_WORKFLOW_KEY, receptionSlotKey, receptionVisits } from "../../shared/request-reception-contract.js";
import { NO_SHOW_CANCEL_REASON } from "../../shared/notification-contract.js";
import { REQUEST_CONTACT_CPF_KEY, RequestOrigin, RequestStatus } from "../../shared/request-contract.js";
import { RequestHistoryEvent } from "../../shared/request-history-contract.js";
import { DocumentReviewStatus, RequestDocumentStage } from "../../shared/document-reuse-contract.js";
import { decorateRequestDocuments } from "../src/services/documents/document-reviews.js";
import { canonicalDocumentDefinition } from "../src/services/documents/document-policy.js";
import { createReceivedDocument } from "../src/services/documents/request-documents.js";
import { deriveProcedureRequestState } from "../src/services/procedure-actions/procedure-request-state.js";
import { bookingChanged } from "../src/services/schedule/schedule-booking.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { AnimalRecordType, ClinicalRecordPermission } from "../../shared/animal-history-contract.js";
import { DoseUnit, MEDICATION_SETTINGS_CONFIG_KEY } from "../../shared/medication-settings-contract.js";
import { AttendanceDoseSource } from "../../shared/quick-attendance-contract.js";
import { REQUESTS_MENU_ITEM } from "../../shared/staff-notifications-contract.js";
import { WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceMenu } from "../../shared/config-permission-contract.js";
import { visibleRequest } from "../src/services/request-visibility.js";

const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY_ID = "22222222-2222-4222-8222-222222222222";
const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
const DAY_ID = "77777777-7777-4777-8777-777777777777";
const ANIMAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SECOND_ANIMAL_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const MEDICATION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STAFF = { id: "44444444-4444-4444-8444-444444444444", role: "admin_municipal", municipalityId: MUNICIPALITY_ID, name: "Veterinária", professionalRegistry: "CRMV 1234" };
const TUTOR = { id: "55555555-5555-4555-8555-555555555555", role: "tutor", municipalityId: MUNICIPALITY_ID };
const FUTURE_DATE = `01/01/${new Date().getFullYear() + 1}`;
const LATER_DATE = `02/01/${new Date().getFullYear() + 1}`;
const REQUEST_TYPES = [{ id: "castration", name: "Castração", active: true, documents: [] }, { id: "microchip", name: "Microchipagem", active: true, documents: [] }];
const clone = (value) => structuredClone(value);
const clientFetch = globalThis.fetch;

function twoAnimalRequest(overrides = {}) {
  return {
    id: REQUEST_ID, municipality_id: MUNICIPALITY_ID, status: "NOVA", origin: "INTERNA", request_type: "Castração, Microchipagem",
    schedule_date: FUTURE_DATE, schedule_location_name: "Local A", tags: [], documents: [], history: [], created_at: "2026-11-01T00:00:00Z",
    animals: [{ name: "Bidu", requestTypeIds: ["castration", "microchip"] }, { name: "Mel", requestTypeIds: ["castration", "microchip"] }],
    workflow_data: { followUp: { enabled: false }, scheduleOccurrenceKey: `day:${DAY_ID}`, scheduleSlotTime: "08:00" }, ...overrides,
  };
}

async function fixture(t, existing, { requiredDocument = false, requiredDocumentFor, vacancies = 10, quick = false, failClinicalVisit = false,
  groups = [], collisionChip, requestTypes = REQUEST_TYPES } = {}) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET, fetch: globalThis.fetch };
  process.env.JWT_SECRET = "procedure-route-tests-only";
  const sessions = new Map();
  const counters = { prescription: 0 };
  let row = clone(existing);
  const scheduleDays = [{ id: DAY_ID, date: FUTURE_DATE, active: true, slots: [{ time: "08:00", vacancies }] },
    { id: "88888888-8888-4888-8888-888888888888", date: LATER_DATE, active: true, slots: [{ time: "09:00", vacancies }] }];
  const types = requestTypes.map((type) => requiredDocument && (!requiredDocumentFor || requiredDocumentFor === type.id)
    ? { ...type, documents: [{ id: "identity", name: "Documento de identidade", required: true, active: true }] } : type);
  const configuration = new Map([["castragestao:request-types", types], ["castragestao:document-types", []]]);
  const clinicalVisits = [];
  const chips = new Map(existing.animals.filter(({ id, confirmedMicrochip }) => id && confirmedMicrochip).map(({ id, confirmedMicrochip }) => [id, confirmedMicrochip]));
  let beforeTransaction;
  const memberships = [...groups];
  if (quick) {
    const group = { id: "clinical", allowedMenuItems: [REQUESTS_MENU_ITEM, ClinicalRecordPermission.READ], allowedConfigItems: [ClinicalRecordPermission.WRITE] };
    if (!memberships.some(({ user }) => user.id === STAFF.id)) memberships.push({ user: STAFF, group });
    configuration.set("castragestao:species", [{ id: "dog", name: "Canino" }]);
    configuration.set(MEDICATION_SETTINGS_CONFIG_KEY, [{ id: MEDICATION_ID, name: "Amostra de teste", version: 2, concentration: "10", rules: [{
        id: "rule", speciesIds: ["dog"], sexes: [], method: "proportional", minimumWeightKg: "1", maximumWeightKg: "20",
        doseMgKg: "1", maximumVolumeMl: "1",
      }] }]);
  }
  if (memberships.length) {
    configuration.set("castragestao:teams", { users: memberships.map(({ user, group }) => ({ id: user.id, permissionGroupId: group.id })) });
    configuration.set("permission_groups", memberships.map(({ group }) => group));
  }
  async function query(sql, values = []) {
    const session = resolveTestSession(sql, values, sessions);
    if (session) return session;
    if (sql.startsWith("SELECT id, name, slug FROM municipalities")) return { rows: [MUNICIPALITY_ID, OTHER_MUNICIPALITY_ID].includes(values[0]) ? [{ id: values[0] }] : [] };
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql) || sql.includes("pg_advisory_xact_lock")) {
      if (quick && sql === "BEGIN") beforeTransaction = { request: clone(row), visits: clinicalVisits.length, chips: new Map(chips) };
      if (quick && sql === "ROLLBACK") {
        row = beforeTransaction.request;
        clinicalVisits.length = beforeTransaction.visits;
        chips.clear();
        for (const [id, code] of beforeTransaction.chips) chips.set(id, code);
      }
      return { rows: [] };
    }
    if (sql.includes("FROM municipalities m LEFT JOIN config")) return { rows: [...configuration].map(([key, value]) => ({ key, value: clone(value), municipality_id: values[0] })) };
    if (sql.startsWith("SELECT municipality_id, key, value FROM config")) {
      return { rows: [...configuration].map(([key, value]) => ({ key, value: clone(value), municipality_id: row.municipality_id })) };
    }
    if (sql.includes("SELECT value FROM config")) return { rows: [{ value: clone(configuration.get(values[0])) }] };
    if (sql.startsWith("SELECT municipality_id FROM requests")) return { rows: row.id === values[0] ? [{ municipality_id: row.municipality_id }] : [] };
    if (sql.includes("SELECT * FROM schedule_days")) {
      assert.deepEqual(values, [row.municipality_id]);
      return { rows: clone(scheduleDays) };
    }
    if (sql.includes("SELECT id, status, schedule_date, animals, workflow_data") && sql.includes("FROM requests")) {
      assert.equal(values[0], row.municipality_id);
      return { rows: row.id === values[2] ? [] : [clone(row)] };
    }
    if (sql.includes("INSERT INTO document_counters")) {
      assert.deepEqual(values.slice(0, 2), [row.municipality_id, DocumentSequence.PRESCRIPTION]);
      counters.prescription += 1;
      return { rows: [{ seq: counters.prescription }] };
    }
    if (sql.includes("SELECT a.* FROM animals a WHERE")) {
      assert.equal(values[1], MUNICIPALITY_ID);
      assert.ok([ANIMAL_ID, SECOND_ANIMAL_ID].includes(values[0]));
      const id = values[0];
      return { rows: [{ id, status: "ATIVO", species: "Canino", sex: "Macho", microchip: chips.get(id),
        metadata: { declaredMicrochip: existing.animals.find((animal) => animal.id === id)?.declaredMicrochip } }] };
    }
    if (sql.startsWith("SELECT id FROM animals WHERE microchip=")) return { rows: collisionChip === values[0] ? [{ id: SECOND_ANIMAL_ID }] : [] };
    if (sql.startsWith("INSERT INTO audit_logs")) return { rows: [] };
    if (sql.startsWith("UPDATE animals SET microchip=")) {
      chips.set(values[0], values[1]);
      return { rows: [{ id: values[0], microchip: values[1] }] };
    }
    if (sql.includes('FROM animal_records') && sql.includes('AS "requestTypeIds"')) {
      assert.deepEqual(values.slice(1), [AnimalRecordType.CLINICAL_VISIT, scheduleLocalDate()]);
      return { rows: values[0] === MUNICIPALITY_ID ? clinicalVisits.map((visit) => ({
        requestId: REQUEST_ID, animalId: ANIMAL_ID, weight: String(visit.weightKg),
        requestTypeIds: visit.requestTypeIds, medications: visit.medications,
      })) : [] };
    }
    if (sql.includes("INSERT INTO animal_records")) {
      if (values[3] !== AnimalRecordType.CLINICAL_VISIT) return { rows: [] };
      if (failClinicalVisit) throw new Error("Clinical visit write failed");
      assert.deepEqual([values[1], values[2], values[5], values[6]], [ANIMAL_ID, MUNICIPALITY_ID, STAFF.id, REQUEST_ID]);
      clinicalVisits.push(JSON.parse(values[4]));
      return { rows: [{ id: values[0] }] };
    }
    if (sql.startsWith("SELECT * FROM requests")) {
      if (sql.includes("tutor_id=$2")) {
        const owned = row.id === values[0] && row.tutor_id === values[1] && row.municipality_id === values[2];
        return { rows: owned ? [clone(row)] : [] };
      }
      const match = row.id === values[0] && (!sql.includes("municipality_id = $2") || row.municipality_id === values[1]);
      return { rows: match ? [clone(row)] : [] };
    }
    if (sql.startsWith("UPDATE requests SET")) {
      assert.equal(values[values.length - 1], row.municipality_id);
      for (const [, key, parameter] of sql.split(/\bWHERE\b/)[0].matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
        const value = values[Number(parameter) - 1];
        row[key] = ["workflow_data", "documents", "animals", "tags"].includes(key) ? JSON.parse(value) : value;
      }
      const history = sql.match(/history = (?:history|COALESCE\(history, '\[\]'::jsonb\)) \|\| \$(\d+)::jsonb/);
      if (history) row.history.push(...JSON.parse(values[Number(history[1]) - 1]));
      row.updated_at = new Date(Math.max(Date.now(), row.updated_at ? Date.parse(row.updated_at) + 1 : 0)).toISOString();
      return { rows: [clone(row)] };
    }
    throw new Error(`Unexpected test SQL: ${sql}`);
  }
  pool.query = query;
  pool.connect = async () => ({ query, release() {} });
  globalThis.fetch = async () => { throw new Error("External transport is forbidden in route tests"); };
  const app = express();
  app.use(express.json());
  app.use("/requests", requestsRouter);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query; pool.connect = previous.connect; globalThis.fetch = previous.fetch;
    if (previous.secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous.secret;
  });
  async function call(body, { user = STAFF, method = "POST", path = `/requests/${REQUEST_ID}/procedures/action` } = {}) {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${registerTestSession(sessions, user)}` },
      body: method === "GET" ? undefined : JSON.stringify(method === "POST" ? { expectedUpdatedAt: row.updated_at || "", ...body } : body),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }
  return { call, row: () => row, scheduleDays, clinicalVisits, chips, documentRows: () => decorateRequestDocuments(row, { requestTypes: types }).documents };
}

const statusesOf = (row) => row.animals.map((animal) => animal.procedures.map((procedure) => procedure.status));

function weighVisits(row) {
  row.workflow_data[RECEPTION_WORKFLOW_KEY] = receptionVisits(row, resolveRequestProcedures(row, REQUEST_TYPES))
    .map(({ animalId, slotKey }) => ({ animalId, slotKey, arrivedAt: "2026-11-02T10:00:00Z", weight: "8.5" }));
  return row;
}

function quickRequest(overrides = {}) {
  return weighVisits(twoAnimalRequest({ status: "AGENDADA", updated_at: "2026-11-02T00:00:00Z",
    animals: [{ id: ANIMAL_ID, name: "Bidu", species: "Canino", sex: "Macho", requestTypeIds: ["castration"] }], ...overrides }));
}

test("reception releases only the animal received and weighed for the confirmed visit", async (t) => {
  const existing = quickRequest({ schedule_date: scheduleLocalDate(), animals: [
    { id: ANIMAL_ID, name: "Bidu", requestTypeIds: ["castration"] },
    { id: SECOND_ANIMAL_ID, name: "Mel", requestTypeIds: ["castration"] },
  ] });
  delete existing.workflow_data[RECEPTION_WORKFLOW_KEY];
  const { call, row, clinicalVisits } = await fixture(t, existing, { quick: true });
  const [visit] = receptionVisits(existing, resolveRequestProcedures(existing, REQUEST_TYPES));
  const data = { animalIndex: 0, slotKey: visit.slotKey };
  const receive = { action: ProcedureAction.REGISTER_ARRIVAL, data };
  const weigh = { action: ProcedureAction.RECORD_WEIGHT, data: { ...data, weight: "8,5" } };
  const initialVersion = row().updated_at;
  assert.equal((await call(receive, { user: TUTOR })).status, 403);
  assert.equal((await call(receive, { user: { ...STAFF, municipalityId: OTHER_MUNICIPALITY_ID } })).status, 404);
  assert.equal((await call({ status: RequestStatus.COMPLETED }, { method: "PATCH", path: `/requests/${REQUEST_ID}` })).status, 409);
  assert.equal((await call(weigh)).status, 409);
  assert.equal((await call(quickInput({}, visit.slotKey))).status, 409);
  assert.equal((await call(receive)).status, 200);
  assert.equal((await call(receive)).status, 200);
  assert.equal(row().history.filter(({ event }) => event === RequestHistoryEvent.ARRIVAL_REGISTERED).length, 1);
  assert.equal((await call(quickInput({}, visit.slotKey))).status, 409);
  assert.equal((await call({ ...weigh, expectedUpdatedAt: initialVersion })).status, 409);
  assert.equal((await call(weigh)).status, 200);
  assert.equal(row().workflow_data[RECEPTION_WORKFLOW_KEY][0].weight, "8.5");
  assert.equal(row().workflow_data[RECEPTION_WORKFLOW_KEY].length, 1);
  assert.equal(visibleRequest(row(), TUTOR).workflow_data[RECEPTION_WORKFLOW_KEY], undefined);
  assert.equal(visibleRequest(row(), TUTOR).history.some(({ event }) => event === RequestHistoryEvent.WEIGHT_RECORDED), false);
  assert.equal((await call({ action: ProcedureAction.QUICK_ATTENDANCE, data: { visits: [{ ...quickInput({}, visit.slotKey).data.visits[0], weight: "9" }] } })).status, 409);
  assert.equal((await call(quickInput({}, visit.slotKey))).status, 200);
  assert.equal(clinicalVisits[0].weightKg, 8.5);
  assert.equal(row().animals[1].procedures[0].status, ProcedureStatus.SCHEDULED);
});

test("a recorded arrival blocks removal only for the corresponding animal and visit", async (t) => {
  const date = scheduleLocalDate();
  const firstSlot = { date, slotTime: "08:00", occurrenceKey: `day:${DAY_ID}` };
  const laterSlot = { ...firstSlot, slotTime: "09:00" };
  const procedure = (requestTypeId, schedule) => ({ requestTypeId, schedule, status: ProcedureStatus.SCHEDULED });
  const existing = twoAnimalRequest({ status: RequestStatus.SCHEDULED, schedule_date: date, updated_at: "2026-11-02T00:00:00Z", animals: [
    { id: ANIMAL_ID, name: "Bidu", procedures: [procedure("castration", firstSlot), procedure("microchip", laterSlot)] },
    { id: SECOND_ANIMAL_ID, name: "Mel", procedures: [procedure("castration", firstSlot)] },
  ] });
  const { call, row } = await fixture(t, existing);
  const received = receptionVisits(existing, resolveRequestProcedures(existing, REQUEST_TYPES))[0];
  const versionBeforeArrival = row().updated_at;
  assert.equal((await call({ action: ProcedureAction.REGISTER_ARRIVAL, data: { animalIndex: 0, slotKey: received.slotKey } })).status, 200);
  const remove = (animalIndex, requestTypeId) => ({ action: ProcedureAction.REMOVE,
    data: { target: target(animalIndex, requestTypeId), reason: "Tutor solicitou a retirada" } });
  assert.equal((await call({ ...remove(0, "castration"), expectedUpdatedAt: versionBeforeArrival })).status, 409);
  const blocked = await call(remove(0, "castration"));
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.error, /após o registro de chegada/);
  assert.equal((await call(remove(0, "microchip"))).status, 200);
  assert.equal((await call(remove(1, "castration"))).status, 200);
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.SCHEDULED, ProcedureStatus.REMOVED], [ProcedureStatus.REMOVED]]);
});

const QUICK_SLOT = receptionSlotKey({ date: FUTURE_DATE, occurrenceKey: `day:${DAY_ID}`, slotTime: "08:00" });

const quickInput = (medication = {}, slotKey = QUICK_SLOT) => ({
  action: ProcedureAction.QUICK_ATTENDANCE,
  data: { visits: [{ animalIndex: 0, slotKey, weight: "8,5", microchip: "", requestTypeIds: ["castration"],
    medications: [{ medicationId: MEDICATION_ID, quantity: "0,85", unit: DoseUnit.VOLUME,
      version: 2, source: AttendanceDoseSource.SUGGESTED, ...medication }] }] },
});

test("procedure routes enforce the requests screen and each grant independently of animal records", async (t) => {
  const operator = { ...STAFF, role: "analista" };
  const reader = { ...STAFF, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", role: "analista" };
  const groups = [
    { user: operator, group: { id: "procedures", allowedMenuItems: [WorkspaceMenu.REQUESTS],
      [WORKSPACE_ACTION_FIELD]: [WorkspaceAction.REGISTER_PROCEDURES, WorkspaceAction.QUICK_ATTENDANCE] } },
    { user: reader, group: { id: "blocked", allowedMenuItems: [],
      [WORKSPACE_ACTION_FIELD]: [WorkspaceAction.ISSUE_PRESCRIPTIONS, WorkspaceAction.REGISTER_PROCEDURES, WorkspaceAction.QUICK_ATTENDANCE] } },
  ];
  const { call, clinicalVisits } = await fixture(t, quickRequest(), { quick: true, groups });
  const open = { method: "GET", path: "/requests/quick-attendance/options" };
  const receipts = { method: "GET", path: `/requests/quick-attendance/prescriptions?date=${scheduleLocalDate()}` };
  const rx = { action: ProcedureAction.PRESCRIPTION, data: { prescriptions: [{ animalIndex: 0, text: "Orientações registradas." }] } };
  assert.equal((await call({}, { ...open, user: operator })).status, 200);
  assert.equal((await call({}, { ...open, user: reader })).status, 403);
  assert.equal((await call(quickInput(), { user: reader })).status, 403);
  assert.equal((await call(rx, { user: operator })).status, 403);
  assert.equal((await call(rx, { user: reader })).status, 403);
  assert.equal((await call({}, { ...receipts, user: operator })).status, 403);
  assert.equal((await call({}, { ...receipts, user: reader })).status, 403);
  assert.equal((await call(quickInput(), { user: operator })).status, 200);
  assert.equal(clinicalVisits.length, 1);
});

test("quick attendance validates permissions, dose revisions and persists a visit with the procedure", async (t) => {
  const existing = quickRequest();
  const { call, row, clinicalVisits } = await fixture(t, existing, { quick: true });
  const options = "/requests/quick-attendance/options";
  const withoutClinicalPermission = { ...STAFF, id: TUTOR.id, role: "analista" };
  assert.equal((await call({}, { method: "GET", path: options, user: withoutClinicalPermission })).status, 403);
  const catalog = await call({}, { method: "GET", path: `${options}?municipalityId=${OTHER_MUNICIPALITY_ID}` });
  assert.equal(catalog.status, 200);
  assert.equal(catalog.body.medications[0].rules[0].approval, undefined);
  assert.equal(Object.hasOwn(catalog.body.medications[0].rules[0], "maximumVolumeMl"), false);
  assert.equal((await call(quickInput(), { user: withoutClinicalPermission })).status, 403);
  assert.equal((await call(quickInput(), { user: { ...STAFF, municipalityId: OTHER_MUNICIPALITY_ID } })).status, 404);
  assert.equal((await call(quickInput({ version: 1 }))).status, 409);
  assert.equal((await call(quickInput({ quantity: "1" }))).status, 409);
  assert.equal(clinicalVisits.length, 0);
  const saved = await call(quickInput());
  assert.equal(saved.status, 200);
  assert.equal(saved.body.status, "REALIZADA");
  assert.equal(row().history.at(-1).event, RequestHistoryEvent.ATTENDANCE_CLOSED);
  assert.equal(clinicalVisits[0].professionalRegistry, STAFF.professionalRegistry);
  assert.equal(clinicalVisits[0].weightKg, 8.5);
  assert.equal(clinicalVisits[0].medications[0].dose, "0.85 mL");
  const receipts = { method: "GET", path: `/requests/quick-attendance/prescriptions?date=${scheduleLocalDate()}` };
  const stored = await call({}, receipts);
  assert.equal(stored.status, 200);
  assert.deepEqual(stored.body, [{ requestId: REQUEST_ID, animalId: ANIMAL_ID, weight: "8.5", requestTypeIds: ["castration"],
    medications: [{ name: "Amostra de teste", quantity: "0.85", unit: DoseUnit.VOLUME }] }]);
  const outsideMunicipality = await call({}, { ...receipts, user: { ...STAFF, municipalityId: OTHER_MUNICIPALITY_ID } });
  assert.equal(outsideMunicipality.status, 200);
  assert.deepEqual(outsideMunicipality.body, []);
  assert.equal((await call({ ...quickInput(), expectedUpdatedAt: existing.updated_at })).status, 409);
  assert.equal(clinicalVisits.length, 1);
});

test("quick attendance remains available to staff with clinical permission and no CRMV", async (t) => {
  const { call, clinicalVisits } = await fixture(t, quickRequest(), { quick: true });
  const user = { ...STAFF, professionalRegistry: "" };
  const options = await call({}, { method: "GET", path: "/requests/quick-attendance/options", user });
  assert.equal(options.status, 200);
  const saved = await call(quickInput({ quantity: "1.1", source: AttendanceDoseSource.MANUAL }), { user });
  assert.equal(saved.status, 200);
  assert.equal(clinicalVisits[0].professionalName, STAFF.name);
  assert.equal(clinicalVisits[0].medications[0].dose, "1.1 mL");
  assert.equal(Object.hasOwn(clinicalVisits[0], "professionalRegistry"), false);
});

test("quick attendance confirms an optional chip without adding a procedure to the request", async (t) => {
  const later = { date: LATER_DATE, slotTime: "09:00", occurrenceKey: "later" };
  const first = { date: FUTURE_DATE, slotTime: "08:00", occurrenceKey: "first" };
  const anotherType = { id: "vaccine", name: "Vacinação", active: true };
  const requestTypes = [REQUEST_TYPES[0], anotherType];
  const existing = quickRequest({ request_type: "Castração, Vacinação", animals: [{ id: ANIMAL_ID, name: "Bidu", requestTypeIds: ["castration", "vaccine"], procedures: [
    { requestTypeId: "castration", status: ProcedureStatus.SCHEDULED, schedule: first },
    { requestTypeId: "vaccine", status: ProcedureStatus.SCHEDULED, schedule: later },
  ] }] });
  existing.workflow_data[RECEPTION_WORKFLOW_KEY].pop();
  const { call, row, clinicalVisits, chips } = await fixture(t, existing, { quick: true, collisionChip: "COLLISION", requestTypes });
  const perform = (patch = {}) => ({ action: ProcedureAction.QUICK_ATTENDANCE, data: { visits: [{ animalIndex: 0, slotKey: receptionSlotKey(first),
    weight: "8.5", requestTypeIds: ["castration"], microchip: "NEW123", medications: [], ...patch }] } });

  assert.equal((await call(perform({ requestTypeIds: ["vaccine"] }))).status, 409);
  assert.equal((await call(perform({ microchip: "123" }))).status, 400);
  assert.equal((await call(perform({ microchip: "COLLISION" }))).status, 409);
  assert.equal(clinicalVisits.length, 0);
  assert.equal(chips.size, 0);
  assert.deepEqual(row().animals, existing.animals);

  assert.equal((await call(perform())).status, 200);
  const [animal] = resolveRequestProcedures(row(), requestTypes);
  assert.deepEqual(animal.requestTypeIds, ["castration", "vaccine"]);
  assert.equal(row().request_type, "Castração, Vacinação");
  assert.equal(row().status, RequestStatus.SCHEDULED);
  assert.equal(row().schedule_date, LATER_DATE);
  assert.equal(chips.get(ANIMAL_ID), "NEW123");
  assert.equal(row().animal_microchip, "NEW123");
  assert.equal(animal.confirmedMicrochip, "NEW123");
  assert.deepEqual(clinicalVisits[0].requestTypeIds, ["castration"]);
  assert.equal(animal.procedures[1].status, ProcedureStatus.SCHEDULED);
  assert.equal(animal.procedures.length, 2);
  assert.ok(row().history.some(({ title }) => title === "Microchip conferido"));
  assert.equal((await call({ ...perform(), expectedUpdatedAt: existing.updated_at })).status, 409);
  assert.equal(clinicalVisits.length, 1);
});

test("quick attendance registers procedures added during the visit without changing what was requested", async (t) => {
  const requestTypes = [...REQUEST_TYPES, { id: "vaccine", name: "Vacinação", active: true, documents: [] }];
  const existing = quickRequest();
  const { call, row, clinicalVisits, chips } = await fixture(t, existing, { quick: true, requestTypes });
  const perform = (requestTypeIds, microchip = "") => ({ action: ProcedureAction.QUICK_ATTENDANCE, data: { visits: [
    { animalIndex: 0, slotKey: QUICK_SLOT, weight: "8.5", requestTypeIds, microchip, medications: [] }] } });
  const performed = () => resolveRequestProcedures(row(), requestTypes)[0].procedures
    .map(({ requestTypeId, status, supplemental }) => [requestTypeId, status, Boolean(supplemental)]);

  assert.equal((await call(perform(["castration", "unknown"]))).status, 409);
  assert.equal((await call(perform(["castration", "microchip"]))).status, 400);
  assert.equal(clinicalVisits.length, 0);
  assert.deepEqual(row().animals, existing.animals);

  assert.equal((await call(perform(["vaccine"]))).status, 200);
  assert.deepEqual(performed(), [["castration", ProcedureStatus.SCHEDULED, false], ["vaccine", ProcedureStatus.DONE, true]]);
  assert.equal(row().status, RequestStatus.SCHEDULED);
  assert.ok(row().history.some(({ title, notes }) => title === "Procedimento complementar realizado" && notes === "Bidu · Vacinação"));
  assert.equal((await call(perform(["castration", "vaccine"]))).status, 409);

  assert.equal((await call(perform(["castration", "microchip"], "NEW123"))).status, 200);
  assert.deepEqual(performed(), [["castration", ProcedureStatus.DONE, false], ["vaccine", ProcedureStatus.DONE, true],
    ["microchip", ProcedureStatus.DONE, true]]);
  assert.deepEqual(resolveRequestProcedures(row(), requestTypes)[0].requestTypeIds, ["castration"]);
  assert.equal(row().request_type, existing.request_type);
  assert.equal(row().status, RequestStatus.COMPLETED);
  assert.equal(chips.get(ANIMAL_ID), "NEW123");
  assert.deepEqual(clinicalVisits.map(({ requestTypeIds }) => requestTypeIds), [["vaccine"], ["castration", "microchip"]]);
});

test("staff can confirm a declared chip and leave the scheduled procedure pending", async (t) => {
  const existing = quickRequest({ animals: [{ id: ANIMAL_ID, name: "Bidu", declaredMicrochip: "DECLARED123", requestTypeIds: ["castration"] }] });
  const receptionist = { ...STAFF, id: TUTOR.id, role: "analista" };
  const { call, row, chips, clinicalVisits } = await fixture(t, existing, { quick: true, groups: [{ user: receptionist,
    group: { id: "reception", allowedMenuItems: [WorkspaceMenu.REQUESTS], [WORKSPACE_ACTION_FIELD]: [WorkspaceAction.MANAGE_REQUESTS] } }] });
  const action = { action: ProcedureAction.CONFIRM_MICROCHIP, data: { animalIndex: 0 } };
  assert.equal((await call(action, { user: TUTOR })).status, 403);
  assert.equal((await call(action, { user: receptionist })).status, 403);
  assert.equal((await call(action)).status, 200);
  assert.equal(row().animals[0].confirmedMicrochip, "DECLARED123");
  assert.equal(row().animal_microchip, "DECLARED123");
  assert.equal(row().history.at(-1).title, "Microchip conferido");
  assert.equal(chips.get(ANIMAL_ID), "DECLARED123");
  assert.equal(clinicalVisits.length, 0);
  assert.equal(row().status, RequestStatus.SCHEDULED);
  const historyLength = row().history.length;
  assert.equal((await call(action)).status, 200);
  assert.equal(row().history.length, historyLength);
});

test("a failed clinical write rolls back the procedure and the visit", async (t) => {
  const existing = quickRequest({ animals: [{ id: ANIMAL_ID, name: "Bidu", species: "Canino", sex: "Macho", requestTypeIds: ["castration", "microchip"] }] });
  const { call, row, clinicalVisits } = await fixture(t, existing, { quick: true, failClinicalVisit: true });
  assert.equal((await call(quickInput())).status, 500);
  assert.equal(row().status, "AGENDADA");
  assert.deepEqual(row().animals, existing.animals);
  assert.equal(clinicalVisits.length, 0);
});

test("quick attendance keeps the other procedure scheduled after a partial success", async (t) => {
  const existing = quickRequest({ animals: [{ id: ANIMAL_ID, name: "Bidu", species: "Canino", sex: "Macho", requestTypeIds: ["castration", "microchip"] }] });
  const { call, row, clinicalVisits } = await fixture(t, existing, { quick: true });
  assert.equal((await call(quickInput())).status, 200);
  assert.equal(row().status, "AGENDADA");
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.DONE, ProcedureStatus.SCHEDULED]]);
  assert.equal(clinicalVisits.length, 1);
});

test("a request is read as the procedures of its animals, with its own status and agenda; requests that are not procedures have none", () => {
  const scheduled = resolveRequestProcedures(twoAnimalRequest({ status: "AGENDADA" }), REQUEST_TYPES);
  assert.deepEqual(scheduled.map((animal) => animal.procedures.map((item) => [item.name, item.status, item.schedule.date])),
    [[["Castração", "AGENDADO", FUTURE_DATE], ["Microchipagem", "AGENDADO", FUTURE_DATE]], [["Castração", "AGENDADO", FUTURE_DATE], ["Microchipagem", "AGENDADO", FUTURE_DATE]]]);
  const noShow = resolveRequestProcedures(twoAnimalRequest({ status: "CANCELADA", workflow_data: { cancelReason: NO_SHOW_CANCEL_REASON } }), REQUEST_TYPES);
  assert.equal(noShow[0].procedures[0].status, ProcedureStatus.NO_SHOW);
  const single = resolveRequestProcedures({ status: "NOVA", request_type: "Castração", animals: [{ name: "Rex" }], workflow_data: { requestTypeId: "castration" } }, REQUEST_TYPES);
  assert.deepEqual(single[0].procedures.map(({ requestTypeId }) => requestTypeId), ["castration"]);
  const ambiguous = resolveRequestProcedures({ status: "NOVA", request_type: "Castracao", animals: [{ name: "Rex" }] },
    [...REQUEST_TYPES, { id: "other-castration", name: "Castração" }]);
  assert.deepEqual(ambiguous[0].procedures, []);
  assert.deepEqual(resolveRequestProcedures({ request_type: "Castração", animals: [] }, REQUEST_TYPES), []);
  assert.deepEqual(resolveRequestProcedures({ request_type: "ANIMAL_OBITO", animals: [{ name: "Rex" }] })[0].procedures, []);
});

test("the request status follows its procedures", () => {
  const animals = (...statuses) => [{ procedures: statuses.map((status) => ({ status })) }];
  assert.equal(deriveRequestStatus(animals("AGUARDANDO", "AGENDADO")).status, "AGENDADA");
  assert.equal(deriveRequestStatus(animals("AGUARDANDO", "REALIZADO")).status, "NOVA");
  assert.equal(deriveRequestStatus(animals("REALIZADO", "NAO_COMPARECEU")).status, "REALIZADA");
  assert.deepEqual(deriveRequestStatus(animals("NAO_COMPARECEU", "NAO_COMPARECEU")), { status: "CANCELADA", cancelReason: NO_SHOW_CANCEL_REASON });
  assert.deepEqual(deriveRequestStatus(animals("NAO_COMPARECEU", "INDEFERIDO")), { status: "CANCELADA", cancelReason: CLOSED_WITHOUT_ATTENDANCE });
  assert.equal(deriveRequestStatus([{ procedures: [] }]), null);
});

test("stored open procedures hold one place per animal at each date and time", () => {
  const schedule = (date, slotTime = "08:00") => ({ date, occurrenceKey: `day:${DAY_ID}`, slotTime });
  const request = { animals: [
    { procedures: [{ status: "AGENDADO", schedule: schedule(FUTURE_DATE) }, { status: "AGUARDANDO", schedule: schedule(FUTURE_DATE) }] },
    { procedures: [{ status: "AGENDADO", schedule: schedule(LATER_DATE) }, { status: "NAO_COMPARECEU", schedule: schedule(FUTURE_DATE) }] },
    { procedures: [{ status: "INDEFERIDO", schedule: schedule(FUTURE_DATE) }, { status: "REALIZADO", schedule: schedule(FUTURE_DATE) }] },
  ] };
  assert.deepEqual(requestScheduleBookings(request).map(({ date, count }) => [date, count]), [[FUTURE_DATE, 1], [LATER_DATE, 1]]);
  const days = buildScheduleOccurrences([{ id: DAY_ID, date: FUTURE_DATE, active: true, slots: [{ time: "08:00", vacancies: 3 }] }], [], "2000-01-01", "2200-01-01");
  assert.deepEqual(allocateScheduleAvailability(days, [request]).map((day) => day.remaining), [2]);
  assert.deepEqual(allocateScheduleAvailability(days, [twoAnimalRequest()]).map((day) => day.remaining), [1]);
  assert.deepEqual(allocateScheduleAvailability(days, [twoAnimalRequest({ status: "REALIZADA" })]).map((day) => day.remaining), [1]);
});

test("the nearest open procedure supplies the date, location, and time even while a later procedure is confirmed", () => {
  const procedure = (status, date, slotTime, locationName) => ({ status, schedule: { date, slotTime, locationName } });
  const animals = [{ procedures: [
    procedure(ProcedureStatus.DONE, FUTURE_DATE, "07:00", "Realizado"),
    procedure(ProcedureStatus.SCHEDULED, LATER_DATE, "08:00", "Dia seguinte"),
    procedure(ProcedureStatus.SCHEDULED, FUTURE_DATE, "10:00", "Confirmado"),
    procedure(ProcedureStatus.WAITING, FUTURE_DATE, "09:00", "Aguardando"),
  ] }];
  const state = deriveProcedureRequestState(twoAnimalRequest(), animals);
  assert.equal(state.status, "AGENDADA");
  assert.equal(state.schedule_date, FUTURE_DATE);
  assert.equal(state.schedule_location_name, "Aguardando");
  assert.equal(state.workflow.scheduleSlotTime, "09:00");
  assert.equal(bookingChanged({ animals, schedule_date: FUTURE_DATE }, {
    animals: [{ procedures: animals[0].procedures.slice(0, -1) }], schedule_date: FUTURE_DATE,
  }), true);
});

const target = (animalIndex, requestTypeId) => ({ animalIndex, requestTypeId });
const atLater = { date: LATER_DATE, occurrenceKey: "day:88888888-8888-4888-8888-888888888888", time: "09:00" };
const confirm = { action: ProcedureAction.CONFIRM_SCHEDULE };
const reschedule = { action: ProcedureAction.RESCHEDULE, data: { schedule: atLater, reason: "Pedido do tutor" } };
const patch = { method: "PATCH", path: `/requests/${REQUEST_ID}` };
const close = { action: ProcedureAction.CLOSE };

test("an internal request confirms without document review and records results and closure independently", async (t) => {
  const existing = twoAnimalRequest();
  existing.animals[0].id = ANIMAL_ID;
  existing.animals[1].id = SECOND_ANIMAL_ID;
  const { call, row } = await fixture(t, existing, { vacancies: 2, requiredDocument: true });
  assert.equal((await call(confirm)).status, 200);
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.SCHEDULED, ProcedureStatus.SCHEDULED], [ProcedureStatus.SCHEDULED, ProcedureStatus.SCHEDULED]]);
  assert.deepEqual(requestScheduleBookings(row()), [{ date: FUTURE_DATE, occurrenceKey: `day:${DAY_ID}`, slotTime: "08:00", count: 2, exactSlot: true }]);
  assert.equal((await call(confirm)).status, 409);
  assert.equal(row().history.filter(({ title }) => title === "Agendamento confirmado").length, 1);
  weighVisits(row());
  const outcomes = await call({ action: ProcedureAction.SAVE, data: {
    results: [target(0, "castration"), target(0, "microchip"), target(1, "castration"), target(1, "microchip")],
    health: [{ animalIndex: 0, microchip: "abc1234", doencas: "Displasia" }, { animalIndex: 1, microchip: "xyz7890" }],
  } });
  assert.equal(outcomes.status, 200);
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.DONE, ProcedureStatus.DONE], [ProcedureStatus.DONE, ProcedureStatus.DONE]]);
  assert.equal(row().animals[0].confirmedMicrochip, "ABC1234");
  assert.equal(row().animals[1].confirmedMicrochip, "XYZ7890");
  assert.equal(row().status, "AGENDADA");
  assert.deepEqual(requestScheduleBookings(row()), []);
  assert.equal((await call(close)).status, 200);
  assert.equal(row().status, "REALIZADA");
  assert.equal(row().history.at(-1).title, "Conclusão positiva");
  assert.equal(row().history.at(-1).previousStatus, "AGENDADA");
  assert.equal((await call(close)).status, 409);
});

test("finishing can save the marked procedures in the same operation", async (t) => {
  const existing = weighVisits(twoAnimalRequest({ status: "AGENDADA", animals: [{ id: ANIMAL_ID, name: "Bidu", requestTypeIds: ["castration"] }] }));
  const { call, row } = await fixture(t, existing);
  assert.equal((await call(close)).status, 409);
  assert.equal((await call({ ...close, data: { results: [target(0, "castration")] } })).status, 200);
  assert.equal(row().status, "REALIZADA");
  assert.equal(row().history.at(-1).title, "Conclusão positiva");
  assert.equal(row().history.at(-1).event, RequestHistoryEvent.ATTENDANCE_CLOSED);
});

test("a scheduled legacy request with an identifiable procedure can record its result and close", async (t) => {
  const existing = weighVisits(twoAnimalRequest({ status: RequestStatus.SCHEDULED, request_type: "Castracao", animals: [{ id: ANIMAL_ID, name: "Bidu" }] }));
  const { call, row } = await fixture(t, existing);
  assert.equal((await call({ ...close, data: { results: [target(0, "castration")] } })).status, 200);
  assert.equal(row().status, RequestStatus.COMPLETED);
  assert.equal(row().animals[0].procedures[0].status, ProcedureStatus.DONE);
});

test("absence and removal conserve the booking until the animal has no open procedure", async (t) => {
  const { call, row } = await fixture(t, twoAnimalRequest({ status: "AGENDADA", animals: [{ name: "Bidu", requestTypeIds: ["castration", "microchip"] }] }));
  const absence = { action: ProcedureAction.NO_SHOW, data: { results: [target(0, "castration")] } };
  assert.equal((await call(absence)).status, 200);
  assert.equal(requestScheduleBookings(row())[0].count, 1);
  assert.equal((await call(absence)).status, 409);
  const remove = { action: ProcedureAction.REMOVE, data: { target: target(0, "microchip"), reason: "Tutor solicitou a retirada" } };
  assert.equal((await call({ ...remove, data: { ...remove.data, reason: "" } })).status, 400);
  assert.equal((await call(remove)).status, 200);
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.NO_SHOW, ProcedureStatus.REMOVED]]);
  assert.match(row().history.at(-1).notes, /Tutor solicitou a retirada/);
  assert.deepEqual(requestScheduleBookings(row()), []);
  assert.equal((await call(close)).status, 200);
  assert.equal(row().status, "CANCELADA");
  assert.equal(row().workflow_data.cancelReason, CLOSED_WITHOUT_ATTENDANCE);
  assert.equal(row().history.at(-1).title, CLOSED_WITHOUT_ATTENDANCE);
});

test("an invalid batch and a stale screen leave the saved operation intact", async (t) => {
  const existing = twoAnimalRequest({ updated_at: "2026-11-01T00:00:00.000Z" });
  existing.animals[0].id = ANIMAL_ID;
  existing.animals[1].id = SECOND_ANIMAL_ID;
  const { call, row } = await fixture(t, existing);
  const originalVersion = row().updated_at;
  assert.equal((await call(confirm)).status, 200);
  weighVisits(row());
  const saved = structuredClone(row());
  const batch = { action: ProcedureAction.SAVE, data: {
    results: [target(0, "castration"), target(1, "microchip")],
    health: [{ animalIndex: 0, doencas: "Displasia" }],
  } };
  assert.equal((await call(batch)).status, 400, "microchip is required for a completed microchip procedure");
  assert.deepEqual(row(), saved);
  assert.equal((await call({ ...batch, expectedUpdatedAt: originalVersion })).status, 409);
  assert.deepEqual(row(), saved);
  assert.equal((await call({ ...batch, data: { results: [target(0, "unknown")] } })).status, 404);
});

test("an internal group reschedule moves every open procedure without document review and retains the original date", async (t) => {
  const existing = twoAnimalRequest({ status: "AGENDADA" });
  existing.animals[0].id = ANIMAL_ID;
  existing.animals[1].id = SECOND_ANIMAL_ID;
  const { call, row } = await fixture(t, weighVisits(existing), { vacancies: 2, requiredDocument: true });
  assert.equal((await call(reschedule)).status, 200);
  assert.deepEqual(row().animals.flatMap((animal) => animal.procedures.map((item) => item.schedule.date)), Array(4).fill(LATER_DATE));
  assert.deepEqual(row().workflow_data.procedureScheduleDates, [LATER_DATE]);
  assert.equal(row().workflow_data.requestedSchedule.date, FUTURE_DATE);
  assert.equal(row().workflow_data[RECEPTION_WORKFLOW_KEY], undefined);
  assert.equal(requestScheduleBookings(row())[0].count, 2);
  assert.match(row().history.at(-1).notes, /Pedido do tutor/);
  assert.equal((await call(reschedule)).status, 409);
});

test("confirmation rejects a new selection and a valid pending reservation cannot be rescheduled", async (t) => {
  const existing = twoAnimalRequest();
  const { call, row } = await fixture(t, existing);
  assert.equal((await call({ ...confirm, data: { schedule: atLater } })).status, 400);
  const blocked = await call(reschedule);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.code, ProcedureActionErrorCode.RESERVATION_AVAILABLE);
  assert.deepEqual(row(), existing);
});

test("an expired pending reservation is replaced without confirming, then confirmation uses the replacement", async (t) => {
  const expiredDate = "01/01/2000";
  const { call, row } = await fixture(t, twoAnimalRequest({ schedule_date: expiredDate }), { vacancies: 2 });
  const unavailable = await call(confirm);
  assert.equal(unavailable.status, 409);
  assert.equal(unavailable.body.code, ProcedureActionErrorCode.RESERVATION_UNAVAILABLE);
  assert.equal((await call(reschedule)).status, 200);
  assert.equal(row().status, "NOVA");
  assert.deepEqual(statusesOf(row()).flat(), Array(4).fill(ProcedureStatus.WAITING));
  assert.equal(row().workflow_data.requestedSchedule.date, expiredDate);
  assert.match(row().history.at(-1).notes, /Aguardando confirmação/);
  assert.deepEqual(requestScheduleBookings(row()), [{ date: LATER_DATE, occurrenceKey: atLater.occurrenceKey, slotTime: "09:00", count: 2, exactSlot: true }]);
  assert.equal((await call(confirm)).status, 200);
  assert.equal(row().schedule_date, LATER_DATE);
  assert.equal(row().workflow_data.requestedSchedule.date, expiredDate);
  assert.deepEqual(row().history.map(({ title }) => title), ["Solicitação reagendada", "Agendamento confirmado"]);
});

test("a removed slot allows recovery and a full destination preserves the entire pending reservation", async (t) => {
  const existing = twoAnimalRequest();
  const { call, row, scheduleDays } = await fixture(t, existing, { vacancies: 2 });
  scheduleDays[0].slots[0].time = "07:00";
  scheduleDays[1].slots[0].vacancies = 1;
  const unavailable = await call(confirm);
  assert.equal(unavailable.status, 409);
  assert.equal(unavailable.body.code, ProcedureActionErrorCode.RESERVATION_UNAVAILABLE);
  assert.equal((await call(reschedule)).status, 409);
  assert.deepEqual(row(), existing);
  scheduleDays[1].slots[0].vacancies = 2;
  assert.equal((await call(reschedule)).status, 200);
  assert.equal(row().status, "NOVA");
  assert.equal(row().schedule_date, LATER_DATE);
});

test("a legacy pending reservation with no identifiable slot requires an explicit replacement", async (t) => {
  const existing = twoAnimalRequest({ workflow_data: { scheduleSlotTime: "08:00" } });
  const { call, row } = await fixture(t, existing);
  assert.equal((await call(confirm)).body.code, ProcedureActionErrorCode.RESERVATION_UNAVAILABLE);
  assert.deepEqual(row(), existing);
  assert.equal((await call(reschedule)).status, 200);
  assert.equal(row().status, "NOVA");
  assert.equal(row().schedule_date, LATER_DATE);
});

test("too few places at the new time conserve the entire group appointment", async (t) => {
  const { call, row } = await fixture(t, twoAnimalRequest({ status: "AGENDADA" }), { vacancies: 1 });
  const saved = structuredClone(row());
  assert.equal((await call({ action: ProcedureAction.RESCHEDULE, data: { schedule: atLater } })).status, 409);
  assert.deepEqual(row(), saved);
});

test("document confirmation waits for the new approved version and requires a reason to reject", async (t) => {
  const existing = twoAnimalRequest({ origin: RequestOrigin.PUBLIC, tutor_id: null });
  Object.assign(existing.workflow_data, { assignedSectorId: "clinic", assignedUserId: STAFF.id });
  const { call, row, documentRows } = await fixture(t, existing, { requiredDocument: true });
  const dataUrl = (text) => `data:application/pdf;base64,${Buffer.from(`%PDF-1.4\n${text}\n`).toString("base64")}`;
  row().documents = [createReceivedDocument({ documentId: "identity", fileName: "identidade.pdf", dataUrl: dataUrl("old") },
    canonicalDocumentDefinition({ id: "identity", name: "Documento de identidade", required: true }),
    { requestId: REQUEST_ID, ownerUserId: null, municipalityId: MUNICIPALITY_ID, animalIds: [] })];
  const [{ attachmentId }] = documentRows();
  assert.equal((await call(confirm)).status, 409);
  assert.equal((await call({ status: RequestStatus.SCHEDULED }, patch)).status, 409);
  row().workflow_data.assignedUserId = "";
  const blockedApproval = await call({ documentReviews: [{ attachmentId, decision: "approved" }] }, patch);
  assert.equal(blockedApproval.status, 409);
  assert.match(blockedApproval.body.error, /Atribua um usuário ao processo/);
  assert.equal(documentRows()[0].status, "attached");
  assert.equal((await call({ documentReviews: [{ attachmentId, decision: "rejected" }] }, patch)).status, 400);
  const rejection = await call({ documentReviews: [{ attachmentId, decision: "rejected", note: "  Envie uma foto legível. " }] }, patch);
  assert.equal(rejection.status, 200);
  assert.equal(rejection.body.documentStage, RequestDocumentStage.CORRECTION);
  assert.equal(row().history.at(-1).documentStage, RequestDocumentStage.CORRECTION);
  assert.equal(row().documents[0].review.note, "Envie uma foto legível.");
  row().tutor_id = TUTOR.id;
  assert.equal(documentRows()[0].status, DocumentReviewStatus.REJECTED);
  row().workflow_data.assignedUserId = STAFF.id;
  assert.equal((await call(confirm)).status, 409);
  assert.equal((await call({ documentReviews: [{ attachmentId, decision: "approved" }] }, patch)).status, 409);
  const path = `/requests/${REQUEST_ID}/documents/${attachmentId}/replacement`;
  const upload = { fileName: "nova.pdf", dataUrl: dataUrl("new") };
  const evidence = { attachmentId: "legacy-internal-attachment", documentId: "evidencia-legacy",
    status: DocumentReviewStatus.REJECTED, fileName: "evidencia.pdf", dataUrl: dataUrl("staff evidence") };
  row().documents.push(evidence);
  const rejected = clone(row());
  const evidencePath = `/requests/${REQUEST_ID}/documents/${evidence.attachmentId}/replacement`;
  assert.equal((await call(upload, { user: TUTOR, path: evidencePath })).status, 409);
  for (const user of [{ ...TUTOR, id: STAFF.id }, { ...TUTOR, municipalityId: OTHER_MUNICIPALITY_ID }]) {
    assert.equal((await call(upload, { user, path })).status, 404);
  }
  assert.equal((await call({ ...upload, dataUrl: "invalid" }, { user: TUTOR, path })).status, 400);
  assert.deepEqual(row(), rejected);
  const resubmission = await call(upload, { user: TUTOR, path });
  assert.equal(resubmission.status, 200);
  assert.equal(resubmission.body.documentStage, RequestDocumentStage.PENDING);
  assert.equal(resubmission.body.document.status, DocumentReviewStatus.ATTACHED);
  const fresh = await call(undefined, { ...patch, method: "GET" });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.body.documents[0].attachmentId, resubmission.body.document.attachmentId);
  assert.equal((await call(undefined, { ...patch, method: "GET", user: { ...STAFF, municipalityId: OTHER_MUNICIPALITY_ID } })).status, 404);
  assert.equal(row().history.at(-1).previousReview.note, "Envie uma foto legível.");
  assert.equal((await call(upload, { user: TUTOR, path })).status, 409);
  const [replacement] = documentRows();
  assert.notEqual(replacement.attachmentId, attachmentId);
  const approval = await call({ documentReviews: [{ attachmentId: replacement.attachmentId, decision: "approved" }] }, patch);
  assert.equal(approval.status, 200);
  assert.equal(approval.body.documentStage, RequestDocumentStage.APPROVED);
  assert.equal((await call(confirm)).status, 200);
});

test("a mixed review is atomic and records all decisions in one movement", async (t) => {
  const existing = twoAnimalRequest({ origin: RequestOrigin.PUBLIC, tutor_id: TUTOR.id });
  Object.assign(existing.workflow_data, { assignedSectorId: "clinic", assignedUserId: STAFF.id });
  const { call, row, documentRows } = await fixture(t, existing, { requiredDocument: true });
  const dataUrl = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\npages\n").toString("base64")}`;
  row().documents = ["identity", "address"].map((id) => createReceivedDocument({ fileName: `${id}.pdf`, dataUrl },
    canonicalDocumentDefinition({ id, name: id === "identity" ? "Documento de identidade" : "Comprovante de residência", required: id === "identity" }),
    { requestId: REQUEST_ID, ownerUserId: TUTOR.id, municipalityId: MUNICIPALITY_ID, animalIds: [] }));
  const [identity, address] = documentRows();
  const approval = { attachmentId: address.attachmentId, decision: DocumentReviewStatus.APPROVED };
  const rejection = { attachmentId: identity.attachmentId, decision: DocumentReviewStatus.REJECTED };
  const before = clone(row());
  assert.equal((await call({ documentReviews: [approval, rejection] }, patch)).status, 400);
  assert.deepEqual(row(), before);
  const valid = [approval, { ...rejection, note: "Envie uma imagem legível." }];
  assert.equal((await call({ documentReviews: valid }, patch)).status, 200);
  assert.deepEqual(documentRows().map(({ status }) => status), [DocumentReviewStatus.REJECTED, DocumentReviewStatus.APPROVED]);
  assert.equal(row().history.length, 1);
  assert.match(row().history[0].notes, /Indeferido[\s\S]+Deferido/);
  assert.equal((await call({ documentReviews: valid }, patch)).status, 409);
  assert.equal(row().history.length, 1);
});

test("a whole request rejection closes its protocol and releases its booking", async (t) => {
  const { call, row } = await fixture(t, twoAnimalRequest());
  assert.equal(requestScheduleBookings(row()).length, 1);
  const decision = await call({ status: RequestStatus.REJECTED, rejectionReason: "Fora da área de atendimento" }, patch);
  assert.equal(decision.status, 200);
  assert.equal(row().status, RequestStatus.REJECTED);
  assert.equal(row().history.at(-1).previousStatus, RequestStatus.NEW);
  assert.deepEqual(requestScheduleBookings(row()), []);
  assert.equal((await call(confirm)).status, 409);
  assert.equal((await call({ status: RequestStatus.NEW }, patch)).status, 409);
});

test("a removed procedure no longer imposes its document requirements on the schedule", async (t) => {
  const existing = twoAnimalRequest({ origin: RequestOrigin.PUBLIC, animals: [{ name: "Bidu", requestTypeIds: ["castration", "microchip"] }] });
  Object.assign(existing.workflow_data, { assignedSectorId: "clinic", assignedUserId: STAFF.id });
  const { call, row } = await fixture(t, existing, { requiredDocument: true, requiredDocumentFor: "castration" });
  assert.equal((await call(confirm)).status, 409);
  assert.equal((await call({ action: ProcedureAction.REMOVE, data: { target: target(0, "castration"), reason: "Tutor solicitou a retirada" } })).status, 200);
  assert.equal((await call(confirm)).status, 200);
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.REMOVED, ProcedureStatus.SCHEDULED]]);
});

test("a public request in a sector queue needs a named responsible person to confirm", async (t) => {
  const existing = twoAnimalRequest({ origin: "PUBLICA" });
  existing.workflow_data.assignedSectorId = "clinic";
  const { call } = await fixture(t, existing);
  assert.equal((await call(confirm)).status, 409);
  assert.equal((await call({ action: ProcedureAction.SAVE, data: { health: [{ animalIndex: 0, alergias: "Penicilina" }] } })).status, 200);
});

test("actions are restricted to staff of the municipality and supported operations", async (t) => {
  const { call, row } = await fixture(t, twoAnimalRequest());
  assert.equal((await call(confirm, { user: { ...STAFF, id: "55555555-5555-4555-8555-555555555555", municipalityId: OTHER_MUNICIPALITY_ID } })).status, 404);
  assert.equal((await call(confirm, { user: { id: "66666666-6666-4666-8666-666666666666", role: "tutor", municipalityId: MUNICIPALITY_ID } })).status, 403);
  for (const action of ["delete", "reject", "cancel_schedule"]) assert.equal((await call({ ...confirm, action })).status, 400);
  assert.equal(row().status, "NOVA");
});

test("generic updates preserve saved clinical data and the original requested slot", async (t) => {
  const { call, row } = await fixture(t, twoAnimalRequest());
  assert.equal((await call({ action: ProcedureAction.SAVE, data: { health: [{ animalIndex: 0, alergias: "Penicilina" }] } })).status, 200);
  const forged = row().animals.map((animal) => ({ ...animal, prescriptions: [{ text: "Forjada" }],
    procedures: animal.procedures.map((item) => ({ ...item, status: "REALIZADO" })) }));
  assert.equal((await call({ animals: forged, workflow_data: { requestedSchedule: atLater } }, patch)).status, 200);
  assert.deepEqual(statusesOf(row()), [[ProcedureStatus.WAITING, ProcedureStatus.WAITING], [ProcedureStatus.WAITING, ProcedureStatus.WAITING]]);
  assert.equal(row().workflow_data.requestedSchedule.date, FUTURE_DATE);
  assert.equal(row().animals[0].prescriptions, undefined);
  assert.equal((await call({ status: "CANCELADA" }, patch)).status, 409);
  for (const update of [{ scheduleLocationName: "Outro local" }, { workflow_data: { procedureScheduleDates: [LATER_DATE] } },
    { animals: [...row().animals].reverse() }, { animals: row().animals.map((animal) => ({ ...animal, requestTypeIds: ["microchip"] })) }]) {
    assert.equal((await call(update, patch)).status, 409);
  }
});

test("a procedure action keeps the contact CPF private", async (t) => {
  const request = twoAnimalRequest();
  request.workflow_data[REQUEST_CONTACT_CPF_KEY] = "52998224725";
  const { call, row } = await fixture(t, request);
  const response = await call({ action: ProcedureAction.SAVE, data: { health: [{ animalIndex: 0, alergias: "Penicilina" }] } });
  assert.equal(response.status, 200);
  assert.equal(Object.hasOwn(response.body.workflow_data, REQUEST_CONTACT_CPF_KEY), false);
  assert.equal(row().workflow_data[REQUEST_CONTACT_CPF_KEY], request.workflow_data[REQUEST_CONTACT_CPF_KEY]);
});

test("a process without a municipality requires a municipal link before a global procedure action", async (t) => {
  const { call } = await fixture(t, twoAnimalRequest({ municipality_id: null }));
  const user = { ...STAFF, role: "master" };
  assert.equal((await call(confirm, { user })).status, 400);
  assert.equal((await call({ ...confirm, municipalityId: MUNICIPALITY_ID }, { user })).status, 404);
});

test("unified recipes support general prescriptions, archive revisions and block repeated issuance", async (t) => {
  const { call, row } = await fixture(t, twoAnimalRequest({ status: "AGENDADA" }));
  const draft = { animalIndex: 1, requestTypeId: "", text: "Repouso conforme orientação.",
    professionalName: "Outro profissional", professionalRegistry: "CRMV 5678" };
  const save = (values) => call({ action: ProcedureAction.PRESCRIPTION, data: { prescriptions: [values] } });
  const issued = await save(draft);
  assert.equal(issued.status, 200);
  assert.equal(issued.body.animals[1].prescriptions[0].number, `000001/${documentNumberYear()}`);
  assert.equal(issued.body.animals[1].prescriptions[0].requestTypeId, "");
  assert.equal(issued.body.animals[1].prescriptions[0].professionalName, STAFF.name);
  assert.equal(issued.body.animals[1].prescriptions[0].professionalRegistry, STAFF.professionalRegistry);
  assert.equal((await save(draft)).status, 409);
  assert.equal((await save({ ...draft, text: "Revisão do repouso", requestTypeId: "castration" })).status, 200);
  assert.deepEqual(row().animals[1].prescriptions.map(({ number, archived, requestTypeId }) => [number, Boolean(archived), requestTypeId]), [
    [`000001/${documentNumberYear()}`, true, ""], [`000002/${documentNumberYear()}`, false, "castration"],
  ]);
  assert.equal((await save({ animalIndex: 1, text: "" })).status, 200);
  assert.equal(row().animals[1].prescriptions.every(({ archived }) => archived), true);
});

test("prescriptions use the issuing account and can omit the professional registry", async (t) => {
  const { call } = await fixture(t, twoAnimalRequest({ status: "AGENDADA" }));
  const input = { action: ProcedureAction.PRESCRIPTION, data: { prescriptions: [{
    animalIndex: 0, text: "Orientações registradas.", professionalRegistry: "CRMV NÃO VERIFICADO",
  }] } };
  assert.equal((await call(input, { user: { ...TUTOR, professionalRegistry: STAFF.professionalRegistry } })).status, 403);
  assert.equal((await call(input, { user: { ...STAFF, municipalityId: OTHER_MUNICIPALITY_ID } })).status, 404);

  const issued = await call(input, { user: { ...STAFF, professionalRegistry: "" } });
  assert.equal(issued.status, 200);
  const [prescription] = issued.body.animals[0].prescriptions;
  assert.equal(prescription.professionalName, STAFF.name);
  assert.equal(prescription.issuedBy, STAFF.id);
  assert.equal(Object.hasOwn(prescription, "professionalRegistry"), false);
});
