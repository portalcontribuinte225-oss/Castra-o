import { createHash } from "node:crypto";
import { activeMenuOptions } from "../../../../shared/attendance-settings-contract.js";
import { pool } from "../../db/index.js";
import { readConfigValue } from "../../repositories/config-values.js";
import { assertActiveMunicipality } from "../../repositories/municipality-identity.js";
import { chatConfigured, isFundaiAccount } from "../whatsapp-chat/scope.js";
import { readStartSettings } from "../whatsapp-start/start-settings.js";
import { loadFlowCatalog } from "../whatsapp-flow/flow-catalog.js";

// null means the existing sector-only editor. No tenant identifiers come from the draft.
export async function menuProcedures(municipalityId, database = pool) {
  const config = await readConfigValue("whatsapp", municipalityId, database);
  if (!isFundaiAccount(config?.wabaId)) return null;
  const { slug } = await assertActiveMunicipality(municipalityId, database);
  if (!chatConfigured({ slug, wabaId: config.wabaId, start: readStartSettings(config.start) })) return null;
  const { requestTypes } = await loadFlowCatalog(database, municipalityId);
  return requestTypes.map(({ id, name, charged }) => ({ id, name, charged: Boolean(charged) }));
}

// Never reinterpret an old triage choice as consent to a different service.
export function directChoiceId(option) {
  return "proc:" + createHash("sha256").update(JSON.stringify([option.id, option.procedureId])).digest("hex");
}

// Keep gallery clicks distinct from earlier menus that sent the same option to triage.
export const GALLERY_CHOICE_PREFIX = "gallery:";

export function visibleMenu(menu, procedures) {
  if (!procedures) return menu.map(({ id, name, sectorId }) => ({ id, name, sectorId }));
  return activeMenuOptions(menu, procedures)
    .map(option => {
      if (option.adoptionGallery) return { ...option, id: GALLERY_CHOICE_PREFIX + option.id };
      return option.procedureId ? { ...option, id: directChoiceId(option) } : option;
    });
}

export function menuLinkError(menu, procedures) {
  const ids = new Set(procedures?.map(type => type.id));
  for (const option of menu) {
    if (!procedures && (option.active === false || option.procedureId || option.adoptionGallery)) return "Ação indisponível neste município.";
    if (option.procedureId && option.active !== false && !ids.has(option.procedureId)) {
      return `Escolha um procedimento ativo para "${option.name}".`;
    }
  }
  return "";
}
