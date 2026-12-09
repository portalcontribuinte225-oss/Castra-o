import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import configRoutes from "../src/routes/config.js";
import whatsappRoutes from "../src/routes/whatsapp.js";
import { pool } from "../src/db/index.js";
import { decryptSecret, encryptSecretStrict } from "../src/services/config-secret-cipher.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { clearServerCredentials } from "./fixtures/server-credentials.js";
import { LEGACY_ENVIRONMENT_CONFIG_ITEM, WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceConfig, WorkspaceMenu } from "../../shared/config-permission-contract.js";
import { SCHEDULE_RULES_KEY } from "../../shared/schedule-contract.js";

clearServerCredentials();
// The WhatsApp token comes from the server variable the municipality chose.
process.env.WHATSAPP_TOKEN_TEST = "private-token";

const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN = { id: "33333333-3333-4333-8333-333333333333", role: "admin_municipal", municipalityId: MUNICIPALITY_ID };
const MASTER = { id: "66666666-6666-4666-8666-666666666666", role: "master" };
const ALLOWED_LOCKS = [`schedule:${MUNICIPALITY_ID}`, `config-values:permission_groups:${MUNICIPALITY_ID}`,
  `config-values:castragestao:teams:${MUNICIPALITY_ID}`, `config-values:castragestao:species:${MUNICIPALITY_ID}`,
  `config-values:castragestao:species:${OTHER_MUNICIPALITY_ID}`, `config-values:castragestao:document-types:${MUNICIPALITY_ID}`,
  `config-values:castragestao:request-types:${MUNICIPALITY_ID}`];
const TEST_SECRET = "notification-route-tests-only";
const clientFetch = globalThis.fetch;

async function fixture(t, visits = []) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET, fetch: globalThis.fetch };
  process.env.JWT_SECRET = TEST_SECRET;
  const store = new Map();
  const calls = [];
  const users = new Map();
  let transactionStarted = false;
  const query = async (sql, values = []) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    calls.push({ sql, values });
    if (sql === "BEGIN") { transactionStarted = true; return { rows: [] }; }
    if (sql === "COMMIT" || sql === "ROLLBACK") { transactionStarted = false; return { rows: [] }; }
    if (sql.includes("pg_advisory_xact_lock")) {
      assert.equal(transactionStarted, true, "Locked configuration must hold a transaction lock");
      assert.equal(values.length, 1);
      assert.ok(ALLOWED_LOCKS.includes(values[0]), `Unexpected advisory lock ${values[0]}`);
      return { rows: [] };
    }
    if (sql.includes("SELECT value FROM config")) {
      if (sql.includes("FOR UPDATE")) assert.equal(transactionStarted, true, "Locked rows must be read inside a transaction");
      const value = store.get(`${values[0]}:${values[1]}`);
      return { rows: value === undefined ? [] : [{ value }] };
    }
    if (sql.includes("FROM adoption_visits")) {
      assert.equal(transactionStarted, true, "Schedule edits must check visits under the municipal lock");
      return { rows: visits.filter(({ municipalityId }) => municipalityId === values[0]) };
    }
    if (sql.includes("value->>'phoneNumberId' = $1")) {
      const taken = [...store].some(([entry, value]) => entry.startsWith("whatsapp:") && entry !== `whatsapp:${values[1]}`
        && value?.phoneNumberId === values[0]);
      return { rows: taken ? [{}] : [], rowCount: taken ? 1 : 0 };
    }
    if (sql.includes("id=ANY($2::uuid[])")) return { rows: [] };
    if (sql.includes("INSERT INTO config")) {
      const value = JSON.parse(values[2]);
      store.set(`${values[0]}:${values[1]}`, value);
      return { rows: [{ key: values[0], municipality_id: values[1], value }] };
    }
    if (sql.includes("INSERT INTO audit_logs")) return { rows: [] };
    throw new Error("Unexpected test database operation");
  };
  pool.query = query;
  pool.connect = async () => ({ query, release() { assert.equal(transactionStarted, false); } });
  const app = express();
  app.use(express.json());
  app.use("/config", configRoutes);
  app.use("/whatsapp", whatsappRoutes);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query;
    pool.connect = previous.connect;
    globalThis.fetch = previous.fetch;
    if (previous.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous.secret;
  });
  async function request(path, { user, method = "GET", body } = {}) {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(user ? { Authorization: `Bearer ${registerTestSession(users, user)}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  }
  return { request, store, calls };
}

test("generic schedule changes cannot bypass the rule editor while a future adoption visit uses the rule", async (t) => {
  const key = "castragestao:schedule-rules";
  const rule = { id: "default", description: "Agenda normal" };
  const { request, store } = await fixture(t, [{ municipalityId: MUNICIPALITY_ID, ruleId: rule.id }]);
  store.set(`${key}:${MUNICIPALITY_ID}`, [rule]);
  const response = await request(`/config/${key}`, { user: ADMIN, method: "PUT", body: [] });
  assert.equal(response.status, 409);
  assert.deepEqual(store.get(`${key}:${MUNICIPALITY_ID}`), [rule]);
});

test("document policy reads default to request scope and admin writes validate bounded periods", async (t) => {
  const { request, store } = await fixture(t);
  const key = "castragestao:document-types";
  store.set(`${key}:${MUNICIPALITY_ID}`, [{ id: "identity", name: "Identity" }]);
  const read = await request(`/config/${key}?municipalityId=${MUNICIPALITY_ID}`);
  assert.equal(read.status, 200);
  assert.equal(read.body[0].reuseScope, "request");
  assert.equal(read.body[0].reuseValidityDays, null);
  for (const policy of [{ reuseScope: "global" }, { reuseValidityDays: 0 }, { reuseValidityDays: "30" }, { reuseValidityDays: Number.MAX_SAFE_INTEGER }]) {
    const rejected = await request(`/config/${key}`, { user: ADMIN, method: "PUT", body: [{ id: "identity", ...policy }] });
    assert.equal(rejected.status, 400);
  }
  const saved = await request(`/config/${key}`, { user: ADMIN, method: "PUT", body: [{ id: "identity", reuseScope: "tutor", reuseValidityDays: 30 }] });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.value[0].reuseValidityDays, 30);
  assert.equal((await request(`/config/${key}`, { user: { ...ADMIN, role: "tutor" }, method: "PUT", body: [] })).status, 403);
});

test("request type document policy is validated and normalized without removing existing fields", async (t) => {
  const { request } = await fixture(t);
  const key = "castragestao:request-types";
  const invalid = await request(`/config/${key}`, { user: ADMIN, method: "PUT", body: [{ id: "procedure", documents: [{ id: "identity", reuseValidityDays: -1 }] }] });
  assert.equal(invalid.status, 400);
  const saved = await request(`/config/${key}`, { user: ADMIN, method: "PUT", body: [{ id: "procedure", overrideDailyLimit: true, documents: [{ id: "identity", required: false }] }] });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.value[0].overrideDailyLimit, true);
  assert.deepEqual(saved.body.value[0].documents[0], { id: "identity", required: false, reuseScope: "request", reuseValidityDays: null });
});

test("tutors cannot read internal config or write any known or unknown key", async (t) => {
  const { request, calls } = await fixture(t);
  const user = { ...ADMIN, role: "tutor" };
  for (const key of ["castragestao:teams", "permission_groups"]) {
    assert.equal((await request(`/config/${key}`, { user })).status, 403);
  }
  for (const key of ["castragestao:teams", "permission_groups", "castragestao:species", "new_unregistered_key"]) {
    assert.equal((await request(`/config/${key}`, { user, method: "PUT", body: {} })).status, 403);
  }
  assert.equal(calls.length, 0);
});

test("the retired auth delivery, notification and contract keys are not served or writable through the generic route", async (t) => {
  const { request, calls, store } = await fixture(t);
  store.set(`castragestao:notifications:${MUNICIPALITY_ID}`, { multiChannel: true });
  for (const key of ["castragestao:auth-delivery", "castragestao:notifications", "whatsapp_quota", "sms_quota", "email_quota"]) {
    assert.equal((await request(`/config/${key}?municipalityId=${MUNICIPALITY_ID}`)).status, 404, key);
    assert.equal((await request(`/config/${key}`, { user: ADMIN, method: "PUT", body: { multiChannel: true } })).status, 403, key);
  }
  assert.equal(calls.length, 0);
});

test("tutors and operational users cannot write flow or channel configuration", async (t) => {
  const { request, calls } = await fixture(t);
  const keys = ["whatsapp", "castragestao:request-types"];
  for (const role of ["tutor", "analista", "servidor_publico", "ong", "protetor"]) {
    for (const key of keys) {
      const response = await request(`/config/${key}`, { method: "PUT", user: { ...ADMIN, role }, body: {} });
      assert.equal(response.status, 403, `${role} must not write ${key}`);
    }
  }
  assert.equal(calls.length, 0);
});

test("municipal administrators cannot redirect config writes to another municipality", async (t) => {
  const { request, calls, store } = await fixture(t);
  const species = "castragestao:species";
  const response = await request(`/config/${species}?municipalityId=${OTHER_MUNICIPALITY_ID}`, {
    method: "PUT", user: ADMIN, body: [{ id: "dog", name: "Dog" }],
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.municipality_id, MUNICIPALITY_ID);
  assert.equal(store.has(`${species}:${OTHER_MUNICIPALITY_ID}`), false);
  assert.equal(store.has(`${species}:${MUNICIPALITY_ID}`), true);
  assert.equal(calls.find(({ sql }) => sql.includes("INSERT INTO config")).values[1], MUNICIPALITY_ID);
});

test("global administrators must select a municipality for restricted configuration", async (t) => {
  const { request, calls } = await fixture(t);
  for (const key of ["whatsapp", "castragestao:request-types"]) {
    assert.equal((await request(`/config/${key}`, { method: "PUT", user: { role: "master" }, body: {} })).status, 400);
  }
  assert.equal(calls.length, 0);
  const response = await request(`/config/castragestao:species?municipalityId=${OTHER_MUNICIPALITY_ID}`, {
    method: "PUT", user: { role: "master" }, body: [{ id: "dog", name: "Dog" }],
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.municipality_id, OTHER_MUNICIPALITY_ID);
});

test("a catalog save updates one document and its procedure links in the same municipal transaction", async (t) => {
  const { request, store, calls } = await fixture(t);
  const documentKey = `castragestao:document-types:${MUNICIPALITY_ID}`;
  const requestKey = `castragestao:request-types:${MUNICIPALITY_ID}`;
  const document = { id: "proof", name: "Comprovante", analysisRules: { matchRules: ["saved criterion"] } };
  const unrelated = { id: "other", name: "Outro documento" };
  store.set(documentKey, [document, unrelated]);
  store.set(requestKey, [{ id: "first", documents: [document] }, { id: "second", documents: [unrelated] }]);
  const response = await request(`/config/castragestao:document-types/items/proof?municipalityId=${MUNICIPALITY_ID}`, {
    method: "PUT", user: ADMIN,
    body: { editing: true, item: { name: "Novo comprovante", analysisRules: { useAi: false } } },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(store.get(documentKey)[1], unrelated);
  assert.deepEqual(store.get(documentKey)[0].analysisRules, { matchRules: ["saved criterion"], useAi: false });
  assert.deepEqual(store.get(requestKey)[0].documents, [store.get(documentKey)[0]]);
  assert.deepEqual(store.get(requestKey)[1].documents, [unrelated]);
  assert.deepEqual(calls.map(({ sql }) => sql).filter((sql) => ["BEGIN", "COMMIT"].includes(sql)), ["BEGIN", "COMMIT"]);
});

test("retrying a catalog creation keeps the saved item and subsequent edits", async (t) => {
  const { request, store } = await fixture(t);
  const key = `castragestao:species:${MUNICIPALITY_ID}`;
  const path = `/config/castragestao:species/items/draft?municipalityId=${MUNICIPALITY_ID}`;
  const save = (editing, name) => request(path, {
    user: ADMIN, method: "PUT", body: { editing, item: { name } },
  });
  assert.equal((await save(false, "Canino")).status, 200);
  assert.equal((await save(true, "Cão")).status, 200);
  assert.equal((await save(false, "Canino")).status, 200);
  assert.deepEqual(store.get(key).map(({ name }) => name), ["Cão"]);
});

test("AI saves preserve the encrypted key when secure storage is temporarily unavailable", async (t) => {
  const { request, store } = await fixture(t);
  const originalKey = process.env.CONFIG_ENCRYPTION_KEY;
  t.after(() => {
    if (originalKey === undefined) delete process.env.CONFIG_ENCRYPTION_KEY;
    else process.env.CONFIG_ENCRYPTION_KEY = originalKey;
  });
  process.env.CONFIG_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
  const encryptedKey = encryptSecretStrict("saved-test-key");
  delete process.env.CONFIG_ENCRYPTION_KEY;

  const row = `ai:${MUNICIPALITY_ID}`;
  store.set(row, { active: true, provider: "OpenAI", model: "previous", apiKey: encryptedKey, keyValid: true });
  const save = (body, user = ADMIN) => request(`/config/ai?municipalityId=${MUNICIPALITY_ID}`, { user, method: "PUT", body });

  const unchanged = await save({ active: true, apiKey: "" });
  assert.equal(unchanged.status, 200);
  assert.equal(unchanged.body.value.hasApiKey, true);
  assert.equal(unchanged.body.value.apiKey, "");
  assert.equal(store.get(row).apiKey, encryptedKey);

  const changeModel = await save({ model: "next" });
  assert.equal(changeModel.status, 503);
  assert.equal(store.get(row).model, "previous");
  assert.equal(store.get(row).apiKey, encryptedKey);

  assert.equal((await save({ active: false })).status, 200);
  assert.equal(store.get(row).apiKey, encryptedKey);
  assert.equal((await save({ apiKey: "replacement-test-key" })).status, 403);
  assert.equal((await save({ clearApiKey: true })).status, 403);
  assert.equal((await save({ apiKey: "replacement-test-key" }, MASTER)).status, 503);
  assert.equal(store.get(row).apiKey, encryptedKey);

  const removed = await save({ clearApiKey: true }, MASTER);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.value.hasApiKey, false);
  assert.equal(store.get(row).apiKey, "");
});

test("AI saves encrypt legacy keys and preserve provider validation when the key stays the same", async (t) => {
  const { request, store } = await fixture(t);
  const originalKey = process.env.CONFIG_ENCRYPTION_KEY;
  t.after(() => {
    if (originalKey === undefined) delete process.env.CONFIG_ENCRYPTION_KEY;
    else process.env.CONFIG_ENCRYPTION_KEY = originalKey;
  });
  process.env.CONFIG_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
  globalThis.fetch = async () => { throw new Error("Unexpected provider validation"); };

  const row = `ai:${MUNICIPALITY_ID}`;
  const lastValidatedAt = "2026-01-01T00:00:00Z";
  const apiKey = "legacy-test-key";
  store.set(row, { active: true, provider: "OpenAI", model: "previous", apiKey, keyValid: true, lastValidatedAt });
  const save = (body) => request(`/config/ai?municipalityId=${MUNICIPALITY_ID}`, { user: MASTER, method: "PUT", body });

  const saved = await save({ active: true });
  assert.equal(saved.status, 200);
  const encryptedKey = store.get(row).apiKey;
  assert.equal(decryptSecret(encryptedKey), apiKey);

  const sameKey = await save({ apiKey });
  assert.equal(sameKey.status, 200);
  assert.equal(sameKey.body.value.lastValidatedAt, lastValidatedAt);
  assert.equal(store.get(row).apiKey, encryptedKey);
});

test("the WhatsApp quota is no longer served or reset through the configuration or WhatsApp routes", async (t) => {
  const { request, calls } = await fixture(t);
  for (const user of [ADMIN, { ...ADMIN, role: "master" }]) {
    assert.equal((await request(`/whatsapp/quota-status?municipalityId=${MUNICIPALITY_ID}`, { user })).status, 404);
    assert.equal((await request("/whatsapp/reset-quota", { method: "POST", user, body: {} })).status, 404);
  }
  assert.equal(calls.length, 0);
});

test("WhatsApp tests are the master's: the manager, the operators and the support are refused before any database access", async (t) => {
  const { request, calls } = await fixture(t);
  for (const role of ["tutor", "analista", "servidor_publico", "admin_municipal", "suporte"]) {
    assert.equal((await request("/whatsapp/test", { method: "POST", user: { ...ADMIN, role }, body: { municipalityId: OTHER_MUNICIPALITY_ID, phone: "48999991234" } })).status, 403);
  }
  assert.equal(calls.length, 0);
});

test("the WhatsApp connection is written by the master only, who chooses the municipality, and the manager cannot write it", async (t) => {
  const { request, calls, store } = await fixture(t);
  store.set(`whatsapp:${MUNICIPALITY_ID}`, { phoneNumberId: "12345" });
  store.set(`whatsapp:${OTHER_MUNICIPALITY_ID}`, { phoneNumberId: "67890" });
  const refused = await request("/config/whatsapp", { method: "PUT", user: ADMIN, body: { tokenVariable: "WHATSAPP_TOKEN_TEST" } });
  assert.equal(refused.status, 403);
  assert.equal(store.get(`whatsapp:${MUNICIPALITY_ID}`).tokenVariable, undefined);
  assert.equal(calls.some(({ sql }) => sql.includes("INSERT INTO config")), false);
  const written = await request(`/config/whatsapp?municipalityId=${OTHER_MUNICIPALITY_ID}`, { method: "PUT", user: MASTER, body: { tokenVariable: "WHATSAPP_TOKEN_TEST" } });
  assert.equal(written.status, 200);
  assert.equal(written.body.municipality_id, OTHER_MUNICIPALITY_ID);
  assert.equal(store.get(`whatsapp:${OTHER_MUNICIPALITY_ID}`).tokenVariable, "WHATSAPP_TOKEN_TEST");
  assert.equal(store.get(`whatsapp:${MUNICIPALITY_ID}`).tokenVariable, undefined);
  const tested = await request("/whatsapp/test", { method: "POST", user: MASTER, body: { municipalityId: MUNICIPALITY_ID, phone: "48999991234" } });
  assert.equal(tested.status, 200);
  assert.equal(tested.body.status, "skipped");
});

test("WhatsApp test requires valid phone and does not expose provider error data", async (t) => {
  const { request, store } = await fixture(t);
  assert.equal((await request("/whatsapp/test", { method: "POST", user: MASTER, body: { phone: "123", municipalityId: MUNICIPALITY_ID } })).status, 400);
  store.set(`whatsapp:${MUNICIPALITY_ID}`, { tokenVariable: "WHATSAPP_TOKEN_TEST", phoneNumberId: "12345", wabaId: "67890" });
  globalThis.fetch = async (_url, options) => options.method === "POST"
    ? { ok: false, status: 400, json: async () => ({ error: { message: "private-provider-details", code: 400 } }) }
    : { ok: true, json: async () => ({ data: [{
      name: "castracao_solicitacao_registrada", language: "pt_BR", status: "APPROVED", category: "UTILITY",
      components: [{ type: "BODY", text: "Protocolo {{1}}. {{2}}" }],
    }] }) };
  const response = await request("/whatsapp/test", { method: "POST", user: MASTER, body: { phone: "48999991234", municipalityId: MUNICIPALITY_ID } });
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "failed");
  assert.equal(response.body.providerResponse, undefined);
  assert.equal(JSON.stringify(response.body).includes("private-provider-details"), false);
  assert.equal(JSON.stringify(response.body).includes("private-token"), false);
});

test("WhatsApp test returns a generic error when the municipality configuration cannot be read", async (t) => {
  const { request } = await fixture(t);
  const query = pool.query;
  pool.query = async (sql, values) => {
    if (sql.includes("SELECT value FROM config")) throw new Error("private database details");
    return query(sql, values);
  };
  const response = await request("/whatsapp/test", { method: "POST", user: MASTER,
    body: { phone: "48999991234", municipalityId: MUNICIPALITY_ID } });
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { error: "Não foi possível enviar o teste de WhatsApp." });
});

test("the identification types are not a configuration any more: nobody reads or writes them", async (t) => {
  const { request, calls } = await fixture(t);
  const key = "castragestao:identification-types";
  assert.equal((await request(`/config/${key}`)).status, 404);
  for (const user of [ADMIN, { ...ADMIN, role: "master" }]) {
    assert.equal((await request(`/config/${key}`, { user })).status, 404);
    assert.equal((await request(`/config/${key}`, { method: "PUT", user, body: [{ id: "animal_sem_tutor", stepTutor: false }] })).status, 403);
  }
  assert.equal(calls.length, 0);
});

test("permission groups accept the service desk permissions, and groups saved before them stay valid", async (t) => {
  const { request, store } = await fixture(t);
  const group = { id: "desk", name: "Desk", allowedMenuItems: ["dashboard"], allowedConfigItems: [] };
  const saved = await request("/config/permission_groups", {
    method: "PUT", user: ADMIN, body: [group, { ...group, id: "agents", allowedAttendanceItems: ["attendance_access", "attendance_assign"] }],
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(store.get(`permission_groups:${MUNICIPALITY_ID}`)[1].allowedAttendanceItems, ["attendance_access", "attendance_assign"]);
  assert.equal(Object.hasOwn(store.get(`permission_groups:${MUNICIPALITY_ID}`)[0], "allowedAttendanceItems"), false);
  for (const allowedAttendanceItems of ["attendance_access", ["attendance_access", "config"]]) {
    const refused = await request("/config/permission_groups", { method: "PUT", user: ADMIN, body: [{ ...group, allowedAttendanceItems }] });
    assert.equal(refused.status, 400);
  }
});

test("the group editor updates only one group's grants within the actor's municipality", async (t) => {
  const { request, store, calls } = await fixture(t);
  const key = `permission_groups:${MUNICIPALITY_ID}`;
  const otherKey = `permission_groups:${OTHER_MUNICIPALITY_ID}`;
  const legacy = { id: "legacy", name: "Legacy", allowedMenuItems: ["prontuario"], allowedConfigItems: ["prontuario_editar"] };
  const original = { ...legacy, id: "target", note: "Preserve saved metadata" };
  store.set(key, [legacy, original]);
  store.set(otherKey, [original]);
  const group = { name: " Atualizado ", allowedMenuItems: [WorkspaceMenu.REQUESTS], allowedConfigItems: [],
    [WORKSPACE_ACTION_FIELD]: [WorkspaceAction.REGISTER_PROCEDURES] };
  const path = "/config/permission_groups/target";
  const edit = (url, user, body) => request(url, { method: "PATCH", user, body });
  assert.equal((await edit(path, { ...ADMIN, role: "analista" }, { group, create: false })).status, 403);
  assert.equal((await edit(path, ADMIN, { group: { ...group, [WORKSPACE_ACTION_FIELD]: ["unknown"] }, create: false })).status, 400);
  const saved = await edit(`${path}?municipalityId=${OTHER_MUNICIPALITY_ID}`, ADMIN, { group, create: false });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.value, [legacy, { ...original, ...group, name: "Atualizado", active: true }]);
  assert.deepEqual(store.get(otherKey), [original]);
  assert.ok(calls.some(({ sql }) => sql.includes("FOR UPDATE")));
  assert.equal((await edit(path, ADMIN, { group, create: true })).status, 409);
  assert.equal((await edit("/config/permission_groups/new", ADMIN, { group, create: false })).status, 404);
  assert.equal((await edit("/config/permission_groups/new", ADMIN, { group, create: true })).status, 200);
  assert.deepEqual(store.get(key).map(({ id }) => id), ["legacy", "target", "new"]);
});

test("municipal administrators retain all municipal settings after editing a permission group", async (t) => {
  const { request, store } = await fixture(t);
  const groupsKey = `permission_groups:${MUNICIPALITY_ID}`;
  const group = { id: "manage", name: "Gestão", allowedMenuItems: [WorkspaceMenu.SETTINGS],
    allowedConfigItems: [WorkspaceConfig.PERMISSIONS, LEGACY_ENVIRONMENT_CONFIG_ITEM], [WORKSPACE_ACTION_FIELD]: [] };
  store.set(groupsKey, [group]);
  store.set(`castragestao:teams:${MUNICIPALITY_ID}`, { users: [{ id: ADMIN.id, permissionGroupId: group.id }] });
  const keyPermissions = [
    ["castragestao:neighborhoods", WorkspaceConfig.NEIGHBORHOODS],
    ["castragestao:species", WorkspaceConfig.ANIMAL_CLASSIFICATION],
    ["castragestao:breeds", WorkspaceConfig.ANIMAL_CLASSIFICATION],
    ["castragestao:document-types", WorkspaceConfig.REQUEST_SETTINGS],
    ["castragestao:request-types", WorkspaceConfig.REQUEST_SETTINGS],
    [SCHEDULE_RULES_KEY, WorkspaceConfig.SCHEDULE_RULES],
  ];
  const write = (key, user = ADMIN) => request(`/config/${key}?municipalityId=${OTHER_MUNICIPALITY_ID}`, { method: "PUT", user, body: [] });
  for (const [key] of keyPermissions) assert.equal((await write(key)).status, 200, key);
  assert.equal((await write("castragestao:species", { ...ADMIN, role: "analista" })).status, 403);

  const allowedConfigItems = [WorkspaceConfig.PERMISSIONS, WorkspaceConfig.ANIMAL_CLASSIFICATION];
  const saved = await request(`/config/permission_groups/${group.id}`, {
    method: "PATCH", user: ADMIN, body: { create: false, group: { ...group, allowedConfigItems } },
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(store.get(groupsKey)[0].allowedConfigItems, allowedConfigItems);
  for (const [key] of keyPermissions) {
    assert.equal((await write(key)).status, 200, key);
    assert.equal(store.has(`${key}:${OTHER_MUNICIPALITY_ID}`), false, key);
  }
  assert.equal((await request(`/config/${SCHEDULE_RULES_KEY}?municipalityId=${MUNICIPALITY_ID}`)).status, 200);
  store.set(groupsKey, [{ ...group, allowedMenuItems: [], allowedConfigItems }]);
  assert.equal((await write("castragestao:species")).status, 200);
});

test("the sectors screen changes membership without overwriting a user's group or adding unverified accounts", async (t) => {
  const { request, store } = await fixture(t);
  const key = `castragestao:teams:${MUNICIPALITY_ID}`;
  const staff = { id: ADMIN.id, name: "Administrador", permissionGroupId: "sectors" };
  store.set(key, { users: [staff], sectors: [] });
  store.set(`permission_groups:${MUNICIPALITY_ID}`, [
    { id: "sectors", allowedMenuItems: [WorkspaceMenu.SETTINGS], allowedConfigItems: ["sectors"] },
  ]);
  const response = await request("/config/castragestao:teams", { method: "PUT", user: ADMIN, body: {
    sectors: [{ id: "triage", name: "Triagem" }],
    users: [{ ...staff, name: "Nome alterado", permissionGroupId: "other", sectorIds: ["triage", "unknown"] }, MASTER],
  } });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.value.users, [{ ...staff, sectorIds: ["triage"], sectorId: "triage" }]);
});

test("a sector color is saved in uppercase, the default keeps no color, and any other value is refused", async (t) => {
  const { request, store } = await fixture(t);
  const sectors = [{ id: "triage", name: "Triagem", color: "#1f7a5c" }, { id: "desk", name: "Balcão", color: "" }, { id: "agenda", name: "Agenda" }];
  const saved = await request("/config/castragestao:teams", { method: "PUT", user: ADMIN, body: { sectors, users: [] } });
  assert.equal(saved.status, 200);
  assert.deepEqual(store.get(`castragestao:teams:${MUNICIPALITY_ID}`).sectors, [
    { id: "triage", name: "Triagem", color: "#1F7A5C" }, { id: "desk", name: "Balcão" }, { id: "agenda", name: "Agenda" },
  ]);
  for (const color of ["#FFF", "red", "rgb(0, 0, 0)", "#1F7A5C; background: url(x)", 5]) {
    const refused = await request("/config/castragestao:teams", { method: "PUT", user: ADMIN, body: { sectors: [{ id: "triage", name: "Triagem", color }], users: [] } });
    assert.equal(refused.status, 400, String(color));
  }
  assert.equal(store.get(`castragestao:teams:${MUNICIPALITY_ID}`).sectors[0].color, "#1F7A5C");
});

test("only the master verifies the WhatsApp Flow with the Meta or registers its key, before any database access", async (t) => {
  const { request, calls } = await fixture(t);
  const support = { id: "77777777-7777-4777-8777-777777777777", role: "suporte" };
  for (const user of [ADMIN, { ...ADMIN, role: "analista" }, support]) {
    assert.equal((await request(`/whatsapp/flow-check?municipalityId=${MUNICIPALITY_ID}`, { user })).status, 403);
    assert.equal((await request("/whatsapp/flow-check/key", { user, method: "POST", body: { municipalityId: MUNICIPALITY_ID } })).status, 403);
  }
  assert.equal((await request(`/whatsapp/flow-check?municipalityId=${MUNICIPALITY_ID}&flowId=abc`, { user: MASTER })).status, 400);
  assert.equal(calls.length, 0);
});
