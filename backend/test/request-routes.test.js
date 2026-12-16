import test from "node:test";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import express from "express";
import requestsRouter from "../src/routes/requests.js";
import { pool } from "../src/db/index.js";
import { DocumentSequence, documentNumberYear } from "../../shared/document-number-contract.js";
import { DocumentReviewStatus, RequestDocumentStage } from "../../shared/document-reuse-contract.js";
import { NotificationEvent } from "../../shared/notification-contract.js";
import { LEGACY_REJECTION_CANCEL_REASON, REQUEST_CONTACT_CPF_KEY, RequestOrigin, RequestStatus, RequestTag } from "../../shared/request-contract.js";
import { ProcedureAction } from "../../shared/request-procedure-contract.js";
import { RequestHistoryEvent } from "../../shared/request-history-contract.js";
import { RECEPTION_WORKFLOW_KEY } from "../../shared/request-reception-contract.js";
import { WorkspaceMenu } from "../../shared/config-permission-contract.js";
import { AnimalTutorship } from "../../shared/request-tutorship-contract.js";
import { EMAIL_ACTIVE_USES_CONFIG_KEY } from "../../shared/email-contract.js";
import { StaffNotificationType } from "../../shared/staff-notifications-contract.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { assertInsertShape } from "./fixtures/insert-shape.js";
import { isPermissionRead } from "./fixtures/permission-groups.js";
import { replaceServerCredentials } from "./fixtures/server-credentials.js";

const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY_ID = "22222222-2222-4222-8222-222222222222";
const REQUEST_ID = "33333333-3333-4333-8333-333333333333";
const SCHEDULE_DAY_ID = "77777777-7777-4777-8777-777777777777";
const ADMIN = { id: "44444444-4444-4444-8444-444444444444", role: "admin_municipal", municipalityId: MUNICIPALITY_ID };
const SECRET = "request-route-tests-only";
const VALID_CPF = "52998224725";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=";
const FUTURE_DATE = `01/01/${new Date().getFullYear() + 1}`;
const clientFetch = globalThis.fetch;
const clone = (value) => structuredClone(value);

function procedureBody(overrides = {}) {
  return {
    municipalityId: MUNICIPALITY_ID, type: "Castração", declarationAccepted: true,
    // The agenda is a fixed step: a public procedure always comes with the date it chose.
    preferredSchedule: FUTURE_DATE,
    animals: [{ species: "Cão", sex: "Macho", size: "Pequeno", breedType: "Indefinida", neighborhood: "Centro", requestTypeIds: ["castration"] }],
    workflow_data: { tutorship: AnimalTutorship.WITHOUT_TUTOR, followUp: { enabled: false } }, ...overrides,
  };
}

async function fixture(t, { existing, failHistory = false, failChannelLookup = false, failRequestInsert = false,
  failStaffNotification = false, requiredDocument = false, registeredNotice = false, staffAccounts = [], teamUsers = [], teamSectors = [],
  permissionGroups = [], clinicalWeights = [] } = {}) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET, fetch: globalThis.fetch };
  const restoreCredentials = replaceServerCredentials();
  process.env.JWT_SECRET = SECRET;
  const stats = { calls: [], channelReads: 0, historyAppends: 0, transports: 0, staffNotifications: [], counters: [] };
  const sessionUsers = new Map();
  let requestRow = existing ? clone(existing) : null;
  const configuration = new Map([
    ["castragestao:request-types", [{ id: "castration", name: "Castração", active: true, documents: requiredDocument ? [{ id: "identity", name: "Documento de identidade", required: true, active: true }] : [] },
      { id: "microchip", name: "Microchipagem", active: true, documents: [] },
      { id: "vaccine", name: "Vacinação antirrábica", active: true, documents: [] }]],
    ["castragestao:document-types", requiredDocument ? [{ id: "identity", name: "Documento de identidade", required: true, active: true }] : []],
    // The municipality turned the confirmation e-mail on, but the platform has no account yet: a confirmed notice is reported
    // as not configured, which leaves a result and a history entry without any transport.
    [EMAIL_ACTIVE_USES_CONFIG_KEY, { active: { [NotificationEvent.SCHEDULE_CONFIRMED]: true, ...(registeredNotice ? { [NotificationEvent.REQUEST_REGISTERED]: true } : {}) } }],
    ["whatsapp", { active: false }],
    ["castragestao:teams", { users: teamUsers, sectors: teamSectors }],
    ["permission_groups", permissionGroups],
  ]);
  const lockTails = new Map();
  function acquireLock(key = "request-row") {
    let unlock;
    const held = new Promise((resolve) => { unlock = resolve; });
    const previousLock = lockTails.get(key) || Promise.resolve();
    lockTails.set(key, previousLock.then(() => held));
    return previousLock.then(() => unlock);
  }
  function connection(source) {
    const unlocks = [];
    const heldKeys = new Set();
    const pendingStaffNotifications = [];
    return {
      async query(sql, values = []) {
        const session = resolveTestSession(sql, values, sessionUsers);
        if (session) return session;
        if (sql.startsWith("SELECT id, name, slug FROM municipalities")) return { rows: [MUNICIPALITY_ID, OTHER_MUNICIPALITY_ID].includes(values[0]) ? [{ id: values[0] }] : [] };
        stats.calls.push({ sql, values, source });
        if (sql === "BEGIN") return { rows: [] };
        if (sql === "COMMIT" || sql === "ROLLBACK") {
          if (sql === "COMMIT") stats.staffNotifications.push(...pendingStaffNotifications);
          pendingStaffNotifications.length = 0;
          unlocks.reverse().forEach((unlock) => unlock()); unlocks.length = 0; heldKeys.clear();
          return { rows: [] };
        }
        if (sql.includes("INSERT INTO staff_notifications")) {
          assert.equal(source, "client");
          assert.equal(values[0], requestRow.municipality_id);
          assert.equal(values[1], requestRow.id);
          if (failStaffNotification) throw new Error("Simulated staff event failure");
          pendingStaffNotifications.push(values);
          return { rows: [] };
        }
        if (sql.includes("FROM users u JOIN municipalities m") && sql.includes("u.id = $2")) {
          return { rows: staffAccounts.filter((user) => user.municipality_id === values[0] && user.id === values[1]) };
        }
        if (sql.includes("INSERT INTO auth_rate_limits")) return { rows: [{ attempts: 1 }] };
        if (sql.includes("DELETE FROM auth_rate_limits")) return { rows: [] };
        if (sql.includes("pg_advisory_xact_lock")) { if (!heldKeys.has(values[0])) { unlocks.push(await acquireLock(values[0])); heldKeys.add(values[0]); } return { rows: [] }; }
        if (sql.startsWith("SELECT p.*, u.name FROM tutor_profiles")) {
          const user = sessionUsers.get(values[0]);
          return { rows: user?.municipality_id === values[1] && user.cpf
            ? [{ user_id: user.id, municipality_id: user.municipality_id, name: "Tutor Atual", cpf: user.cpf,
              email: "tutor@example.test", phone: "48999990000", address: "Rua Atual, 12", neighborhood: "Centro", city: "Cidade", state: "SC", cep: "88800000" }] : [] };
        }
        if (sql.startsWith("SELECT cpf FROM tutor_profiles")) {
          const user = sessionUsers.get(values[0]);
          return { rows: user?.municipality_id === values[1] && user.cpf ? [{ cpf: user.cpf }] : [] };
        }
        if (sql.includes("FROM municipalities m LEFT JOIN config")) {
          return { rows: [...configuration].map(([key, value]) => ({ key, value: clone(value), municipality_id: values[0] })) };
        }
        if (sql.startsWith("SELECT municipality_id, key, value FROM config")) {
          return { rows: values[0].flatMap((municipality_id) => values[1].map((key) => ({ municipality_id, key, value: clone(configuration.get(key)) }))) };
        }
        if (sql.includes("SELECT value FROM config")) {
          // The notification channels read their settings through the pool, after the request was committed.
          if (source === "pool" && !isPermissionRead({ values })) {
            stats.channelReads += 1;
            if (failChannelLookup) throw new Error("Simulated config lookup failure");
          }
          return { rows: [{ value: clone(configuration.get(values[0])) }] };
        }
        if (sql.includes("INSERT INTO animals")) return { rows: [{
          id: crypto.randomUUID(), microchip: null, name: values[0], species: values[1], sex: values[2],
          breed: values[3], color: values[4], birth_date: values[5], metadata: JSON.parse(values[6]), status: "ATIVO",
        }] };
        if (sql.includes("INSERT INTO animal_tutors") || sql.includes("INSERT INTO animal_records")) return { rows: [] };
        if (sql.startsWith("SELECT municipality_id FROM requests")) return { rows: requestRow?.id === values[0] ? [{ municipality_id: requestRow.municipality_id }] : [] };
        if (sql.startsWith("SELECT r.municipality_id, r.created_at")) {
          return { rows: requestRow?.id === values[0] && requestRow.municipality_id === values[1]
            && (!sql.includes("r.tutor_id = $4") || requestRow.tutor_id === values[3]) ? [clone(requestRow)] : [] };
        }
        if (sql.includes("SELECT * FROM schedule_days")) return { rows: [{ id: SCHEDULE_DAY_ID, date: FUTURE_DATE, active: true, slots: [{time:"08:00",vacancies:10}] }] };
        if (sql.includes("SELECT id, status, schedule_date, animals, workflow_data") && sql.includes("FROM requests")) return { rows: requestRow ? [clone(requestRow)] : [] };
        if (sql.includes("INSERT INTO document_counters")) {
          stats.counters.push({ municipalityId: values[0], sequence: values[1] });
          return { rows: [{ seq: stats.counters.length }] };
        }
        if (sql.includes("INSERT INTO requests")) {
          if (failRequestInsert) throw new Error("Simulated request write failure");
          assertInsertShape(sql, values);
          requestRow = {
            id: values[34] || REQUEST_ID, tutor_id: values[0], protocol: values[1],
            tutor_name: values[2], tutor_email: values[3], cpf: values[4], phone: values[5], address: values[6],
            animals: JSON.parse(values[15]), request_type: values[16], municipality_id: values[18],
            schedule_date: values[20], signed_at: values[27], documents: JSON.parse(values[28]), tags: JSON.parse(values[29]),
            workflow_data: JSON.parse(values[30]), origin: values[33], status: "NOVA", history: [],
          };
          return { rows: [clone(requestRow)] };
        }
        if (sql.includes("FROM animal_records visit")) {
          assert.deepEqual(values.slice(0, 2), [[requestRow.id], [requestRow.municipality_id]]);
          return { rows: clinicalWeights };
        }
        if (sql.startsWith("SELECT id, municipality_id, protocol, request_type") && sql.includes("jsonb_array_elements")) {
          assert.match(sql, /item - ARRAY\['dataUrl', 'data_url', 'content'\]/);
          assert.match(sql, /FROM requests WHERE municipality_id = \$1 ORDER BY/);
          if (requestRow?.municipality_id !== values[0]) return { rows: [] };
          const selected = clone(requestRow);
          selected.documents = selected.documents.map(({ dataUrl, data_url, content, ...metadata }) => metadata);
          return { rows: [selected] };
        }
        if (sql.startsWith("SELECT * FROM requests")) {
          if (sql.includes("WHERE tutor_id = $1")) {
            assert.match(sql, /AND municipality_id = \$2/);
            return { rows: requestRow?.tutor_id === values[0] && requestRow?.municipality_id === values[1] ? [clone(requestRow)] : [] };
          }
          if (sql.includes("WHERE municipality_id = $1 ORDER BY")) {
            return { rows: requestRow?.municipality_id === values[0] ? [clone(requestRow)] : [] };
          }
          if (sql.includes("FOR UPDATE")) unlocks.push(await acquireLock());
          const match = requestRow?.id === values[0] && (!sql.includes("municipality_id = $2") || requestRow.municipality_id === values[1])
            && (!sql.includes("tutor_id = $3") || requestRow.tutor_id === values[2]);
          const selected = match ? clone(requestRow) : null;
          await new Promise((resolve) => setImmediate(resolve));
          return { rows: selected ? [selected] : [] };
        }
        if (sql.startsWith("UPDATE requests SET history = COALESCE")) {
          stats.historyAppends += 1;
          if (failHistory) throw new Error("Simulated history failure");
          assert.equal(values[1], requestRow.id);
          assert.equal(values[2], requestRow.municipality_id);
          requestRow.history.push(...JSON.parse(values[0]));
          return { rows: [] };
        }
        if (sql.startsWith("UPDATE requests SET")) {
          const idIndex = Number(sql.match(/WHERE id\s*=\s*\$(\d+)/)[1]) - 1;
          const scope = sql.match(/AND municipality_id\s*=\s*\$(\d+)/);
          assert.equal(values[idIndex], requestRow.id);
          if (scope) assert.equal(values[Number(scope[1]) - 1], requestRow.municipality_id);
          for (const [, key, parameter] of sql.split(/\bWHERE\b/)[0].matchAll(/(\w+)\s*=\s*\$(\d+)/g)) {
            const value = values[Number(parameter) - 1];
            requestRow[key] = ["workflow_data", "documents", "animals", "tags"].includes(key) ? JSON.parse(value) : value;
          }
          const history = sql.match(/history = (?:history|COALESCE\(history, '\[\]'::jsonb\)) \|\| \$(\d+)::jsonb/);
          if (history) requestRow.history.push(...JSON.parse(values[Number(history[1]) - 1]));
          return { rows: [clone(requestRow)] };
        }
        throw new Error(`Unexpected test SQL: ${sql}`);
      },
      release() { assert.equal(unlocks.length, 0, "Transaction lock must be released before returning connection"); },
    };
  }
  pool.query = connection("pool").query;
  pool.connect = async () => connection("client");
  globalThis.fetch = async () => { stats.transports += 1; throw new Error("External transport is forbidden in route tests"); };
  const app = express();
  app.use(express.json());
  app.use("/requests", requestsRouter);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query; pool.connect = previous.connect; globalThis.fetch = previous.fetch;
    restoreCredentials();
    if (previous.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous.secret;
    assert.equal(stats.transports, 0, "No provider network calls are allowed");
  });
  async function request({ method = "POST", body, user, path = "/requests" } = {}) {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${registerTestSession(sessionUsers, user)}` } : {}) }, body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json().catch(() => null), cacheControl: response.headers.get("cache-control") };
  }
  return { request, stats, row: () => requestRow };
}

// The registered notice goes after the answer; a test that expects it waits for it here.
async function until(condition) {
  for (let attempt = 0; attempt < 200 && !condition(); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(condition(), "the background notice did not finish");
}

function pendingRequest(followUp = { enabled: false, email: "", phone: "" }) {
  return { id: REQUEST_ID, municipality_id: MUNICIPALITY_ID, status: "NOVA", tags: [], documents: [], history: [], workflow_data: { followUp } };
}

test("public POST rejects omitted preference and CPF required by configured Tutor step", async (t) => {
  const { request, row } = await fixture(t);
  const missingPreference = await request({ body: procedureBody({ workflow_data: { tutorship: AnimalTutorship.WITHOUT_TUTOR } }) });
  assert.equal(missingPreference.status, 400);
  const missingCpf = await request({ body: procedureBody({ workflow_data: { tutorship: AnimalTutorship.WITH_TUTOR, followUp: { enabled: false } } }) });
  assert.equal(missingCpf.status, 400);
  assert.equal(row(), null);
});

test("configured no-Tutor POST saves without CPF and without any validation key", async (t) => {
  const { request, stats, row } = await fixture(t);
  const response = await request({ body: procedureBody() });
  assert.equal(response.status, 201);
  assert.equal(row().cpf, null);
  assert.equal(stats.calls.some(({ sql }) => sql.includes("validation_key")), false);
  assert.equal(row().origin, "PUBLICA");
  assert.equal(response.body.request.id, row().id);
  assert.deepEqual(Object.keys(response.body), ["request"]);
  assert.deepEqual(stats.staffNotifications, [[MUNICIPALITY_ID, row().id, StaffNotificationType.REQUEST_CREATED]]);
  assert.ok(stats.calls.findIndex(({ sql }) => sql.includes("INSERT INTO staff_notifications")) < stats.calls.findIndex(({ sql }) => sql === "COMMIT"));
});

test("the creation transaction rolls back when it cannot record the staff alert", async (t) => {
  const { request, stats } = await fixture(t, { failStaffNotification: true });
  const response = await request({ body: procedureBody() });
  assert.equal(response.status, 500);
  assert.equal(response.body.error, "Não foi possível salvar a solicitação.");
  assert.deepEqual(stats.staffNotifications, []);
  assert.ok(stats.calls.some(({ sql }) => sql === "ROLLBACK"));
  assert.equal(stats.calls.some(({ sql }) => sql === "COMMIT"), false);
});

test("legacy validation-key consultation routes no longer exist", async (t) => {
  const { request, stats } = await fixture(t);
  const legacyKey = "ABCD-EFGH-JKLM";
  assert.equal((await request({ method: "GET", path: `/requests/public/${legacyKey}?municipalityId=${MUNICIPALITY_ID}` })).status, 404);
  assert.equal((await request({ method: "POST", path: "/requests/consult", body: { cpf: VALID_CPF, validationKey: legacyKey, municipalityId: MUNICIPALITY_ID } })).status, 404);
  assert.equal(stats.calls.length, 0);
});

test("forged origin, skipTutor and stepTutor flags cannot dispense CPF", async (t) => {
  const { request, row } = await fixture(t);
  const response = await request({ body: procedureBody({
    origin: "INTERNA", skipTutor: true, stepTutor: false,
    workflow_data: { tutorship: AnimalTutorship.WITH_TUTOR, followUp: { enabled: false }, skipTutor: true },
  }) });
  assert.equal(response.status, 400);
  assert.equal(row(), null);
});

test("unknown request types and authenticated tutor identity cannot use no-Tutor CPF exemption", async (t) => {
  const { request, row } = await fixture(t);
  assert.equal((await request({ body: procedureBody({ animals: [{ ...procedureBody().animals[0], requestTypeIds: ["unknown"] }] }) })).status, 400);
  assert.equal((await request({ body: procedureBody({ animals: [{ ...procedureBody().animals[0], requestTypeIds: undefined }], requestTypeId: "castration" }) })).status, 400);
  assert.equal((await request({ user: { ...ADMIN, role: "tutor" }, body: procedureBody() })).status, 400);
  assert.equal((await request({ body: procedureBody({ cpf: "invalid" }) })).status, 400);
  assert.equal(row(), null);
});

test("explicit refusal is persisted independently from cadastral contact and strips forged delivery metadata", async (t) => {
  const { request, row } = await fixture(t);
  const response = await request({ body: procedureBody({ tutor_email: "registered@example.test", workflow_data: {
    tutorship: AnimalTutorship.WITHOUT_TUTOR, followUp: { enabled: false, email: "stale@example.test", phone: "48999991234" },
    notificationResults: [{ status: "sent" }], notificationDispatches: { fake: true },
  } }) });
  assert.equal(response.status, 201);
  assert.deepEqual(row().workflow_data.followUp, { enabled: false, email: "", phone: "" });
  assert.equal(row().tutor_email, "registered@example.test");
  assert.equal(row().workflow_data.notificationResults, undefined);
  assert.equal(row().workflow_data.notificationDispatches, undefined);
});

test("municipal POST cannot override the authenticated municipality", async (t) => {
  const { request, stats, row } = await fixture(t);
  assert.equal((await request({ user: ADMIN, body: procedureBody({ municipalityId: OTHER_MUNICIPALITY_ID, cpf: VALID_CPF, preferredSchedule: FUTURE_DATE }) })).status, 201);
  assert.equal(row().municipality_id, MUNICIPALITY_ID);
  assert.equal(stats.calls.find(({ sql }) => sql.includes("FROM municipalities m")).values[0], MUNICIPALITY_ID);
  assert.equal(row().tutor_id, null, "An attendant is not the tutor owner");
  assert.deepEqual(stats.counters, [{ municipalityId: MUNICIPALITY_ID, sequence: DocumentSequence.PROTOCOL }], "The protocol is counted for the request's municipality");
  assert.equal(row().protocol, `000001/${documentNumberYear()}`);
});

test("the acceptance date is the server's, set only when a web procedure request accepts the declaration", async (t) => {
  const forged = { signed_at: "2020-01-01T00:00:00Z", signedAt: "2020-01-01T00:00:00Z", signature_data_url: "data:image/png;base64,AA==", signatureDataUrl: "data:image/png;base64,AA==" };
  const before = Date.now();
  const web = await fixture(t);
  assert.equal((await web.request({ body: procedureBody(forged) })).status, 201);
  assert.ok(web.row().signed_at instanceof Date && web.row().signed_at.getTime() >= before, "the web acceptance is stamped by the server");
  const counter = await fixture(t);
  assert.equal((await counter.request({ user: ADMIN, body: procedureBody({ ...forged, cpf: VALID_CPF }) })).status, 201);
  assert.equal(counter.row().signed_at, null, "a request made at the counter has no electronic acceptance");
  assert.equal(counter.stats.calls.some(({ sql }) => sql.includes("signature_data_url")), false);
  const patched = await fixture(t, { existing: { ...pendingRequest(), signed_at: null } });
  const response = await patched.request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: forged });
  assert.equal(response.status, 400, "the acceptance cannot be edited afterwards");
  assert.equal(patched.row().signed_at, null);
});

test("a public request with a tutor creates no account nor password, and the answer carries only the request", async (t) => {
  const { request, row, stats } = await fixture(t);
  const response = await request({ body: procedureBody({ cpf: VALID_CPF, phone: "(48) 99999-1234", tutor_name: "Tutor Example", workflow_data: { tutorship: AnimalTutorship.WITH_TUTOR, followUp: { enabled: false } } }) });
  assert.equal(response.status, 201);
  assert.equal(response.cacheControl, "no-store");
  assert.deepEqual(Object.keys(response.body), ["request"]);
  assert.equal(row().cpf, VALID_CPF);
  assert.equal(row().tutor_id, null);
  assert.equal(stats.calls.some(({ sql }) => sql.includes("INSERT INTO users") || sql.includes("tutor_profiles")), false);
  assert.equal(stats.calls.some(({ sql, values }) => sql.includes("pg_advisory_xact_lock") && !String(values[0]).startsWith("schedule:")), false);
});

test("a tutor's new request and its accepted details use the current municipal profile", async (t) => {
  const { request, row } = await fixture(t);
  const tutor = { ...ADMIN, role: "tutor" };
  const response = await request({ user: tutor, body: procedureBody({ cpf: VALID_CPF,
    tutor_name: "Nome antigo", tutor_email: "antigo@example.test", address: "Rua antiga, 1",
    workflow_data: { tutorship: AnimalTutorship.WITH_TUTOR, followUp: { enabled: true, email: "antigo@example.test" } } }) });
  assert.equal(response.status, 201);
  assert.equal(row().tutor_id, tutor.id);
  assert.equal(row().cpf, VALID_CPF);
  assert.deepEqual([row().tutor_name, row().tutor_email, row().address], ["Tutor Atual", "tutor@example.test", "Rua Atual, 12"]);
  assert.ok(row().signed_at instanceof Date);
  assert.deepEqual(row().workflow_data.followUp, { enabled: true, email: "tutor@example.test", phone: "" });
});

test("the request API returns the effective status of legacy rejections and ordinary cancellations", async (t) => {
  const existing = { ...pendingRequest(), tutor_id: ADMIN.id, status: RequestStatus.CANCELLED };
  existing.workflow_data.cancelReason = LEGACY_REJECTION_CANCEL_REASON;
  const { request, row } = await fixture(t, { existing });
  const path = `/requests/${REQUEST_ID}`;
  const tutor = { ...ADMIN, role: "tutor" };

  const listed = await request({ method: "GET", user: tutor });
  assert.equal(listed.status, 200);
  assert.equal(listed.body[0].status, RequestStatus.REJECTED);
  const detail = await request({ method: "GET", path, user: ADMIN });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.status, RequestStatus.REJECTED);
  const edited = await request({ method: "PATCH", path, user: ADMIN, body: { notes: "Reviewed internally" } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.status, RequestStatus.REJECTED);
  assert.equal(row().status, RequestStatus.CANCELLED);

  row().workflow_data.cancelReason = "Desistência";
  const cancelled = await request({ method: "GET", path, user: ADMIN });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, RequestStatus.CANCELLED);
});

test("the tutor and accredited partners receive request documents without internal attachments", async (t) => {
  const documents = [
    { documentId: "identity", fileName: "identidade.pdf" },
    { documentId: "flagged", attachmentId: "stored-evidence", status: DocumentReviewStatus.REJECTED, internalEvidence: true },
    { documentId: "EVIDENCIA-LEGACY" },
    { documentId: "older-evidence", documentName: "Evidência da apuração" },
    { documentId: "requerimento-municipal" },
    { documentId: "older-form", documentName: "Requerimento municipal" },
  ];
  const existing = { ...pendingRequest(), tutor_id: ADMIN.id, documents };
  const { request } = await fixture(t, { existing });

  for (const role of ["tutor", "ong"]) {
    const response = await request({ method: "GET", user: { ...ADMIN, role } });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body[0].documents.map((document) => document.documentId), ["identity"]);
  }

  const ids = documents.map((document) => document.documentId);
  const list = await request({ method: "GET", user: ADMIN });
  assert.equal(list.status, 200);
  assert.deepEqual(list.body[0].documents.map((document) => document.documentId), ids);
  const detail = await request({ method: "GET", path: `/requests/${REQUEST_ID}`, user: ADMIN });
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.documents.map((document) => document.documentId), ids);
});

test("municipal request summaries omit files and still show a missing obligatory document", async (t) => {
  const existing = { ...pendingRequest(), origin: RequestOrigin.PUBLIC, request_type: "Castração",
    animals: [{ name: "Bidu", requestTypeIds: ["castration"] }] };
  const { request } = await fixture(t, { existing, requiredDocument: true });
  const path = "/requests?view=summary";
  const summary = await request({ method: "GET", path, user: ADMIN });
  assert.equal(summary.status, 200);
  assert.equal(summary.cacheControl, "no-store");
  assert.equal(summary.body[0].id, REQUEST_ID);
  assert.equal(summary.body[0].documentStage, RequestDocumentStage.PENDING);
  assert.equal(Object.hasOwn(summary.body[0], "documents"), false);
  const detail = await request({ method: "GET", path: `/requests/${REQUEST_ID}`, user: ADMIN });
  assert.equal(detail.body.documentStage, summary.body[0].documentStage);
  assert.deepEqual(detail.body.documents, []);
  assert.deepEqual((await request({ method: "GET", path, user: { ...ADMIN, municipalityId: OTHER_MUNICIPALITY_ID } })).body, []);
  assert.equal((await request({ method: "GET", path, user: { ...ADMIN, role: "tutor" } })).status, 403);
});

test("dashboard summaries project weighing history and completed visits without private reception details", async (t) => {
  const first = { animalId: "animal-1", weight: "6.5", weighedAt: "2026-12-06T10:00:00Z" };
  const previous = { animalId: "animal-1", weight: "5", weighedAt: "2026-12-05T10:00:00Z" };
  const second = { request_id: REQUEST_ID, animal_id: "animal-2", weight: "12", weighed_at: "2026-12-06T10:30:00Z" };
  const dashboardUser = { ...ADMIN, role: "analista" };
  const existing = { ...pendingRequest(), tutor_id: ADMIN.id, status: RequestStatus.COMPLETED,
    history: [{ event: RequestHistoryEvent.WEIGHT_RECORDED, weightMeasurement: previous, by: "private" }],
    workflow_data: { [RECEPTION_WORKFLOW_KEY]: [{ ...first, slotKey: "private", weighedBy: "private" }] } };
  const { request } = await fixture(t, { existing, clinicalWeights: [second],
    teamUsers: [{ id: dashboardUser.id, permissionGroupId: "dashboard" }],
    permissionGroups: [{ id: "dashboard", allowedMenuItems: [WorkspaceMenu.DASHBOARD] }],
  });
  const response = await request({ method: "GET", path: "/requests?view=summary", user: dashboardUser });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body[0].weightMeasurements, [first,
    { animalId: "animal-2", weight: "12", weighedAt: second.weighed_at }, previous]);
  assert.equal(Object.hasOwn(response.body[0].workflow_data, RECEPTION_WORKFLOW_KEY), false);
  assert.deepEqual(response.body[0].history, []);
  const tutor = await request({ method: "GET", user: { ...ADMIN, role: "tutor" } });
  assert.equal(tutor.status, 200);
  assert.equal(Object.hasOwn(tutor.body[0], "weightMeasurements"), false);
});

test("the registered notice goes after the answer to whoever accepted the notices, and is kept in the history", async (t) => {
  const { request, row } = await fixture(t, { registeredNotice: true });
  const response = await request({ body: procedureBody({ workflow_data: { tutorship: AnimalTutorship.WITHOUT_TUTOR, followUp: { enabled: true, email: "tutor@example.test", phone: "" } } }) });
  assert.equal(response.status, 201);
  assert.deepEqual(response.body.request.history, [], "the answer does not wait for the notice");
  await until(() => row().history.length > 0);
  assert.deepEqual(row().history.map(({ notification }) => [notification.event, notification.channel, notification.status, notification.code]),
    [[NotificationEvent.REQUEST_REGISTERED, "email", "skipped", "not_configured"]]);
  assert.equal(row().history[0].title, "Solicitação registrada");
  assert.match(row().history[0].notes, /^E-mail: não enviado\./);
});

test("a request registered by the staff keeps the notices accepted and sends the registered notice like a public one", async (t) => {
  const { request, row } = await fixture(t, { registeredNotice: true });
  const followUp = { enabled: true, email: "tutor@example.test", phone: "" };
  const response = await request({ user: ADMIN, body: procedureBody({ workflow_data: { tutorship: AnimalTutorship.WITHOUT_TUTOR, followUp } }) });
  assert.equal(response.status, 201);
  assert.equal(row().origin, RequestOrigin.INTERNAL);
  assert.deepEqual(row().workflow_data.followUp, followUp);
  await until(() => row().history.length > 0);
  assert.deepEqual(row().history.map(({ notification }) => [notification.event, notification.channel]), [[NotificationEvent.REQUEST_REGISTERED, "email"]]);
});

test("without the notices accepted the registered notice reads no channel and leaves no history", async (t) => {
  const { request, row, stats } = await fixture(t, { registeredNotice: true });
  assert.equal((await request({ body: procedureBody() })).status, 201);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(stats.channelReads, 0);
  assert.deepEqual(row().history, []);
});

test("a failed request insert rolls back and answers a generic error", async (t) => {
  const { request, stats } = await fixture(t, { failRequestInsert: true });
  const response = await request({ body: procedureBody({ cpf: VALID_CPF, phone: "(48) 99999-1234", tutor_name: "Tutor Example", workflow_data: { tutorship: AnimalTutorship.WITH_TUTOR, followUp: { enabled: false } } }) });
  assert.equal(response.status, 500);
  assert.equal(response.body.error, "Não foi possível salvar a solicitação.");
  assert.equal(stats.calls.at(-1).sql, "ROLLBACK");
});

test("authenticated tutor cannot submit a different CPF or delete requests", async (t) => {
  const { request } = await fixture(t);
  const user = { ...ADMIN, role: "tutor" };
  const response = await request({ user, body: procedureBody({ cpf: "16899535009", phone: "(48) 99999-4321", tutor_name: "Another Tutor" }) });
  assert.equal(response.status, 403);
  assert.equal((await request({ user, method: "DELETE", path: `/requests/${REQUEST_ID}` })).status, 403);
});

test("tutor request reads require authenticated owner and municipality", async (t) => {
  const existing = { ...pendingRequest(), tutor_id: ADMIN.id };
  existing.workflow_data[REQUEST_CONTACT_CPF_KEY] = VALID_CPF;
  const { request } = await fixture(t, { existing });
  const response = await request({ user: { ...ADMIN, role: "tutor" }, method: "GET" });
  assert.equal(response.status, 200);
  assert.equal(response.body.length, 1);
  assert.equal(Object.hasOwn(response.body[0].workflow_data, REQUEST_CONTACT_CPF_KEY), false);
});

test("accredited accounts own their submissions and cannot read another owner's request or history", async (t) => {
  const existing = { ...pendingRequest(), tutor_id: ADMIN.id };
  const { request, row } = await fixture(t, { existing });
  const owner = { ...ADMIN, role: "ong" };
  const outsider = { ...owner, id: "d0f3dadf-1111-4111-8111-111111111111", role: "protetor" };
  assert.equal((await request({ user: owner, method: "GET" })).body.length, 1);
  assert.deepEqual((await request({ user: outsider, method: "GET" })).body, []);
  assert.equal((await request({ user: owner, method: "GET", path: `/requests/${REQUEST_ID}` })).status, 200);
  assert.equal((await request({ user: outsider, method: "GET", path: `/requests/${REQUEST_ID}` })).status, 404);
  assert.equal((await request({ user: outsider, method: "GET", path: `/requests/${REQUEST_ID}/history` })).status, 404);
  assert.equal((await request({ user: { ...owner, municipalityId: OTHER_MUNICIPALITY_ID }, method: "GET", path: `/requests/${REQUEST_ID}` })).status, 404);
  const submitted = await request({ user: owner, body: procedureBody({ tutor_id: outsider.id }) });
  assert.equal(submitted.status, 201);
  assert.equal(row().tutor_id, owner.id);
});

test("tutor cannot use operational PATCH to trigger notifications", async (t) => {
  const { request, stats, row } = await fixture(t, { existing: pendingRequest() });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: { ...ADMIN, role: "tutor" }, body: { status: "AGENDADA" } });
  assert.equal(response.status, 403);
  assert.equal(stats.calls.length, 0);
  assert.equal(row().status, "NOVA");
});

test("operational PATCH cannot select a request from a different municipality", async (t) => {
  const { request, row, stats } = await fixture(t, { existing: { ...pendingRequest(), municipality_id: OTHER_MUNICIPALITY_ID } });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "AGENDADA", municipalityId: OTHER_MUNICIPALITY_ID } });
  assert.equal(response.status, 404);
  assert.equal(row().status, "NOVA");
  assert.equal(stats.calls.some(({ sql }) => sql === "ROLLBACK"), true);
});

test("generic PATCH preserves protected workflow data and keeps the contact CPF private", async (t) => {
  const existing = pendingRequest();
  existing.workflow_data.notificationDispatches = { previous: true };
  existing.workflow_data[REQUEST_CONTACT_CPF_KEY] = VALID_CPF;
  const { request, row, stats } = await fixture(t, { existing });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "AGENDADA", workflow_data: {
    followUp: { enabled: true, email: "attacker@example.test" }, notificationDispatches: { forged: true },
    notificationResults: [{ status: "sent" }], assignedUserId: ADMIN.id, [REQUEST_CONTACT_CPF_KEY]: "",
  } } });
  assert.equal(response.status, 200);
  assert.deepEqual(row().workflow_data.followUp, existing.workflow_data.followUp);
  assert.deepEqual(row().workflow_data.notificationDispatches, { previous: true });
  assert.equal(row().workflow_data.notificationResults, undefined);
  assert.equal(row().workflow_data.assignedUserId, undefined);
  assert.equal(row().workflow_data[REQUEST_CONTACT_CPF_KEY], VALID_CPF);
  assert.equal(Object.hasOwn(response.body.workflow_data, REQUEST_CONTACT_CPF_KEY), false);
  assert.deepEqual(response.body.notificationResults, []);
  assert.equal(stats.channelReads, 0, "A refused follow-up reads no channel setting");
});

test("concurrent identical PATCHes serialize snapshots and produce only one notification transition after commit", async (t) => {
  const { request, stats, row } = await fixture(t, { existing: pendingRequest({ enabled: true, email: "tutor@example.test", phone: "" }) });
  const responses = await Promise.all([1, 2].map(() => request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "AGENDADA" } })));
  assert.equal(responses.every(({ status }) => status === 200), true);
  assert.deepEqual(responses.map(({ body }) => body.notificationResults.length).sort(), [0, 1]);
  assert.equal(stats.historyAppends, 1);
  assert.equal(row().history.length, 1);
  assert.equal(stats.calls.filter(({ sql }) => sql.includes("FOR UPDATE")).length, 2);
  const firstNotificationRead = stats.calls.findIndex((call) => call.source === "pool" && call.sql.includes("SELECT value FROM config") && !isPermissionRead(call));
  assert.equal(stats.calls.slice(0, firstNotificationRead).some(({ sql }) => sql === "COMMIT"), true);
});

test("assignment is serialized and alerts the account of an eligible reassignment", async (t) => {
  const staff = (id, email, rest = {}) => ({ id, email, role: "analista", municipality_id: MUNICIPALITY_ID, active: true, ...rest });
  const first = staff("55555555-5555-4555-8555-555555555555", "first@example.test");
  const second = staff("66666666-6666-4666-8666-666666666666", "second@example.test");
  const remote = staff("77777777-7777-4777-8777-777777777777", "remote@example.test", { municipality_id: OTHER_MUNICIPALITY_ID });
  const inactive = staff("88888888-8888-4888-8888-888888888888", "inactive@example.test", { active: false });
  const denied = staff("99999999-9999-4999-8999-999999999999", "denied@example.test");
  const admin = staff(ADMIN.id, "admin@example.test");
  const clinic = "clinic";
  const { request, row, stats } = await fixture(t, {
    existing: pendingRequest(), staffAccounts: [first, second, remote, inactive, denied, admin],
    teamSectors: [{ id: clinic, name: "Clínica" }, { id: "other", name: "Outro setor" }],
    teamUsers: [first, second, remote, inactive, denied, admin].map(({ id }) => ({
      id, sectorIds: [clinic], ...(id === denied.id ? { permissionGroupId: "dashboard" } : {}),
    })),
    permissionGroups: [{ id: "dashboard", allowedMenuItems: ["dashboard"] }],
  });
  const assign = (assignedUserId, assignedSectorId = clinic) => request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { assignedUserId, assignedSectorId } });
  assert.equal((await assign("")).status, 200);
  assert.equal(row().workflow_data.assignedSectorName, "Clínica");
  assert.equal(row().workflow_data.assignedUserId, "");
  const concurrent = await Promise.all([assign(first.id), assign(first.id)]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual(stats.staffNotifications.map((event) => event[3]), [first.id]);
  for (const next of [second.id, first.id, ADMIN.id]) {
    assert.equal((await assign(next)).status, 200);
  }
  for (const next of [remote.id, inactive.id, denied.id]) assert.equal((await assign(next)).status, 409);
  assert.equal((await assign(second.id, "other")).status, 409);
  assert.equal(row().workflow_data.assignedUserId, ADMIN.id);
  assert.deepEqual(stats.staffNotifications, [first.id, second.id, first.id]
    .map((recipient) => [MUNICIPALITY_ID, REQUEST_ID, StaffNotificationType.REQUEST_ASSIGNED, recipient]));
});

test("master can assume a new request in the selected municipality with a legacy tag stored", async (t) => {
  const master = { id: "55555555-5555-4555-8555-555555555555", role: "master", name: "Admin Global" };
  const employee = { ...ADMIN, name: "Gestor Municipal", municipality_id: MUNICIPALITY_ID, active: true };
  const sectorId = "clinic";
  const { request, row, stats } = await fixture(t, {
    existing: { ...pendingRequest(), tags: ["TESTE"] }, staffAccounts: [employee],
    teamSectors: [{ id: sectorId, name: "Clínica" }, { id: "remote", name: "Outro município", municipalityId: OTHER_MUNICIPALITY_ID }],
    teamUsers: [{ id: employee.id, sectorIds: [sectorId] }],
  });
  function assign(user, assignedUserId, municipalityId = MUNICIPALITY_ID, assignedSectorId = sectorId) {
    return request({ method: "PATCH", path: `/requests/${REQUEST_ID}?municipalityId=${municipalityId}`, user,
      body: { assignedUserId, assignedSectorId, tags: [RequestTag.ASSIGNED] } });
  }

  assert.equal((await assign(master, master.id, OTHER_MUNICIPALITY_ID)).status, 404);
  assert.equal((await assign(master, master.id, MUNICIPALITY_ID, "remote")).status, 409);
  assert.equal((await assign(ADMIN, master.id)).status, 409);
  assert.equal((await assign(master, master.id)).status, 200);
  assert.equal(row().workflow_data.assignedUserId, master.id);
  assert.equal(row().workflow_data.responsible, master.name);
  assert.deepEqual(row().tags, ["TESTE", RequestTag.ASSIGNED]);
  assert.equal(stats.staffNotifications.length, 0);

  assert.equal((await assign(ADMIN, employee.id)).status, 200);
  assert.equal((await assign(master, master.id)).status, 409);
  assert.equal(row().workflow_data.assignedUserId, employee.id);
});

test("concurrent evidence uploads append both files to the locked request without replacing existing documents", async (t) => {
  const dataUrl = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\nevidence\n").toString("base64")}`;
  const existing = { ...pendingRequest(), documents: [{ documentId: "identity", fileName: "identidade.pdf", dataUrl }] };
  const { request, row } = await fixture(t, { existing });
  const uploads = await Promise.all([1, 2].map((index) => request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN,
    body: { documentEvidence: { documentId: `evidencia-${index}`, fileName: `evidencia-${index}.pdf`, dataUrl } },
  })));
  assert.deepEqual(uploads.map((upload) => upload.status), [200, 200]);
  assert.deepEqual(row().documents.map((document) => document.documentId).sort(), ["evidencia-1", "evidencia-2", "identity"]);
  assert.equal(row().documents.filter((document) => document.internalEvidence).length, 2);
});

test("confirming a group marks every procedure and never repeats the schedule notice", async (t) => {
  const configured = pendingRequest({ enabled: true, email: "own@example.test" });
  const existing = { ...configured, origin: "INTERNA", request_type: "Castração, Microchipagem", schedule_date: FUTURE_DATE,
    animals: [{ name: "Luna", requestTypeIds: ["castration", "microchip"] }],
    workflow_data: { ...configured.workflow_data, scheduleSlotTime: "08:00", scheduleOccurrenceKey: `day:${SCHEDULE_DAY_ID}` } };
  const { request, row, stats } = await fixture(t, { existing });
  const confirm = () => request({ method: "POST", path: `/requests/${REQUEST_ID}/procedures/action`, user: ADMIN,
    body: { action: ProcedureAction.CONFIRM_SCHEDULE, expectedUpdatedAt: "" },
  });
  const results = await Promise.all([confirm(), confirm()]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(row().status, "AGENDADA");
  assert.ok(row().animals[0].procedures.every(({ status }) => status === "AGENDADO"));
  assert.equal(stats.historyAppends, 1);
  assert.equal(row().history.filter((item) => item.notification?.event === NotificationEvent.SCHEDULE_CONFIRMED).length, 1);
});

test("post-commit history failure keeps PATCH successful and preserves the saved operation", async (t) => {
  const { request, stats, row } = await fixture(t, { existing: pendingRequest({ enabled: true, email: "tutor@example.test", phone: "" }), failHistory: true });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "AGENDADA" } });
  assert.equal(response.status, 200);
  assert.equal(row().status, "AGENDADA");
  assert.equal(response.body.notificationHistoryFailed, true);
  assert.deepEqual(response.body.notificationResults.map(({ channel, status, code }) => [channel, status, code]), [["email", "skipped", "not_configured"]]);
  assert.equal(stats.calls.some(({ sql }) => sql === "ROLLBACK"), false);
});

test("a channel whose settings cannot be read is recorded as failed in history after a successful PATCH", async (t) => {
  const { request, stats, row } = await fixture(t, { existing: pendingRequest({ enabled: true, email: "tutor@example.test", phone: "" }), failChannelLookup: true });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "AGENDADA" } });
  assert.equal(response.status, 200);
  assert.equal(row().status, "AGENDADA");
  assert.equal(stats.historyAppends, 1);
  assert.equal(row().history.length >= 1 && row().history.every(({ notification }) => notification.status === "failed"), true);
  assert.equal(response.body.notificationResults.every(({ status }) => status === "failed"), true);
  assert.equal(JSON.stringify(response.body.notificationResults).includes("Simulated"), false);
});

test("a confirmed notice for a channel the municipality turned on but the platform has not set up is recorded as not configured", async (t) => {
  const { request, row } = await fixture(t, { existing: pendingRequest({ enabled: true, email: "tutor@example.test", phone: "" }) });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "AGENDADA" } });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.notificationResults.map(({ channel, status, code }) => [channel, status, code]), [["email", "skipped", "not_configured"]]);
  assert.equal(row().history.length, 1);
});

test("a municipality that uses no channel for the notice leaves no result and no history entry", async (t) => {
  const existing = { ...pendingRequest({ enabled: true, email: "tutor@example.test", phone: "48999991234" }), status: "AGENDADA" };
  const { request, row } = await fixture(t, { existing });
  const response = await request({ method: "PATCH", path: `/requests/${REQUEST_ID}`, user: ADMIN, body: { status: "CANCELADA" } });
  assert.equal(response.status, 200);
  assert.equal(row().status, "CANCELADA");
  assert.deepEqual(response.body.notificationResults, []);
  assert.equal(row().history.length, 0);
});

test("HTTP submissions share the last agenda place without leaking another request", async (t) => {
  const { request, stats } = await fixture(t);
  const payload = procedureBody({ animals:Array.from({length:10},()=>({species:"Cão",sex:"Macho",size:"Pequeno",breedType:"Indefinida",neighborhood:"Centro",requestTypeIds:["castration"]})), preferredSchedule:FUTURE_DATE });
  const results = await Promise.all([request({body:payload}),request({body:payload})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
  const rejected = results.find(r=>r.status===409);
  assert.equal(rejected.body.request,undefined);
  assert.equal(stats.calls.filter(({sql})=>sql.includes("INSERT INTO requests")).length,1);
  const forgedCancellation = await request({body:{...payload,status:"CANCELADA"}});
  assert.equal(forgedCancellation.status,409, "A public status hint must not bypass the reservation of a new NOVA request");
});

test("a public procedure cannot omit the configured mandatory document", async (t) => {
  const { request, stats } = await fixture(t, { requiredDocument: true });
  const result = await request({ body: procedureBody() });
  assert.equal(result.status, 400);
  assert.match(result.body.error, /documento obrigatório/i);
  assert.equal(stats.calls.some(({ sql }) => sql === "COMMIT"), false);
  assert.equal(stats.calls.some(({ sql }) => sql === "ROLLBACK"), true);
});

const dog = { species: "Cão", sex: "Macho", size: "Pequeno", breedType: "Indefinida", neighborhood: "Centro" };

test("public POST with procedures per animal stores the derived type, the animals and the procedures, ignoring the single type sent", async (t) => {
  const { request, row } = await fixture(t);
  const animals = [{ ...dog, requestTypeIds: ["vaccine", "castration"], procedures: [{ requestTypeId: "vaccine", status: "REALIZADO" }],
    hasChip: "Sim", declaredMicrochip: "AB-123" }, { ...dog, requestTypeIds: ["vaccine", "vaccine"] }];
  const response = await request({ body: procedureBody({ animals, type: "Castração", requestTypeId: "castration" }) });
  assert.equal(response.status, 201);
  assert.equal(row().request_type, "Vacinação antirrábica, Castração");
  assert.deepEqual(row().animals.map(({ requestTypeIds }) => requestTypeIds), [["vaccine", "castration"], ["vaccine"]]);
  assert.equal(row().animals[0].declaredMicrochip, "AB123");
  assert.equal(row().animals[0].confirmedMicrochip, "");
  assert.equal(row().animals[1].declaredMicrochip, "");
  assert.deepEqual(row().animals.map(({ procedures }) => procedures.map(({ status, schedule }) => [status, schedule.date, schedule.slotTime])),
    [[["AGUARDANDO", FUTURE_DATE, "08:00"], ["AGUARDANDO", FUTURE_DATE, "08:00"]], [["AGUARDANDO", FUTURE_DATE, "08:00"]]]);
  assert.deepEqual(row().workflow_data.requestTypeIds, ["vaccine", "castration"]);
  assert.deepEqual(row().workflow_data.requestTypeNames, ["Vacinação antirrábica", "Castração"]);
  assert.equal(row().workflow_data.requestedSchedule.date, FUTURE_DATE);
  assert.equal(row().workflow_data.requestedSchedule.slotTime, "08:00");
  assert.equal(Object.hasOwn(row().workflow_data, "requestTypeId"), false);
});

test("public POST refuses an unknown procedure, one switched off and an animal left without any, and saves nothing", async (t) => {
  const { request, row } = await fixture(t);
  for (const animals of [[{ ...dog, requestTypeIds: ["unknown"] }], [{ ...dog, requestTypeIds: ["microchip"] }], [{ ...dog, requestTypeIds: ["castration"] }, { ...dog, requestTypeIds: [] }],
    [{ ...dog, requestTypeIds: ["castration"] }, { ...dog }], [{ ...dog, requestTypeIds: "castration" }]]) {
    const response = await request({ body: procedureBody({ animals }) });
    assert.equal(response.status, 400, JSON.stringify(animals));
    assert.equal(row(), null);
  }
});

test("a PATCH that changes the procedures of the animals derives the request type again, and one that forges them does not", async (t) => {
  // Registered by the staff, the only kind of request that may have no date.
  const existing = { ...pendingRequest(), origin: "INTERNA", request_type: "Castração", animals: [{ ...dog, requestTypeIds: ["castration"] }],
    workflow_data: { followUp: { enabled: false, email: "", phone: "" }, requestTypeIds: ["castration"], requestTypeNames: ["Castração"] } };
  const { request, row } = await fixture(t, { existing });
  const path = `/requests/${REQUEST_ID}`;
  const forged = await request({ method: "PATCH", path, user: ADMIN, body: { notes: "x", workflow_data: { requestTypeIds: ["microchip"], requestTypeNames: ["Forjado"] } } });
  assert.equal(forged.status, 200);
  assert.deepEqual(row().workflow_data.requestTypeIds, ["castration"]);
  assert.equal(row().request_type, "Castração");
  const changed = await request({ method: "PATCH", path, user: ADMIN, body: { animals: [{ ...dog, requestTypeIds: ["castration", "microchip"] }] } });
  assert.equal(changed.status, 200);
  assert.equal(row().request_type, "Castração, Microchipagem");
  assert.deepEqual(row().animals[0].requestTypeIds, ["castration", "microchip"]);
  assert.deepEqual(row().workflow_data.requestTypeIds, ["castration", "microchip"]);
  assert.deepEqual(row().workflow_data.requestTypeNames, ["Castração", "Microchipagem"]);
  const refused = await request({ method: "PATCH", path, user: ADMIN, body: { animals: [{ ...dog, requestTypeIds: ["unknown"] }] } });
  assert.equal(refused.status, 400);
  assert.equal(row().request_type, "Castração, Microchipagem");
});

test("reports-only staff see their municipal summary without reception details or direct request access", async (t) => {
  const user = { ...ADMIN, role: "analista" };
  const reportFees = [{ id: "castration", charged: true, amount: "R$ 9,50" }];
  const existing = { ...pendingRequest(), workflow_data: { reportFees, [RECEPTION_WORKFLOW_KEY]: [{ slotKey: "private" }] } };
  const { request } = await fixture(t, {
    existing, teamUsers: [{ id: user.id, permissionGroupId: "reports" }],
    permissionGroups: [{ id: "reports", allowedMenuItems: [WorkspaceMenu.REPORTS] }],
  });
  const path = "/requests?view=summary";
  const response = await request({ method: "GET", path, user });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body[0].workflow_data.reportFees, reportFees);
  assert.equal(Object.hasOwn(response.body[0].workflow_data, RECEPTION_WORKFLOW_KEY), false);
  assert.equal(Object.hasOwn(response.body[0], "documents"), false);
  assert.equal((await request({ method: "GET", user })).status, 403);
  assert.deepEqual((await request({ method: "GET", path, user: { ...ADMIN, municipalityId: OTHER_MUNICIPALITY_ID } })).body, []);
});
