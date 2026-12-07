import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { buildMunicipalityDefaultConfigs } from "../municipalityDefaults.js";
import { withAuthTransaction } from "../repositories/auth-users.js";
import { lockConfigValue, readConfigValue, updateConfigValueInTransaction } from "../repositories/config-values.js";
import { insertDefaultManager, insertDefaultMunicipality, isMunicipalDatabaseEmpty } from "../repositories/default-municipality.js";
import { MUNICIPALITY_ADMIN_ROLE } from "../tenant.js";
import { SPECIES_CONFIG_KEY } from "../../../shared/breed-options-contract.js";
import { ConcentrationUnit, MEDICATION_SETTINGS_CONFIG_KEY } from "../../../shared/medication-settings-contract.js";
import {
  defaultMunicipalityNeighborhoods, defaultMunicipalityDocuments, defaultMunicipalityRequestTypes, defaultMunicipalitySchedules, readDefaultMunicipalityData,
  DEFAULT_MANAGER_EMAIL, DEFAULT_MEDICATION_NAMES, DEFAULT_MUNICIPALITY_CEP, DEFAULT_MUNICIPALITY_SLUG, DOCUMENT_TYPES_KEY,
} from "./default-municipality-catalog.js";
import { BREEDS_CONFIG_KEY } from "./breed-defaults.js";
import { PERMISSION_GROUPS_CONFIG_KEY, TEAMS_CONFIG_KEY } from "./config-permission.js";
import { NEIGHBORHOODS_CONFIG_KEY } from "./neighborhood-defaults.js";
import { REQUEST_TYPES_CONFIG_KEY } from "./request-type-defaults.js";
import { requireNewPassword } from "./auth/auth-security.js";
import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";
import { saveScheduleRule } from "./schedule/schedule-rule-save.js";

const INITIALIZATION_KEY = "castragestao:default-municipality-initialized";

export async function initializeDefaultMunicipality({ password = process.env.DEFAULT_MUNICIPALITY_ADMIN_PASSWORD, database } = {}) {
  return withAuthTransaction(async (client) => {
    await lockConfigValue(client, INITIALIZATION_KEY, null);
    if (await readConfigValue(INITIALIZATION_KEY, null, client) || !(await isMunicipalDatabaseEmpty(client))) return;

    const { names, crest, departmentLogo } = await readDefaultMunicipalityData();
    const initialPassword = requireNewPassword(password || randomBytes(24).toString("base64url"));
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    const municipality = await insertDefaultMunicipality(client, { crest, departmentLogo, slug: DEFAULT_MUNICIPALITY_SLUG, cep: DEFAULT_MUNICIPALITY_CEP });
    const municipalityId = municipality.id;
    await lockMunicipalSchedule(client, municipalityId);
    const manager = await insertDefaultManager(client, { municipalityId, email: DEFAULT_MANAGER_EMAIL, passwordHash, role: MUNICIPALITY_ADMIN_ROLE });
    if (!manager) throw new Error("O e-mail do gestor do município Padrão já está vinculado a outra conta. Use outro e-mail para o Master.");

    const configs = buildMunicipalityDefaultConfigs(municipality, manager);
    const neighborhoods = defaultMunicipalityNeighborhoods(names, municipalityId);
    const documents = defaultMunicipalityDocuments(configs);
    const requestTypes = defaultMunicipalityRequestTypes(configs, configs[BREEDS_CONFIG_KEY].map(({ id }) => id), documents);
    const initialConfig = {
      [TEAMS_CONFIG_KEY]: configs[TEAMS_CONFIG_KEY],
      [PERMISSION_GROUPS_CONFIG_KEY]: configs[PERMISSION_GROUPS_CONFIG_KEY],
      [NEIGHBORHOODS_CONFIG_KEY]: neighborhoods,
      [SPECIES_CONFIG_KEY]: configs[SPECIES_CONFIG_KEY],
      [BREEDS_CONFIG_KEY]: configs[BREEDS_CONFIG_KEY],
      [DOCUMENT_TYPES_KEY]: documents,
      [REQUEST_TYPES_CONFIG_KEY]: requestTypes,
      [MEDICATION_SETTINGS_CONFIG_KEY]: DEFAULT_MEDICATION_NAMES.map((name) => ({
        id: randomUUID(), name, version: 1, concentration: "", concentrationUnit: ConcentrationUnit.MASS, procedureIds: [], rules: [],
      })),
    };
    for (const [key, value] of Object.entries(initialConfig)) {
      await updateConfigValueInTransaction(client, key, municipalityId, () => value);
    }

    for (const rule of defaultMunicipalitySchedules(neighborhoods, municipalityId)) {
      await saveScheduleRule({ input: rule, id: rule.id, municipalityId, editing: false, transaction: client });
    }
    await updateConfigValueInTransaction(client, INITIALIZATION_KEY, null, () => true);
  }, database);
}
