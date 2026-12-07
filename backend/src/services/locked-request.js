import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";

export async function lockRequestForUpdate(client, { id, municipalityId }) {
  await lockMunicipalSchedule(client, municipalityId);
  const { rows } = await client.query(
    "SELECT * FROM requests WHERE id = $1 AND municipality_id = $2 FOR UPDATE",
    [id, municipalityId],
  );
  return rows[0] || null;
}
