import test from "node:test";
import assert from "node:assert/strict";
import { buildMunicipalityDefaultConfigs } from "../src/municipalityDefaults.js";
import {
  defaultMunicipalityNeighborhoods, defaultMunicipalityDocuments, defaultMunicipalityRequestTypes, defaultMunicipalitySchedules,
  readDefaultMunicipalityData,
} from "../src/services/default-municipality-catalog.js";
import { scheduleDate, scheduleRuleOccurrences } from "../../shared/schedule-contract.js";
import { allocateScheduleAvailability } from "./fixtures/schedule-availability.js";
import { initializeDatabase } from "../src/db/startup.js";

test("the municipality catalog keeps two optional documents and the four approved request types", () => {
  const defaults = buildMunicipalityDefaultConfigs({ id: "city" });
  const documents = defaultMunicipalityDocuments(defaults);
  const types = defaultMunicipalityRequestTypes(defaults, ["breed"], documents);
  assert.deepEqual(types.map(({ name }) => name), ["Castração", "Vacinação antirrábica", "Remoção de tumor", "Esterilização de animal de rua"]);
  for (const type of types) {
    assert.deepEqual(type.breedIds, ["breed"]);
    assert.equal(type.documents.length, 2);
    assert.ok(type.documents.every(({ required }) => required === false));
  }
});

test("the bundled data contains images and unique neighborhoods without postal codes", async () => {
  const { names, crest, departmentLogo } = await readDefaultMunicipalityData();
  const copies = defaultMunicipalityNeighborhoods(names, "destination");
  assert.match(crest, /^data:image\/jpeg;base64,\/9j\//);
  assert.match(departmentLogo, /^data:image\/png;base64,iVBORw0KGgo/);
  assert.equal(copies.length, 42);
  assert.equal(new Set(copies.map(({ id }) => id)).size, copies.length);
  assert.ok(copies.every((item) => item.municipalityId === "destination" && !Object.hasOwn(item, "cep")));
});

test("Buscão offers 50 places over five Friday time ranges with the CEP on each location", () => {
  const neighborhoods = [{ name: "Centro" }, { name: "Vila Nova" }, { name: "Outro município", municipalityId: "other" }];
  const [standard, campaign] = defaultMunicipalitySchedules(neighborhoods, "default");
  assert.deepEqual(defaultMunicipalitySchedules(neighborhoods, "default")[1], campaign);
  const standardDays = scheduleRuleOccurrences(standard);
  const days = scheduleRuleOccurrences(campaign);
  assert.equal(days.length, 53);
  assert.equal(days[0].date, "01/01/2027");
  assert.equal(days.at(-1).date, "31/12/2027");
  assert.ok(standardDays.every(({ date }) => !days.some((day) => day.date === date)));
  for (const day of days) {
    assert.equal(new Date(`${scheduleDate(day.date)}T00:00:00Z`).getUTCDay(), 5);
    assert.deepEqual(day.slots.map(({ time, endTime, vacancies }) => [time, endTime, vacancies]), [
      ["08:00", "10:00", 10], ["10:00", "12:00", 10], ["12:00", "14:00", 10], ["14:00", "16:00", 10], ["16:00", "18:00", 10],
    ]);
    assert.equal(day.vacancies, 50);
    assert.ok(["Centro", "Vila Nova"].includes(day.locationName));
    assert.equal(day.locationCep, "88820001");
    assert.equal(day.locationAddress, `Local de demonstração · ${day.locationName}`);
  }
  assert.equal(allocateScheduleAvailability(days, [])[0].slots.at(-1).endTime, "18:00");
});

function mockStartupDatabase({ occupied = false } = {}) {
  const configs = new Map();
  const schedules = new Map();
  const city = { id: "11111111-1111-4111-8111-111111111111", name: "Padrão", state: "SC" };
  let seeded = occupied;
  let manager;
  let migrated = false;
  let checks = 0;
  let snapshot;
  let failScheduleWrite = false;
  const client = {
    async query(sql, values = []) {
      if (sql === "BEGIN") {
        snapshot = structuredClone({ configs, schedules, seeded, manager });
        return { rows: [] };
      }
      if (sql === "ROLLBACK") {
        configs.clear();
        for (const [key, value] of snapshot.configs) configs.set(key, value);
        schedules.clear();
        for (const [key, value] of snapshot.schedules) schedules.set(key, value);
        ({ seeded, manager } = snapshot);
        return { rows: [] };
      }
      if (sql === "COMMIT" || sql.includes("pg_advisory_xact_lock") || sql.includes("INSERT INTO audit_logs")) return { rows: [] };
      if (sql.includes("AS empty")) {
        checks++;
        assert.deepEqual(values, ["master"]);
        return { rows: [{ empty: !seeded }] };
      }
      if (sql.includes("INSERT INTO municipalities")) {
        assert.equal(values[0], "padrao");
        assert.equal(seeded, false);
        seeded = true;
        return { rows: [city] };
      }
      if (sql.includes("INSERT INTO users")) {
        manager = { id: "manager", name: values[0], email: values[1], role: values[3], municipality_id: values[4] };
        return { rows: [manager] };
      }
      if (sql.includes("FROM config")) {
        assert.equal(values[1], values[0].endsWith("initialized") ? null : city.id);
        return { rows: configs.has(values[0]) ? [{ value: configs.get(values[0]) }] : [] };
      }
      if (sql.includes("INSERT INTO config")) {
        assert.equal(values[1], values[0].endsWith("initialized") ? null : city.id);
        configs.set(values[0], JSON.parse(values[2]));
        return { rows: [] };
      }
      if (sql.includes("FROM schedule_days")) return { rows: schedules.get(values[1]) || [] };
      if (sql.includes("INSERT INTO schedule_days")) {
        if (failScheduleWrite) throw new Error("Test schedule write failed.");
        const days = JSON.parse(values[0]);
        schedules.set(days[0].schedule_rule_id, days);
        return { rows: days };
      }
      throw new Error(`Unexpected provisioning query: ${sql}`);
    },
    release() {},
  };
  const database = {
    async query(sql) {
      if (sql.includes("CREATE TABLE IF NOT EXISTS municipalities")) migrated = true;
      return { rows: sql.includes("AS has_animal_size") ? [{ has_animal_size: false }] : [] };
    },
    async connect() {
      assert.equal(migrated, true);
      return client;
    },
  };
  return { database, configs, schedules, manager: () => manager, checks: () => checks,
    failScheduleWrite: (fail) => { failScheduleWrite = fail; } };
}

test("startup initializes an empty database once and preserves edits and deletions on restart", async () => {
  const state = mockStartupDatabase();
  await initializeDatabase(state.database, { municipalityPassword: "Provision-test123!" });
  assert.equal(state.configs.get("castragestao:neighborhoods").length, 42);
  assert.equal(state.schedules.get("buscao-2027").length, 53);
  assert.equal(state.manager().email, "rodrigo@portalcontribuinte.com");

  state.configs.get("castragestao:neighborhoods").pop();
  state.schedules.delete("buscao-2027");
  const edited = structuredClone(state.configs);
  await initializeDatabase(state.database, { municipalityPassword: "1" });
  assert.deepEqual(state.configs, edited);
  assert.equal(state.schedules.has("buscao-2027"), false);
  assert.equal(state.checks(), 1);
});

test("startup preserves an already occupied database", async () => {
  const state = mockStartupDatabase({ occupied: true });
  await initializeDatabase(state.database, { municipalityPassword: "1" });
  assert.equal(state.configs.size, 0);
  assert.equal(state.schedules.size, 0);
  assert.equal(state.manager(), undefined);
});

test("startup rolls back a failed seed and can retry without a configured manager password", async () => {
  const state = mockStartupDatabase();
  state.failScheduleWrite(true);
  await assert.rejects(initializeDatabase(state.database, { municipalityPassword: "Provision-test123!" }), /Test schedule write failed/);
  assert.equal(state.configs.size, 0);
  assert.equal(state.manager(), undefined);

  state.failScheduleWrite(false);
  await initializeDatabase(state.database, { municipalityPassword: "" });
  assert.equal(state.configs.get("castragestao:neighborhoods").length, 42);
  assert.equal(state.schedules.get("buscao-2027").length, 53);
});
