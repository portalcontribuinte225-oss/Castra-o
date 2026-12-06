import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { ClinicalRecordPermission } from "../../shared/animal-history-contract.js";
import { SPECIES_CONFIG_KEY } from "../../shared/breed-options-contract.js";
import { MEDICATION_SETTINGS_CONFIG_ITEM, WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceMenu } from "../../shared/config-permission-contract.js";
import { DoseUnit, DosageMethod, MEDICATION_SETTINGS_CONFIG_KEY } from "../../shared/medication-settings-contract.js";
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
  id: randomUUID(), speciesIds: ["dog"], sexes: [],
  referenceQuantity: "0,250", unit: DoseUnit.MASS, referenceWeightKg: "1", ...overrides,
});
const draft = (rules, overrides = {}) => ({ version: null, name: "Amostra de teste", rules, ...overrides });

test("validates decimals, coherent limit units and the municipality's reference catalogs", () => {
  const input = rule();
  const normalized = validateMedication(draft([input], {
    concentration: "01,250", limits: { minimum: "0,0100", maximum: "10.00", unit: DoseUnit.VOLUME },
  }), options);
  assert.equal(normalized.concentration, "1.25");
  assert.equal(normalized.rules[0].referenceQuantity, "0.25");
  assert.deepEqual(normalized.limits, { minimum: "0.01", maximum: "10", unit: DoseUnit.VOLUME });
  for (const overrides of [{ referenceWeightKg: "0" }, { referenceQuantity: "1e9" }, { unit: "L" },
    { speciesIds: ["foreign"] }, { speciesIds: ["cat"], breedIds: ["poodle"] }, { sexes: ["other"] }]) {
    assert.throws(() => validateMedication(draft([{ ...input, ...overrides }]), options), (error) => (
      error.status === 400 && Boolean(error.details.rules[input.id])
    ));
  }
  assert.throws(() => validateMedication(draft([input], {
    limits: { minimum: "10", maximum: "2", unit: DoseUnit.MASS },
  }), options), (error) => Boolean(error.details.fields.limits));
  assert.throws(() => validateMedication(draft([input], {
    limits: { maximum: "2", unit: DoseUnit.VOLUME },
  }), options), (error) => Boolean(error.details.rules[input.id]));
});

test("checks overlap at equal specificity by species and sex", () => {
  const general = rule();
  const bySexOfOtherSpecies = rule({ speciesIds: ["cat"], sexes: ["Fêmea"] });
  const bySex = rule({ sexes: ["Fêmea"] });
  assert.equal(validateMedication(draft([general, bySexOfOtherSpecies, bySex]), options).rules.length, 3);
  const overlap = rule({ speciesIds: ["cat", "dog"], sexes: ["Fêmea"] });
  assert.throws(() => validateMedication(draft([general, overlap, bySex]), options), (error) => (
    error.status === 400 && Boolean(error.details.rules[overlap.id]) && Boolean(error.details.rules[bySex.id])
    && !error.details.rules[general.id]
  ));
  assert.throws(() => validateMedication(draft([general, rule()]), options), { status: 400 });
  assert.throws(() => validateMedication(draft([general, rule({ sexes: ["Macho", "Fêmea"] })]), options), { status: 400 });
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

test("dosage approval requires settings and medications, accepts legacy grants and can be delegated without clinical access or CRMV", async (t) => {
  const { access, editor, clinician, denied, tutor, noRegistry, audit } = await fixture(t);
  assert.equal((await access("GET", "/medications")).status, 401);
  for (const token of [denied.token, tutor]) assert.equal((await access("GET", "/medications", token)).status, 403);
  const catalog = await (await access("GET", `/medications?municipalityId=${OTHER}`, editor.token)).json();
  assert.deepEqual(catalog.species, species);
  assert.equal(catalog.canApprove, false);
  const clinicalCatalog = await (await access("GET", "/medications", noRegistry.token)).json();
  assert.equal(clinicalCatalog.canApprove, true);
  const path = `/medications/${randomUUID()}`;
  assert.equal((await access("PUT", path, editor.token, draft([rule({ speciesIds: ["foreign"] })]))).status, 400);
  const inputRule = rule({ approval: { userId: "untrusted" } });
  const secondRule = rule({ sexes: ["Fêmea"] });
  const response = await access("PUT", `${path}?municipalityId=${OTHER}`, editor.token, draft([inputRule, secondRule]));
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.rules[0].approval, null);
  const approve = { version: saved.version, ruleIds: [inputRule.id], registry: "UNTRUSTED" };
  assert.equal((await access("POST", `${path}/approval`, editor.token, approve)).status, 403);
  assert.equal((await access("POST", `${path}/approval`, denied.token, approve)).status, 403);
  const approvedResponse = await access("POST", `${path}/approval`, clinician.token, approve);
  assert.equal(approvedResponse.status, 200);
  const approved = await approvedResponse.json();
  assert.equal(approved.rules[0].approval.userId, clinician.id);
  assert.equal(approved.rules[0].approval.registry, "CRMV TESTE");
  assert.ok(Number.isFinite(Date.parse(approved.rules[0].approval.at)));
  assert.equal(audit[1][2], CITY);
  assert.deepEqual(JSON.parse(audit[1][6]), { operation: "approve", ruleIds: [inputRule.id], version: 2 });
  const secondResponse = await access("POST", `${path}/approval`, noRegistry.token, {
    version: approved.version, ruleIds: [secondRule.id], registry: "UNTRUSTED",
  });
  assert.equal(secondResponse.status, 200);
  const secondApproval = (await secondResponse.json()).rules[1].approval;
  assert.equal(secondApproval.userId, noRegistry.id);
  assert.equal(Object.hasOwn(secondApproval, "registry"), false);
  assert.ok(Number.isFinite(Date.parse(secondApproval.at)));
  assert.equal((await access("GET", `/config/${encodeURIComponent(MEDICATION_SETTINGS_CONFIG_KEY)}?municipalityId=${CITY}`)).status, 404);
});

test("keeps approval through equivalent edits, reopens changed rules and detects stale saves and approvals", async (t) => {
  const { access, clinician, failAudit, audit } = await fixture(t);
  const path = `/medications/${randomUUID()}`;
  const defaults = [rule(), rule({ sexes: ["Fêmea"] })];
  const apply = async (method, suffix, body) => {
    const response = await access(method, path + suffix, clinician.token, body);
    assert.equal(response.status, 200);
    return response.json();
  };
  const created = await apply("PUT", "", draft(defaults));
  const versioned = await apply("POST", "/approval", { version: created.version, ruleIds: defaults.map(({ id }) => id) });
  const edited = await apply("PUT", "", { ...versioned, name: "Ficha renomeada", rules: defaults });
  assert.deepEqual(edited.rules.map(({ approval }) => approval), versioned.rules.map(({ approval }) => approval));

  const staleSave = await access("PUT", path, clinician.token, versioned);
  assert.equal(staleSave.status, 409);
  const staleApproval = await access("POST", `${path}/approval`, clinician.token, { version: versioned.version, ruleIds: [defaults[0].id] });
  assert.equal(staleApproval.status, 409);

  const updated = await apply("PUT", "", { ...edited, rules: [edited.rules[0], { ...edited.rules[1], referenceQuantity: "0,5" }] });
  assert.ok(updated.rules[0].approval);
  assert.equal(updated.rules[1].approval, null);
  const reopened = await apply("PUT", "", { ...updated, concentration: "2" });
  assert.ok(reopened.rules.every(({ approval }) => approval === null));

  failAudit();
  assert.equal((await access("PUT", path, clinician.token, { ...reopened, name: "Mudança sem auditoria" })).status, 500);
  const catalog = await (await access("GET", "/medications", clinician.token)).json();
  assert.deepEqual(catalog.medications[0], reopened);
  assert.equal(audit.length, 5);
});

test("retires breed-restricted approvals until the rule is saved and approved under the current scope", async (t) => {
  const id = randomUUID();
  const approval = { userId: randomUUID(), at: new Date().toISOString() };
  const general = rule({ referenceQuantity: "0.25", approval });
  const legacy = rule({ referenceQuantity: "0.25", sexes: ["Fêmea"], breedIds: ["poodle"], approval });
  const savedMedication = { ...draft([general, legacy]), id, version: 1, concentration: "",
    limits: { minimum: "", maximum: "", unit: DoseUnit.MASS } };
  const { access, clinician } = await fixture(t, [savedMedication]);
  const path = `/medications/${id}`;
  const catalog = await (await access("GET", "/medications", clinician.token)).json();
  const editable = catalog.medications[0];
  assert.equal(Object.hasOwn(catalog, "breeds"), false);
  assert.deepEqual(editable.rules[0].approval, approval);
  assert.equal(editable.rules[1].approval, null);
  assert.equal(editable.rules[1].scopeReviewRequired, true);
  assert.equal(Object.hasOwn(editable.rules[1], "breedIds"), false);
  assert.deepEqual((await quickAttendanceOptions(CITY, pool)).medications[0].rules.map(({ id }) => id), [general.id]);
  assert.equal((await access("POST", `${path}/approval`, clinician.token, { version: 1, ruleIds: [legacy.id] })).status, 400);

  const savedResponse = await access("PUT", path, clinician.token, editable);
  assert.equal(savedResponse.status, 200);
  const updated = await savedResponse.json();
  assert.deepEqual(updated.rules[0].approval, approval);
  assert.equal(updated.rules[1].approval, null);
  assert.equal(Object.hasOwn(updated.rules[1], "scopeReviewRequired"), false);
  assert.equal((await access("POST", `${path}/approval`, clinician.token, { version: updated.version, ruleIds: [legacy.id] })).status, 200);
  assert.deepEqual((await quickAttendanceOptions(CITY, pool)).medications[0].rules.map(({ id }) => id), [general.id, legacy.id]);
});

test("validates procedure links, preserves legacy rules, and reopens approvals after changing routine links or method", async (t) => {
  const { access, clinician } = await fixture(t);
  const path = `/medications/${randomUUID()}`;
  const first = rule();
  const send = async (method, suffix, payload) => {
    const response = await access(method, path + suffix, clinician.token, payload);
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await access("PUT", path, clinician.token, draft([first], { procedureIds: ["outside"] }))).status, 400);
  const saved = await send("PUT", "", draft([first]));
  assert.equal(saved.rules[0].method, DosageMethod.PROPORTIONAL);
  const approved = await send("POST", "/approval", { version: saved.version, ruleIds: [first.id] });
  const linked = await send("PUT", "", { ...approved, procedureIds: ["visit"] });
  assert.deepEqual(linked.procedureIds, ["visit"]);
  assert.equal(linked.rules[0].approval, null);
  const reapproved = await send("POST", "/approval", { version: linked.version, ruleIds: [first.id] });
  const fixed = await send("PUT", "", { ...reapproved, rules: [{ ...first, method: DosageMethod.FIXED, referenceWeightKg: "" }] });
  assert.equal(fixed.rules[0].method, DosageMethod.FIXED);
  assert.equal(fixed.rules[0].referenceWeightKg, "");
  assert.equal(fixed.rules[0].approval, null);
});
