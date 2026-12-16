import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import express from "express";
import accessRequestRoutes from "../src/routes/accessRequests.js";
import { pool } from "../src/db/index.js";
import { AccessRequestStatus } from "../../shared/access-request-contract.js";
import { EMAIL_ACTIVE_USES_CONFIG_KEY } from "../../shared/email-contract.js";
import { AccreditationEmailUse } from "../../shared/email-uses-contract.js";
import { messageQuotaKey } from "../../shared/message-quota-contract.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { replaceServerCredentials, TEST_EMAIL_CREDENTIALS } from "./fixtures/server-credentials.js";

const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY = "22222222-2222-4222-8222-222222222222";
const ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN = { id: USER_ID, role: "admin_municipal", municipalityId: MUNICIPALITY };
const clientFetch = globalThis.fetch;

async function fixture(t, { collision = false, failMembership = false, status = AccessRequestStatus.PENDING, enabledEmail } = {}) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET, fetch: globalThis.fetch };
  const restoreCredentials = replaceServerCredentials({ ...TEST_EMAIL_CREDENTIALS, APP_PUBLIC_URL: "https://portal.example.test" });
  process.env.JWT_SECRET = "access-request-tests-only";
  const calls = [];
  const sentEmails = [];
  const { promise: delivery, resolve: receivedEmail } = Promise.withResolvers();
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.emailjs.com/api/v1.0/email/send");
    assert.ok(enabledEmail && calls.some(({ sql }) => sql === "COMMIT"));
    sentEmails.push(JSON.parse(options.body).template_params);
    receivedEmail(sentEmails[0]);
    return { ok: true };
  };
  const users = new Map();
  const approved = status === AccessRequestStatus.APPROVED;
  let row = { id: ID, protocol: "000001/2026", requester_type: "ONG", responsible_name: "Association", email: "association@example.test",
    responsible_cpf: "52998224725", organization_cnpj: "12ABC34501DE35",
    municipality_id: MUNICIPALITY, status, created_user_id: approved ? USER_ID : null,
    temporary_password: approved ? "legacy-plaintext-never-return" : null, history: [] };
  const query = async (sql, values = []) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    if (sql.startsWith("SELECT id, name, slug FROM municipalities")) return { rows: [MUNICIPALITY, OTHER_MUNICIPALITY].includes(values[0]) ? [{ id: values[0] }] : [] };
    if (sql.includes("SELECT value FROM config")) {
      if (values[0] === EMAIL_ACTIVE_USES_CONFIG_KEY && enabledEmail && values[1] === MUNICIPALITY) {
        return { rows: [{ value: { active: { [enabledEmail]: true } } }] };
      }
      if (values[0] === messageQuotaKey("email") && values[1] === MUNICIPALITY) {
        return { rows: [{ value: { active: true, plan: 10, contractStart: "2000-01-01", contractEnd: "2199-12-31" } }] };
      }
      return { rows: [] };
    }
    calls.push({ sql, values });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
    if (sql.includes("FROM access_requests") && !sql.includes("WITH matches")) {
      const municipality = sql.includes("FOR UPDATE") ? values[1] : values[0];
      return { rows: !municipality || municipality === row.municipality_id ? [structuredClone(row)] : [] };
    }
    if (sql.includes("WITH matches")) return { rows: [{ items: [structuredClone(row)], counts: [{ dimension: "status", value: row.status, count: 1 }], page: 1, total: 1 }] };
    if (sql.includes("SELECT id FROM users")) return { rows: collision ? [{ id: USER_ID }] : [] };
    if (sql.includes("INSERT INTO users")) return { rows: [{ id: USER_ID, municipality_id: values[4], name: values[0], email: values[1], role: values[3] }] };
    if (sql.includes("pg_advisory_xact_lock")) return { rows: [] };
    if (sql.includes("INSERT INTO config")) {
      if (failMembership && sql && values[2].includes("accreditationId")) throw new Error("Membership write failed");
      return { rows: [] };
    }
    if (sql.includes("UPDATE access_requests")) {
      assert.equal(sql.includes("temporary_password ="), false);
      row = { ...row, status: values[0], review_note: values[1], created_user_id: values[3] };
      return { rows: [structuredClone(row)] };
    }
    if (sql.includes("INSERT INTO audit_logs")) return { rows: [] };
    throw new Error("Unexpected access-request test query");
  };
  pool.query = query;
  let lastReview = Promise.resolve();
  pool.connect = async () => {
    let unlock;
    return { release() { unlock?.(); }, async query(sql, values) {
      if (sql.includes("FROM access_requests") && sql.includes("FOR UPDATE")) {
        const previous = lastReview;
        lastReview = new Promise((resolve) => { unlock = resolve; });
        await previous;
      }
      return query(sql, values);
    } };
  };
  const app = express();
  app.use(express.json());
  app.use("/access", accessRequestRoutes);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query; pool.connect = previous.connect;
    globalThis.fetch = previous.fetch;
    restoreCredentials();
    if (previous.secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous.secret;
  });
  async function request(path = "/access", { user = ADMIN, method = "GET", body } = {}) {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${registerTestSession(users, user)}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
  }
  return { request, calls, delivery, sentEmails };
}

for (const [status, use, title, guidance] of [
  [AccessRequestStatus.APPROVED, AccreditationEmailUse.APPROVED, "Credenciamento deferido", "Primeiro acesso"],
  [AccessRequestStatus.REJECTED, AccreditationEmailUse.REJECTED, "Credenciamento indeferido", "um novo pedido"],
]) {
  test(`sends the ${use} email once after the review commits`, async (t) => {
    const { request, delivery, sentEmails } = await fixture(t, { enabledEmail: use });
    const review = { method: "PATCH", body: { status, review_note: "Parecer interno" } };
    assert.equal((await request(`/access/${ID}/review`, review)).status, 200);
    const email = await Promise.race([delivery, setTimeout(4000, null, { ref: false })]);
    assert.ok(email);
    assert.deepEqual([email.to_email, email.title, email.greeting, email.action_url],
      ["association@example.test", title, "Olá, Association.", "https://portal.example.test"]);
    assert.deepEqual(email.details, [{ label: "Protocolo", value: "000001/2026" }]);
    const text = JSON.stringify(email);
    assert.ok(text.includes(guidance));
    assert.doesNotMatch(text, /Parecer interno|52998224725|12ABC34501DE35/);
    assert.equal((await request(`/access/${ID}/review`, review)).status, 409);
    assert.equal(sentEmails.length, 1);
  });
}

test("enabling the approval email alone does not produce a rejection email", async (t) => {
  const { request, sentEmails } = await fixture(t, { enabledEmail: AccreditationEmailUse.APPROVED });
  const response = await request(`/access/${ID}/review`, { method: "PATCH", body: { status: AccessRequestStatus.REJECTED, review_note: "Parecer" } });
  assert.equal(response.status, 200);
  assert.deepEqual(sentEmails, []);
});

test("tutor, ONG and protector cannot list or approve credentials", async (t) => {
  const { request, calls } = await fixture(t);
  for (const role of ["tutor", "ong", "protetor"]) {
    const user = { ...ADMIN, role };
    assert.equal((await request("/access", { user })).status, 403);
    assert.equal((await request(`/access/${ID}/review`, { user, method: "PATCH", body: { status: "APROVADO" } })).status, 403);
  }
  assert.equal(calls.length, 0);
});

test("authorized lists never expose old temporary passwords", async (t) => {
  const { request } = await fixture(t, { status: AccessRequestStatus.APPROVED });
  const response = await request();
  assert.equal(response.status, 200);
  assert.equal(response.body[0].temporary_password, undefined);
  assert.equal(response.body[0].credential, undefined);
  assert.equal(response.body[0].responsibleCpf, "52998224725");
  assert.equal(response.body[0].organizationCnpj, "12ABC34501DE35");
  assert.equal(response.body[0].protocol, "000001/2026");
  assert.doesNotMatch(JSON.stringify(response.body), /legacy-plaintext/);
});

test("global profiles need a municipality and municipal profiles keep their own scope", async (t) => {
  const { request, calls } = await fixture(t);
  const support = { id: USER_ID, role: "suporte" };
  assert.equal((await request("/access", { user: support })).status, 400);
  assert.equal((await request(`/access?municipalityId=${MUNICIPALITY}`, { user: support })).body.length, 1);
  assert.deepEqual((await request(`/access?municipalityId=${OTHER_MUNICIPALITY}`, { user: support })).body, []);
  assert.equal((await request(`/access?municipalityId=${OTHER_MUNICIPALITY}`)).body[0].municipalityId, MUNICIPALITY);
  assert.equal((await request("/access?municipalityId=invalid", { user: support })).status, 400);
  assert.deepEqual(calls.filter(({ sql }) => sql.includes("FROM access_requests")).map(({ values }) => values),
    [[MUNICIPALITY], [OTHER_MUNICIPALITY], [MUNICIPALITY]]);
  assert.equal((await request(`/access/${ID}/review?municipalityId=${OTHER_MUNICIPALITY}`, {
    user: support, method: "PATCH", body: { status: AccessRequestStatus.APPROVED },
  })).status, 404);
});

test("an already rejected accreditation does not resend a notice and the old decision is invalid", async (t) => {
  const { request, calls } = await fixture(t, { status: AccessRequestStatus.REJECTED });
  const listed = await request();
  assert.equal(listed.status, 200);
  assert.equal(listed.body[0].status, AccessRequestStatus.REJECTED);
  assert.ok(calls.every(({ sql }) => !sql.includes("UPDATE access_requests")));

  assert.equal((await request(`/access/${ID}/review`, { method: "PATCH", body: { status: " recusado " } })).status, 400);
  const reviewed = await request(`/access/${ID}/review`, { method: "PATCH", body: { status: AccessRequestStatus.REJECTED } });
  assert.equal(reviewed.status, 409);
  assert.equal(reviewed.body.error, "Credenciamento já analisado");
  assert.equal(calls.some(({ sql }) => sql.includes("UPDATE access_requests")), false);
});

test("an internal user from another municipality cannot see or decide on the submission", async (t) => {
  const { request } = await fixture(t);
  const user = { ...ADMIN, municipalityId: OTHER_MUNICIPALITY };
  assert.deepEqual((await request("/access", { user })).body, []);
  assert.equal((await request(`/access/${ID}/review`, { user, method: "PATCH", body: { status: "APROVADO" } })).status, 404);
});

test("credential approval cannot overwrite an existing identity by e-mail", async (t) => {
  const { request, calls } = await fixture(t, { collision: true });
  const response = await request(`/access/${ID}/review`, { method: "PATCH", body: { status: "APROVADO" } });
  assert.equal(response.status, 409);
  assert.equal(calls.some(({ sql }) => sql.includes("INSERT INTO users") || sql.includes("UPDATE access_requests")), false);
  const lookup = calls.find(({ sql }) => sql.includes("SELECT id FROM users"));
  assert.match(lookup.sql, /FROM tutor_profiles WHERE municipality_id = \$2 AND lower\(email\) = \$1/);
  assert.deepEqual(lookup.values, ["association@example.test", MUNICIPALITY]);
  assert.equal(calls.at(-1).sql, "ROLLBACK");
});

test("approval persists activation and municipal membership without disclosing a password", async (t) => {
  const { request, calls } = await fixture(t);
  const response = await request(`/access/${ID}/review`, { method: "PATCH", body: { status: "APROVADO", municipalityId: OTHER_MUNICIPALITY } });
  assert.equal(response.status, 200);
  assert.equal(response.cache, "no-store");
  assert.equal(response.body.credential, undefined);
  assert.equal(response.body.temporary_password, undefined);
  assert.match(calls.find(({ sql }) => sql.includes("INSERT INTO users")).sql, /accreditation_activation_pending/);
  assert.match(calls.find(({ sql }) => sql.includes("INSERT INTO users")).values[2], /^\$2[aby]\$/);
  const writes = calls.filter(({ sql }) => sql.includes("INSERT INTO config"));
  assert.equal(writes.length, 3);
  const membership = JSON.parse(writes.at(-1).values[2]).users[0];
  assert.deepEqual([membership.accreditationId, membership.sectorId, membership.permissionGroupId], [ID, "setor_credenciamento_ong", "grupo_credenciado"]);
  assert.deepEqual(calls.find(({ sql }) => sql.includes("FOR UPDATE") && sql.includes("access_requests")).values, [ID, MUNICIPALITY]);
  const repeated = await request(`/access/${ID}/review`, { method: "PATCH", body: { status: "APROVADO" } });
  assert.equal(repeated.status, 409);
  assert.equal(repeated.body.credential, undefined);
  assert.equal(calls.filter(({ sql }) => sql.includes("INSERT INTO users")).length, 1);
});

test("an unsuccessful membership write rolls back approval and rejection requires a reason", async (t) => {
  const { request, calls } = await fixture(t, { failMembership: true });
  assert.equal((await request(`/access/${ID}/review`, { method: "PATCH", body: { status: AccessRequestStatus.REJECTED } })).status, 400);
  assert.equal((await request(`/access/${ID}/review`, { method: "PATCH", body: { status: AccessRequestStatus.APPROVED } })).status, 500);
  assert.equal(calls.some(({ sql }) => sql.includes("UPDATE access_requests")), false);
  assert.equal(calls.at(-1).sql, "ROLLBACK");
});

test("two analysts deciding concurrently record a single decision and account", async (t) => {
  const { request, calls } = await fixture(t);
  const responses = await Promise.all([1, 2].map(() => request(`/access/${ID}/review`, {
    method: "PATCH", body: { status: AccessRequestStatus.APPROVED },
  })));
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(calls.filter(({ sql }) => sql.includes("INSERT INTO users")).length, 1);
  assert.equal(calls.filter(({ sql }) => sql.includes("UPDATE access_requests")).length, 1);
});

test("the accreditation page uses municipal scope and returns counts with the requested page size", async (t) => {
  const { request, calls } = await fixture(t);
  const response = await request(`/access/page?page=3&pageSize=50&status=PENDENTE&municipalityId=${OTHER_MUNICIPALITY}`);
  assert.equal(response.status, 200);
  assert.deepEqual([response.body.page, response.body.pageSize, response.body.total], [1, 50, 1]);
  assert.equal(response.body.counts[0].count, 1);
  assert.deepEqual(calls.at(-1).values, [MUNICIPALITY, "", "", ["PENDENTE"], [], [], 3, 50]);
  assert.equal((await request("/access/page?pageSize=123")).status, 400);
});
