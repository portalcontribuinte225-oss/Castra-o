import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { RequestStatus } from "../../shared/request-contract.js";
import { runMigrations } from "../src/db/migrations.js";

const source = readFileSync(new URL("../src/db/migrations.js", import.meta.url), "utf8");

function tableDefinition(name) {
  const table = new RegExp("CREATE TABLE IF NOT EXISTS " + name + "\\s*\\(([\\s\\S]*?)\\n\\s*\\);", "i").exec(source);
  assert.ok(table, name + " must be created at startup");
  return table[1];
}

test("the initial requests table accepts every status in the request contract", () => {
  const constraint = /CHECK\s*\(status\s+IN\s*\(([^)]+)\)\)/i.exec(tableDefinition("requests"));
  assert.ok(constraint, "requests must restrict status to the supported values");
  const statuses = [...constraint[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(statuses.sort(), Object.values(RequestStatus).sort());
});

test("the initial access requests table has separate optional text fields for CPF and CNPJ", () => {
  const table = tableDefinition("access_requests");
  assert.match(table, /^\s*responsible_cpf\s+TEXT,?\s*$/im);
  assert.match(table, /^\s*organization_cnpj\s+TEXT,?\s*$/im);
});

test("startup applies the historical backfill before size cleanup and can boot again after it", async () => {
  for (const hasAnimalSize of [true, false]) {
    const statements = [];
    await runMigrations({
      async query(sql) {
        statements.push(sql);
        return { rows: sql.includes("AS has_animal_size") ? [{ has_animal_size: hasAnimalSize }] : [] };
      },
    });
    assert.equal(statements.some((sql) => sql.includes("animal-clinical-records-2026-12-03")), hasAnimalSize);
    assert.equal(statements.some((sql) => sql.includes("DROP COLUMN IF EXISTS size")), false);
  }
});
