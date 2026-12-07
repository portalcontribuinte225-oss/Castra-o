import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { ClinicalRecordPermission } from "../../shared/animal-history-contract.js";
import { SPECIES_CONFIG_KEY } from "../../shared/breed-options-contract.js";
import { MEDICATION_SETTINGS_CONFIG_ITEM, WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceMenu } from "../../shared/config-permission-contract.js";
import { ConcentrationUnit, DosePerKgUnit, DoseUnit, DosageMethod, MEDICATION_SETTINGS_CONFIG_KEY } from "../../shared/medication-settings-contract.js";
import { suggestAttendanceDose } from "../../shared/quick-attendance-contract.js";
import { REQUEST_TYPES_CONFIG_KEY } from "../src/services/request-type-defaults.js";
import { pool } from "../src/db/index.js";
import configRouter from "../src/routes/config.js";
import medicationRouter from "../src/routes/medication-settings.js";
import { TEAMS_CONFIG_KEY } from "../src/services/config-permission.js";
import { validateMedication } from "../src/services/medication-settings/medication-validation.js";
import { quickAttendanceOptions } from "../src/services/procedure-actions/quick-attendance.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";

const CITY = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const species = [{ id: "dog", name: "Canino" }, { id: "cat", name: "Felino" }];
const options = { species };
const rule = (overrides = {}) => ({
  id: randomUUID(), speciesIds: ["dog"], sexes: [], method: DosageMethod.PROPORTIONAL,
  minimumWeightKg: "4", maximumWeightKg: "12", dosePerKg: "0,250", doseUnit: DosePerKgUnit.MASS, ...overrides,
});
const draft = (rules, overrides = {}) => ({ version: null, name: "Amostra de teste", concentration: "2",
  concentrationUnit: ConcentrationUnit.MASS, rules, ...overrides });

test("validates decimal inputs, weight ranges, concentration and fixed volumes", () => {
  const input = rule();
  const normalized = validateMedication(draft([input], { concentration: "01,250" }), options);
  assert.equal(normalized.concentration, "1.25");
  assert.equal(normalized.rules[0].dosePerKg, "0.25");
  for (const patch of [{ minimumWeightKg: "" }, { minimumWeightKg: "-0,5" }, { maximumWeightKg: "0" }, { maximumWeightKg: "3" },
    { dosePerKg: "1e9" }, { doseUnit: DosePerKgUnit.ACTIVITY },
    { doseUnit: "g/kg" }, { speciesIds: ["foreign"] }, { sexes: ["other"] }, { method: DosageMethod.FIXED, volumeMl: "0" }]) {
    assert.throws(() => validateMedication(draft([{ ...input, ...patch }]), options), (error) => Boolean(error.details?.rules[input.id]));
  }
  assert.throws(() => validateMedication(draft([input], { concentration: "" }), options), { status: 400 });
  assert.equal(validateMedication(draft([rule({ doseUnit: DosePerKgUnit.ACTIVITY })], { concentrationUnit: ConcentrationUnit.ACTIVITY }), options)
    .rules[0].doseUnit, DosePerKgUnit.ACTIVITY);
  assert.equal(validateMedication(draft([rule({ doseUnit: DosePerKgUnit.VOLUME })], { concentration: "" }), options)
    .rules[0].doseUnit, DosePerKgUnit.VOLUME);
  assert.equal(validateMedication(draft([rule({ method: DosageMethod.FIXED, volumeMl: "1" })], { concentration: "" }), options).rules[0].volumeMl, "1");
});

test("rejects overlaps at equal specificity and allows the end of one range as the start of another", () => {
  const general = rule();
  const otherSpecies = rule({ speciesIds: ["cat"] });
  const bySex = rule({ sexes: ["Fêmea"] });
  const nextRange = rule({ minimumWeightKg: "12", maximumWeightKg: "25" });
  assert.equal(validateMedication(draft([general, otherSpecies, bySex, nextRange]), options).rules.length, 4);
  const overlap = rule({ minimumWeightKg: "11.999", maximumWeightKg: "25" });
  assert.throws(() => validateMedication(draft([general, overlap]), options), (error) => Boolean(error.details?.rules[overlap.id]));
});

async function fixture(t, savedMedications = []) {
  const secret = process.env.JWT_SECRET;
  const original = { query: pool.query, connect: pool.connect };
  process.env.JWT_SECRET = "medication-settings-tests-only";
  t.after(() => {
    if (secret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secret;
    Object.assign(pool, original);
  });
  const users = new Map();
  const member = (grants, allowedMenuItems, professionalRegistry = "", extra = {}) => {
    const id = randomUUID();
    const token = registerTestSession(users, { id, role: "analista", municipalityId: CITY, professionalRegistry });
    groups.push({ id, name: id, allowedMenuItems, allowedConfigItems: grants, ...extra });
    staff.push({ id, permissionGroupId: id });
    return { id, token };
  };
  const groups = [];
  const staff = [];
  const editor = member([MEDICATION_SETTINGS_CONFIG_ITEM], [WorkspaceMenu.SETTINGS], "CRMV TESTE");
  const clinician = member([MEDICATION_SETTINGS_CONFIG_ITEM, ClinicalRecordPermission.WRITE], [WorkspaceMenu.SETTINGS, ClinicalRecordPermission.READ], "CRMV TESTE");
  const approvalOnly = { [WORKSPACE_ACTION_FIELD]: [WorkspaceAction.APPROVE_DOSAGES] };
  const noRegistry = member([MEDICATION_SETTINGS_CONFIG_ITEM], [WorkspaceMenu.SETTINGS], "", approvalOnly);
  const denied = member([MEDICATION_SETTINGS_CONFIG_ITEM], [], "", approvalOnly);
  const tutor = registerTestSession(users, { id: randomUUID(), role: "tutor", municipalityId: CITY });
  const lookup = (city, key) => `${city}:${key}`;
  const config = new Map([
    [lookup(CITY, TEAMS_CONFIG_KEY), { users: staff }],
    [lookup(CITY, "permission_groups"), groups],
    [lookup(CITY, SPECIES_CONFIG_KEY), species],
    [lookup(CITY, MEDICATION_SETTINGS_CONFIG_KEY), savedMedications],
    [lookup(CITY, REQUEST_TYPES_CONFIG_KEY), [{ id: "visit", name: "Procedimento de teste" }]],
    [lookup(OTHER, SPECIES_CONFIG_KEY), [{ id: "foreign", name: "Outra espécie" }]],
  ]);
  const audit = [];
  let failAudit = false;
  const query = async (sql, values, tx) => {
    const session = resolveTestSession(sql, values, users);
    if (session) return session;
    if (sql.includes("SELECT value FROM config")) {
      if (sql.includes("FOR UPDATE")) assert.ok(tx.locked);
      const value = config.get(lookup(values[1], values[0]));
      return { rows: value === undefined ? [] : [{ value: structuredClone(value) }] };
    }
    if (sql === "BEGIN" || sql === "ROLLBACK") return { rows: [] };
    if (sql.includes("pg_advisory_xact_lock")) {
      assert.equal(values[0], `config-values:${MEDICATION_SETTINGS_CONFIG_KEY}:${CITY}`);
      tx.locked = true;
    } else if (sql.includes("INSERT INTO config")) {
      assert.ok(tx.locked);
      tx.pending = [lookup(values[1], values[0]), JSON.parse(values[2], (_, value) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)))
          : value)];
    } else if (sql.includes("INSERT INTO audit_logs")) {
      if (failAudit) throw new Error("Simulated audit failure");
      tx.entry = values;
    } else if (sql === "COMMIT") {
      if (tx.pending) config.set(...tx.pending);
      if (tx.entry) audit.push(tx.entry);
    } else assert.fail(`Unexpected query: ${sql}`);
    return { rows: [] };
  };
  pool.query = query;
  pool.connect = async () => {
    const tx = {};
    return { query: (sql, values) => query(sql, values, tx), release() {} };
  };
  const app = express();
  app.use(express.json());
  app.use("/medications", medicationRouter);
  app.use("/config", configRouter);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const access = (method, suffix, token, payload) => fetch(
    `http://127.0.0.1:${server.address().port}${suffix}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    },
  );
  return { access, audit, editor, clinician, noRegistry, denied, tutor, groups, failAudit: () => { failAudit = true; } };
}

test("saving dosages is authorized, versioned and audited for the caller's municipality", async (t) => {
  const { access, editor, clinician, denied, tutor, noRegistry, audit, failAudit } = await fixture(t);
  assert.equal((await access("GET", "/medications")).status, 401);
  for (const token of [denied.token, tutor]) assert.equal((await access("GET", "/medications", token)).status, 403);
  const catalog = await (await access("GET", `/medications?municipalityId=${OTHER}`, editor.token)).json();
  assert.deepEqual(catalog.species, species);
  assert.equal(catalog.canEditDosages, false);
  assert.equal((await (await access("GET", "/medications", noRegistry.token)).json()).canEditDosages, true);

  const path = `/medications/${randomUUID()}`;
  assert.equal((await access("PUT", path, editor.token, draft([rule()]))).status, 403);
  assert.equal((await access("PUT", path, clinician.token, draft([rule()], { procedureIds: ["outside"] }))).status, 400);
  const first = rule({ minimumWeightKg: "0,00" });
  const response = await access("PUT", `${path}?municipalityId=${OTHER}`, clinician.token, draft([first], { procedureIds: ["visit"], anesthesia: true }));
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.version, 1);
  assert.equal(saved.rules[0].minimumWeightKg, "0");
  assert.equal(Object.hasOwn(saved, "anesthesia"), false);
  assert.equal(audit[0][2], CITY);
  assert.deepEqual(JSON.parse(audit[0][6]).configuration.rules, saved.rules);
  assert.deepEqual((await quickAttendanceOptions(CITY, pool)).medications[0].rules, saved.rules);
  assert.equal((await access("POST", `${path}/approval`, clinician.token, { version: 1, ruleIds: [first.id] })).status, 404);
  assert.equal((await access("PUT", path, clinician.token, { ...saved, version: null })).status, 409);

  const update = { ...saved, rules: [{ ...saved.rules[0], method: DosageMethod.FIXED, volumeMl: "1,5" }] };
  const updatedResponse = await access("PUT", path, noRegistry.token, update);
  assert.equal(updatedResponse.status, 200);
  const updated = await updatedResponse.json();
  assert.equal(updated.version, 2);
  assert.equal(updated.rules[0].volumeMl, "1.5");
  assert.equal((await access("PUT", path, clinician.token, saved)).status, 409);
  failAudit();
  assert.equal((await access("PUT", path, clinician.token, { ...updated, name: "Sem auditoria" })).status, 500);
  const after = await (await access("GET", "/medications", clinician.token)).json();
  assert.deepEqual(after.medications[0], updated);
  assert.equal((await access("GET", `/config/${encodeURIComponent(MEDICATION_SETTINGS_CONFIG_KEY)}?municipalityId=${CITY}`)).status, 404);
});

test("old dosage is shown for review and remains outside the calculator until saved with an explicit range", async (t) => {
  const id = randomUUID();
  const old = { id: randomUUID(), speciesIds: ["dog"], sexes: [], unit: DoseUnit.VOLUME, referenceQuantity: "1", referenceWeightKg: "20",
    approval: { userId: randomUUID() } };
  const { dosePerKg, doseUnit: _doseUnit, ...previous } = rule();
  const configured = { ...previous, doseMgKg: dosePerKg, maximumVolumeMl: "0.3" };
  const { access, clinician } = await fixture(t, [
    { ...draft([old]), id, version: 1 },
    { ...draft([configured]), id: randomUUID(), version: 1 },
  ]);
  const path = `/medications/${id}`;
  const catalog = await (await access("GET", "/medications", clinician.token)).json();
  const editable = catalog.medications[0];
  assert.equal(editable.rules[0].priorDose, "1 mL para 20 kg");
  assert.equal(editable.rules[0].scopeReviewRequired, true);
  assert.equal(Object.hasOwn(catalog.medications[1].rules[0], "maximumVolumeMl"), false);
  assert.equal(catalog.medications[1].rules[0].maximumWeightKg, "12.001");
  const activeOptions = await quickAttendanceOptions(CITY, pool);
  assert.equal(suggestAttendanceDose(activeOptions.medications[1], { species: "dog", sex: "Macho" }, "12", activeOptions)?.quantity, "1.5");
  assert.equal(suggestAttendanceDose(activeOptions.medications[1], { species: "dog", sex: "Macho" }, "12.001", activeOptions), null);
  assert.deepEqual((await quickAttendanceOptions(CITY, pool)).medications[0].rules, []);
  assert.equal((await access("PUT", path, clinician.token, editable)).status, 400);
  const update = { ...editable, rules: [rule({ id: old.id, method: DosageMethod.FIXED, volumeMl: "1" })] };
  assert.equal((await access("PUT", path, clinician.token, update)).status, 200);
  const active = (await quickAttendanceOptions(CITY, pool)).medications[0].rules[0];
  assert.equal(active.id, old.id);
  assert.equal(active.minimumWeightKg, "4");
});
