import test from "node:test";
import { AttendanceNotice as N, defaultInactivity, defaultNotice, WARNING_TEMPLATE_USE } from "../../shared/attendance-automation-contract.js";
import { defaultHours } from "../../shared/attendance-hours-contract.js";
import assert from "node:assert/strict";
import express from "express";
import attendanceSettingsRoutes from "../src/routes/attendance-settings.js";
import { pool } from "../src/db/index.js";
import { readTags } from "../src/services/whatsapp-attendance/attendance-actions.js";
import {
  ATTENDANCE_MENU_MAX_OPTIONS, ATTENDANCE_SETTINGS_CONFIG_KEY, AttendanceMenuFixedOption as Fixed, DEFAULT_ATTENDANCE_MENU, readAttendanceMenu,
  validateAttendanceMenu,
} from "../../shared/attendance-settings-contract.js";
import { ATTENDANCE_SETTINGS_CONFIG_ITEM } from "../../shared/config-permission-contract.js";
import { AttendancePermission } from "../../shared/whatsapp-attendance-contract.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { fakeEmailDatabase } from "./fixtures/email-config-db.js";
import { permissionGroup } from "./fixtures/permission-groups.js";

const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ADMIN = { id: "aaaaaaaa-0000-4000-8000-000000000001", role: "admin_municipal", municipalityId: MUNICIPALITY };
const OTHER_ADMIN = { id: "aaaaaaaa-0000-4000-8000-000000000002", role: "admin_municipal", municipalityId: OTHER };
const MASTER = { id: "aaaaaaaa-0000-4000-8000-000000000004", role: "master" };
const ANALYST = { id: "aaaaaaaa-0000-4000-8000-000000000005", role: "analista", municipalityId: MUNICIPALITY };
const AGENT = { id: "aaaaaaaa-0000-4000-8000-000000000006", role: "analista", municipalityId: MUNICIPALITY };
const TUTOR = { id: "aaaaaaaa-0000-4000-8000-000000000007", role: "tutor", municipalityId: MUNICIPALITY };
const clientFetch = globalThis.fetch;

const option = (id, name, sectorId = null) => ({ id, name, sectorId });
const menuWith = (...middle) => [DEFAULT_ATTENDANCE_MENU[0], ...middle, DEFAULT_ATTENDANCE_MENU.at(-1)];

// The municipality has a desk sector (attended by the agent), an empty sector and a sector turned off. The analyst's group opens the
// service desk settings; the agent's group only takes attendances.
function municipalityConfigs() {
  return {
    [`castragestao:teams:${MUNICIPALITY}`]: {
      sectors: [{ id: "desk", name: "Balcão" }, { id: "empty", name: "Vazio" }, { id: "old", name: "Antigo", active: false }],
      users: [
        { id: ANALYST.id, name: "Analista", permissionGroupId: "settings" },
        { id: AGENT.id, name: "Agente", permissionGroupId: "agents", sectorIds: ["desk"] },
      ],
    },
    [`permission_groups:${MUNICIPALITY}`]: [
      permissionGroup("settings", [ATTENDANCE_SETTINGS_CONFIG_ITEM]),
      permissionGroup("agents", [], { allowedAttendanceItems: [AttendancePermission.ACCESS, AttendancePermission.ASSIGN] }),
    ],
  };
}

async function fixture(t, configs = municipalityConfigs()) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET };
  process.env.JWT_SECRET = "attendance-settings-tests-only";
  const database = fakeEmailDatabase({ configs });
  const users = new Map();
  const query = async (sql, values = []) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    // The people of the team who may take attendances must be active accounts of the municipality.
    if (sql.startsWith("SELECT id FROM users WHERE id = ANY")) return { rows: values[0].map((id) => ({ id })) };
    if (sql.includes("UPDATE whatsapp_attendances SET next_wait_check")) return { rows: [] };
    return database.query(sql, values);
  };
  pool.query = query;
  pool.connect = async () => ({ query, release() {} });
  const app = express();
  app.use(express.json());
  app.use("/attendance-settings", attendanceSettingsRoutes);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query;
    pool.connect = previous.connect;
    if (previous.secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous.secret;
  });
  async function request(path, { user, method = "GET", body } = {}) {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${registerTestSession(users, user)}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
  }
  return { request, database };
}

test("desk settings keep other sections, respect the municipality and share one warning switch", async (t) => {
  const { request } = await fixture(t);
  const put = (section, body, user = ANALYST) => request(`/attendance-settings/${section}?municipalityId=${OTHER}`, { user, body, method: "PUT" });
  const hours = { ...defaultHours(), enabled: true, allowQueueOutsideHours: false };
  const welcome = { ...defaultNotice(N.WELCOME), key: N.WELCOME, text: "Olá {{nome}}!" };
  const timeout = { ...defaultInactivity, enabled: true, warn: true, notify: true };
  assert.equal((await put("hours", hours, AGENT)).status, 403);
  assert.equal((await put("hours", hours)).status, 200);
  assert.equal((await put("messages", welcome)).status, 200);
  assert.equal((await put("inactivity", timeout)).status, 200);
  assert.equal((await put("messages", { key: N.WARNING, ...defaultNotice(N.WARNING), enabled: false })).status, 200);
  const read = (user) => request("/attendance-settings", { user }).then((r) => r.body);
  const first = await read(ANALYST);
  assert.deepEqual(first.hours, hours);
  assert.equal(first.inactivity.enabled, true);
  assert.equal(first.messages[N.WARNING].enabled, false);
  assert.equal(first.messages[N.WELCOME].text, welcome.text);
  assert.equal((await put("inactivity", timeout)).body.messages[N.WARNING].enabled, true);
  const second = await read(OTHER_ADMIN);
  assert.equal(second.inactivity.enabled, false);
  assert.deepEqual(second.hours, defaultHours());
  assert.equal(Object.keys(second.messages).length, 12);
  assert.equal((await put("inactivity", { ...timeout, warningMinutes: 240 })).status, 400);
  assert.equal((await put("hours", { ...hours, weekdays: [] })).status, 400);
  assert.equal((await put("messages", { ...welcome, text: "{{protocolo}}" })).status, 400);
  assert.equal((await put("messages", { ...welcome, template: WARNING_TEMPLATE_USE })).status, 400);
  assert.equal((await put("messages", { ...welcome, key: N.WARNING, template: WARNING_TEMPLATE_USE })).status, 400);
});

test("a municipality that never changed its menu gets the default one, with the two fixed options", () => {
  assert.deepEqual(readAttendanceMenu(undefined).map(({ id }) => id), [Fixed.PROCEDURES, "castration", "adoption", Fixed.ATTENDANT]);
  assert.deepEqual(readAttendanceMenu({ menu: "broken" }), DEFAULT_ATTENDANCE_MENU);
  assert.deepEqual(readAttendanceMenu({ menu: menuWith(option("vet", "Clínica", "desk")) }).map(({ name }) => name), [
    "Solicitar procedimento", "Clínica", "Falar com atendente",
  ]);
});

test("the menu keeps both fixed options, the way to a person last, up to ten options with unique names of up to 24 characters", () => {
  const sectors = { activeSectorIds: new Set(["desk"]) };
  assert.deepEqual(validateAttendanceMenu(menuWith(option("vet", "  Clínica  ", "desk")), sectors).menu[1], option("vet", "Clínica", "desk"));
  assert.match(validateAttendanceMenu([DEFAULT_ATTENDANCE_MENU.at(-1), option("vet", "Clínica")]).error, /fixas/);
  assert.match(validateAttendanceMenu([DEFAULT_ATTENDANCE_MENU.at(-1), DEFAULT_ATTENDANCE_MENU[0]]).error, /por último/);
  const many = Array.from({ length: ATTENDANCE_MENU_MAX_OPTIONS - 1 }, (_, index) => option(`o${index}`, `Opção ${index}`));
  assert.match(validateAttendanceMenu(menuWith(...many)).error, /até 10/);
  assert.match(validateAttendanceMenu(menuWith(option("a", "Castração"), option("b", " castração "))).error, /Já existe/);
  assert.match(validateAttendanceMenu(menuWith(option("a", "x".repeat(25)))).error, /24 caracteres/);
  assert.match(validateAttendanceMenu(menuWith(option("a", "   "))).error, /nome/);
  assert.match(validateAttendanceMenu(menuWith(option("a b", "Clínica"))).error, /inválida/);
  assert.match(validateAttendanceMenu(menuWith(option("a", "Clínica"), option("a", "Outra"))).error, /inválida/);
  assert.match(validateAttendanceMenu(menuWith(option("a", "Clínica", "old")), sectors).error, /setor ativo/);
  assert.equal(validateAttendanceMenu(menuWith(option("a", "Clínica", "old"))).error, undefined, "reading a stored menu skips the sectors");
  const fixedWithSector = [{ ...DEFAULT_ATTENDANCE_MENU[0], sectorId: "desk" }, { ...DEFAULT_ATTENDANCE_MENU.at(-1), sectorId: "desk" }];
  assert.deepEqual(validateAttendanceMenu(fixedWithSector, sectors).menu.map(({ sectorId }) => sectorId), [null, null]);
});

test("the settings need a session and the permission item; the manager without a group and the platform pass", async (t) => {
  const { request, database } = await fixture(t);
  assert.equal((await request("/attendance-settings")).status, 401);
  for (const user of [TUTOR, AGENT]) {
    assert.equal((await request("/attendance-settings", { user })).status, 403, user.role);
    assert.equal((await request("/attendance-settings/menu", { user, method: "PUT", body: { menu: DEFAULT_ATTENDANCE_MENU } })).status, 403);
  }
  for (const user of [ANALYST, ADMIN]) assert.equal((await request("/attendance-settings", { user })).status, 200, user.role);
  assert.equal((await request("/attendance-settings", { user: MASTER })).status, 400, "the platform chooses the municipality");
  const answer = await request(`/attendance-settings?municipalityId=${MUNICIPALITY}`, { user: MASTER });
  assert.equal(answer.status, 200);
  assert.equal(answer.cacheControl, "no-store");
  assert.deepEqual(answer.body.menu, DEFAULT_ATTENDANCE_MENU);
  assert.deepEqual(answer.body.sectors, [
    { id: "desk", name: "Balcão", color: null, attendants: 1 }, { id: "empty", name: "Vazio", color: null, attendants: 0 },
  ]);
  assert.equal(database.store.has(`${ATTENDANCE_SETTINGS_CONFIG_KEY}:${MUNICIPALITY}`), false, "reading never writes");
});

test("saving the menu gives new options an id, checks the sectors and keeps every municipality apart", async (t) => {
  const { request, database } = await fixture(t);
  const menu = menuWith(option("", "Clínica", "desk"), option("castration", "Castração"));
  const saved = await request(`/attendance-settings/menu?municipalityId=${OTHER}`, { user: ANALYST, method: "PUT", body: { menu } });
  assert.equal(saved.status, 200);
  const [, clinic, castration] = saved.body.menu;
  assert.match(clinic.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual([clinic.name, clinic.sectorId, castration.id], ["Clínica", "desk", "castration"]);
  assert.deepEqual(database.store.get(`${ATTENDANCE_SETTINGS_CONFIG_KEY}:${MUNICIPALITY}`), { menu: saved.body.menu }, "a staff user saves their own municipality");
  assert.equal(database.store.has(`${ATTENDANCE_SETTINGS_CONFIG_KEY}:${OTHER}`), false);
  assert.deepEqual(database.audits.map(({ action, entityId, municipalityId }) => [action, entityId, municipalityId]), [["CONFIG_UPDATE", ATTENDANCE_SETTINGS_CONFIG_KEY, MUNICIPALITY]]);
  assert.deepEqual((await request("/attendance-settings", { user: OTHER_ADMIN })).body.menu, DEFAULT_ATTENDANCE_MENU);

  for (const [body, pattern] of [
    [{ menu: menuWith(option("vet", "Clínica", "old")) }, /setor ativo/],
    [{ menu: menuWith(option("vet", "Clínica", "missing")) }, /setor ativo/],
    [{ menu: [DEFAULT_ATTENDANCE_MENU.at(-1)] }, /opções do menu/],
    [{}, /opções do menu/],
  ]) {
    const refused = await request("/attendance-settings/menu", { user: ADMIN, method: "PUT", body });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, pattern);
  }
  assert.deepEqual(database.store.get(`${ATTENDANCE_SETTINGS_CONFIG_KEY}:${MUNICIPALITY}`), { menu: saved.body.menu }, "a refused menu changes nothing");
});

test("the tags of an attendance are a list of names, each once, up to ten", () => {
  assert.deepEqual(readTags({ tags: [" Castração ", "castração", "Adoção", ""] }), { tags: ["castração", "Adoção"] });
  assert.match(readTags({ tags: "Castração" }).error, /etiquetas/);
  assert.match(readTags({ tags: ["Castração", 5] }).error, /etiquetas/);
  assert.match(readTags({ tags: ["x".repeat(25)] }).error, /opções do menu/);
  assert.match(readTags({ tags: Array.from({ length: 11 }, (_, index) => `Etiqueta ${index}`) }).error, /até 10/);
});
