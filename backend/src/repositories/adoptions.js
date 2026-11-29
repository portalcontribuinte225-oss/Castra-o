import { pool } from "../db/index.js";

export async function findAdoption({ adoptionId, municipalityId }, database = pool) {
  const scoped = municipalityId !== undefined;
  const { rows } = await database.query(
    `SELECT a.*, u.name AS created_by_name, u.role AS created_by_role
     FROM adoptions a
     LEFT JOIN users u ON u.id = a.created_by
     WHERE a.id = $1${scoped ? " AND a.municipality_id = $2" : ""}`,
    scoped ? [adoptionId, municipalityId] : [adoptionId],
  );
  return rows[0] ?? null;
}

export async function updateAdoptionInterests(scope, update, { returnAdoption = true } = {}) {
  const { adoptionId, municipalityId } = scope;
  const scoped = municipalityId !== undefined;
  const keys = scoped ? [adoptionId, municipalityId] : [adoptionId];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [row] } = await client.query(
      `SELECT interests, status FROM adoptions WHERE id = $1${scoped ? " AND municipality_id = $2" : ""} FOR UPDATE`,
      keys,
    );
    let result = null;
    if (row) {
      const current = { ...row, interests: Array.isArray(row.interests) ? row.interests : [] };
      const next = update(current);
      if (next) {
        await client.query(
          `UPDATE adoptions SET interests = $1, status = $2 WHERE id = $3${scoped ? " AND municipality_id = $4" : ""}`,
          [JSON.stringify(next.interests), next.status, ...keys],
        );
      }
      result = returnAdoption ? await findAdoption(scope, client) : (next ?? current).interests;
    }
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
