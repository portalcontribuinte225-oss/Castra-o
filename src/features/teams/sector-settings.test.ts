import { describe, expect, it } from "vitest";
import { updateSectorSettings } from "./sector-settings";

const municipalityId = "municipality-a";
const sectorId = "sector-a";
const otherSectorId = "sector-b";
const draft = {
  municipalityId, sectorId, editing: true, name: "Recepção", active: true, color: "#1F7A5C",
  eligibleUserIds: ["first", "second", "inactive", "foreign"],
  selectedUserIds: ["second", "foreign"],
};

describe("updateSectorSettings", () => {
  it("updates the saved color and only changes eligible links in the sector's municipality", () => {
    const sector = { id: sectorId, municipalityId, name: "Triagem", color: "#000000" };
    const foreignSector = { ...sector, municipalityId: "municipality-b" };
    const remove = { id: "first", municipalityId, sectorIds: [sectorId, otherSectorId], sectorId };
    const add = { id: "second", municipalityId, sectorId: otherSectorId };
    const inactive = { id: "inactive", municipalityId, active: false, sectorId };
    const outsidePicker = { id: "outside-picker", municipalityId, sectorId };
    const foreign = { id: "foreign", municipalityId: "municipality-b" };
    const current = { sectors: [sector, foreignSector], users: [remove, add, inactive, outsidePicker, foreign] };

    const saved = updateSectorSettings(current, draft);

    expect(saved.sectors[0]).toMatchObject({ id: sectorId, name: "Recepção", color: "#1F7A5C" });
    expect(saved.sectors[1]).toBe(foreignSector);
    expect(saved.users[0]).toMatchObject({ sectorIds: [otherSectorId], sectorId: otherSectorId });
    expect(saved.users[1]).toMatchObject({ sectorIds: [otherSectorId, sectorId], sectorId: otherSectorId });
    expect(saved.users[2]).toBe(inactive);
    expect(saved.users[3]).toBe(outsidePicker);
    expect(saved.users[4]).toBe(foreign);
    expect(current.sectors[0]).toEqual(sector);
    expect(current.users[0]).toMatchObject({ sectorIds: [sectorId, otherSectorId] });
  });

  it("creates a sector and links multiple users without assigning the default display color", () => {
    const current = { sectors: [], users: [{ id: "first", municipalityId }, { id: "second", municipalityId }] };
    const saved = updateSectorSettings(current, { ...draft, editing: false, color: null, selectedUserIds: ["first", "second"] });

    expect(saved.sectors).toEqual([{ id: sectorId, municipalityId, name: "Recepção", active: true }]);
    expect(saved.users.map((user) => user.sectorIds)).toEqual([[sectorId], [sectorId]]);
    expect(current.sectors).toEqual([]);
  });

  it("rejects an edit when the selected sector exists only in another municipality", () => {
    expect(() => updateSectorSettings({
      sectors: [{ id: sectorId, municipalityId: "municipality-b" }], users: [],
    }, draft)).toThrow("O setor não está mais disponível neste município.");
  });
});
