import { runMigrations } from "./migrations.js";
import { initializeDefaultMunicipality } from "../services/provision-default-municipality.js";

export async function initializeDatabase(database, { municipalityPassword } = {}) {
  await runMigrations(database);
  await initializeDefaultMunicipality({ database, password: municipalityPassword });
}
