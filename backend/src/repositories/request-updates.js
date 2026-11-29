export async function updateRequestRow(client, { requestId, municipalityId, columns, history }) {
  const values = [...columns.values()];
  const assignments = [...columns.keys()].map((key, index) => `${key} = $${index + 1}`);
  if (history.length) {
    values.push(JSON.stringify(history));
    assignments.push(`history = COALESCE(history, '[]'::jsonb) || $${values.length}::jsonb`);
  }
  assignments.push("updated_at = NOW()");

  values.push(requestId);
  const idParam = values.length;
  const scoped = municipalityId !== undefined;
  if (scoped) values.push(municipalityId);
  const scope = scoped ? ` AND municipality_id = $${values.length}` : "";
  const { rows } = await client.query(
    `UPDATE requests SET ${assignments.join(", ")} WHERE id = $${idParam}${scope} RETURNING *`,
    values,
  );
  return rows[0];
}
