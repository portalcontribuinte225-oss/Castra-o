import { getItemMunicipalityId } from "../../domain";
import type { AnyRecord } from "../../types";
import { getUserSectorIds } from "./user-sectors";

interface SectorSettingsDraft {
  sectorId: string;
  municipalityId: string;
  editing: boolean;
  name: string;
  active: boolean;
  color: string | null;
  eligibleUserIds: string[];
  selectedUserIds: string[];
}

export function updateSectorSettings(
  current: AnyRecord & { sectors: AnyRecord[]; users: AnyRecord[] },
  draft: SectorSettingsDraft,
) {
  const { sectorId, municipalityId, editing, name, active, color, eligibleUserIds, selectedUserIds } = draft;
  const previous = editing ? current.sectors.find((sector) => sector.id === sectorId && getItemMunicipalityId(sector) === municipalityId) : undefined;
  if (editing && !previous) throw new Error("O setor não está mais disponível neste município.");

  const sector: AnyRecord = { ...previous, id: sectorId, municipalityId, name, active };
  if (color) sector.color = color;
  else delete sector.color;

  const eligible = new Set(eligibleUserIds);
  const selected = new Set(selectedUserIds);
  const users = current.users.map((user) => {
    if (user.active === false || getItemMunicipalityId(user) !== municipalityId || !eligible.has(user.id)) return user;
    const linkedSectorIds = getUserSectorIds(user);
    const shouldLink = selected.has(user.id);
    if (linkedSectorIds.includes(sectorId) === shouldLink) return user;

    const sectorIds = shouldLink ? [...linkedSectorIds, sectorId] : linkedSectorIds.filter((id) => id !== sectorId);
    return { ...user, sectorIds, sectorId: sectorIds[0] || "" };
  });

  const sectors = editing ? current.sectors.map((item) => item === previous ? sector : item) : [...current.sectors, sector];
  return { ...current, sectors, users };
}
