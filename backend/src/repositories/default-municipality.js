import { MASTER_ROLE } from "../tenant.js";

export async function isMunicipalDatabaseEmpty(client) {
  const { rows: [state] } = await client.query(
    `SELECT NOT (
      EXISTS (SELECT 1 FROM municipalities)
      OR EXISTS (SELECT 1 FROM users WHERE role <> $1)
      OR EXISTS (SELECT 1 FROM requests)
      OR EXISTS (SELECT 1 FROM access_requests)
      OR EXISTS (SELECT 1 FROM animals)
      OR EXISTS (SELECT 1 FROM adoptions)
      OR EXISTS (SELECT 1 FROM schedule_days)
    ) AS empty`,
    [MASTER_ROLE],
  );
  return state.empty;
}

export async function insertDefaultMunicipality(client, { crest, departmentLogo, slug, cep }) {
  const { rows: [created] } = await client.query(
    `INSERT INTO municipalities (slug, name, state, cep, address, neighborhood, department_name, brasao, department_logo,
      address_number, address_complement, contact, email, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '', '', '', '', TRUE) RETURNING id, name, state`,
    [slug, "Padrão", "SC", cep, "Rua Paulino Búrigo", "Centro", "FUNDAI", crest, departmentLogo],
  );
  return created;
}

export async function insertDefaultManager(client, { municipalityId, email, passwordHash, role }) {
  const { rows: [manager] } = await client.query(
    `INSERT INTO users (name, email, password, role, municipality_id, is_default_admin, must_change_password)
     VALUES ($1, $2, $3, $4, $5, TRUE, TRUE) ON CONFLICT DO NOTHING RETURNING id, name, email, role, municipality_id`,
    ["Administrador Padrão", email, passwordHash, role, municipalityId],
  );
  return manager;
}
