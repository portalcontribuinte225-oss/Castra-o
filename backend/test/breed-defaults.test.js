import test from "node:test";
import assert from "node:assert/strict";
import { BREEDS_CONFIG_KEY, buildDefaultBreeds } from "../src/services/breed-defaults.js";
import { buildMunicipalityDefaultConfigs, upsertMunicipalityDefaultConfigs } from "../src/municipalityDefaults.js";
import { hasWorkspaceAction, WorkspaceAction } from "../../shared/config-permission-contract.js";

const municipality = { id: "11111111-1111-4111-8111-111111111111", name: "Test Town", state: "SC" };

test("the default breeds are the five most common dogs and cats, active, with stable ids", () => {
  const breeds = buildDefaultBreeds();
  assert.deepEqual(breeds.filter(({ speciesId }) => speciesId === "canino").map(({ name }) => name),
    ["Shih Tzu", "Pastor Alemão", "Golden Retriever", "Labrador Retriever", "Poodle"]);
  assert.deepEqual(breeds.filter(({ speciesId }) => speciesId === "felino").map(({ name }) => name),
    ["Siamês", "Persa", "Maine Coon", "Ragdoll", "Angorá"]);
  assert.deepEqual(breeds.map(({ id }) => id), ["canino_shih_tzu", "canino_pastor_alemao", "canino_golden_retriever", "canino_labrador_retriever",
    "canino_poodle", "felino_siames", "felino_persa", "felino_maine_coon", "felino_ragdoll", "felino_angora"]);
  assert.equal(breeds.every(({ active }) => active === true), true);
  assert.equal(JSON.stringify(buildDefaultBreeds()), JSON.stringify(breeds), "building twice gives the same list");
});

test("a new municipality starts with the breeds, on the species it also starts with, and its request types link them", () => {
  const configs = buildMunicipalityDefaultConfigs(municipality);
  const speciesIds = configs["castragestao:species"].map(({ id }) => id);
  assert.deepEqual(configs[BREEDS_CONFIG_KEY], buildDefaultBreeds());
  for (const breed of configs[BREEDS_CONFIG_KEY]) assert.ok(speciesIds.includes(breed.speciesId), breed.id);
  const everyId = buildDefaultBreeds().map(({ id }) => id);
  assert.equal(configs["castragestao:request-types"].length > 0, true);
  for (const type of configs["castragestao:request-types"]) assert.deepEqual(type.breedIds, everyId, type.id);
  const [first, second] = configs["castragestao:request-types"];
  first.breedIds.pop();
  assert.equal(second.breedIds.length, everyId.length, "each request type has its own list");
});

test("reusing a municipal slug preserves breeds, permission groups and team memberships", async () => {
  const queries = [];
  const client = { query: async (sql, values) => { queries.push({ sql, key: values[0] }); return { rows: [] }; } };
  await upsertMunicipalityDefaultConfigs(client, municipality, { id: "admin-1" });
  const preserved = [BREEDS_CONFIG_KEY, "permission_groups", "castragestao:teams"];
  for (const key of preserved) assert.match(queries.find((query) => query.key === key).sql, /DO NOTHING/);
  for (const { key, sql } of queries.filter(({ key }) => !preserved.includes(key))) assert.match(sql, /DO UPDATE/, key);
});

test("new municipalities start with municipal administration and operation", () => {
  const configs = buildMunicipalityDefaultConfigs(municipality, { id: "admin-1" });
  const groups = configs.permission_groups;
  assert.deepEqual(groups.map(({ name }) => name), ["Administração municipal", "Operação"]);
  assert.equal(configs["castragestao:teams"].users[0].permissionGroupId, groups[0].id);
  assert.equal(hasWorkspaceAction(groups[0], WorkspaceAction.APPROVE_DOSAGES), true);
  assert.equal(hasWorkspaceAction(groups[1], WorkspaceAction.REGISTER_PROCEDURES), true);
  assert.equal(hasWorkspaceAction(groups[1], WorkspaceAction.APPROVE_DOSAGES), false);
});
