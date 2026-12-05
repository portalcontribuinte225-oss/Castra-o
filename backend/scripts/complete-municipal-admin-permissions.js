import { pool } from "../src/db/index.js";
import { completeDefaultAdminPermissions } from "../src/services/default-municipal-admin-permissions.js";
import { MUNICIPALITY_ADMIN_ROLE } from "../src/tenant.js";

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--apply")) {
    throw new Error("Usage: node backend/scripts/complete-municipal-admin-permissions.js [--apply]");
  }
  const { rows } = await pool.query(
    "SELECT DISTINCT municipality_id FROM users WHERE is_default_admin IS TRUE AND role = $1 AND municipality_id IS NOT NULL ORDER BY municipality_id",
    [MUNICIPALITY_ADMIN_ROLE],
  );
  for (const { municipality_id } of rows) {
    const result = await completeDefaultAdminPermissions(municipality_id, { apply: args[0] === "--apply" });
    process.stdout.write(`${JSON.stringify(result)}\n`);
  }
} catch (error) {
  process.stderr.write(`${JSON.stringify({ error: error.code || error.message })}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
