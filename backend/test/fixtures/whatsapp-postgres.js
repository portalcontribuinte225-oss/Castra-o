import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { runMigrations } from "../../src/db/migrations.js";

export async function whatsappTestDatabase(t, connectionString, prefix) {
  const url = new URL(connectionString);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a local PostgreSQL test database");
  assert.match(prefix, /^whatsapp_[a-z_]+_test$/);
  const schema = `${prefix}_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Pool({ connectionString });
  let db;
  t.after(async () => {
    try {
      if (db) {
        await db.end();
        await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      }
    } finally {
      await admin.end();
    }
  });
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = new pg.Pool({ connectionString, options: `-c search_path=${schema}` });
  await runMigrations(db);
  return db;
}
