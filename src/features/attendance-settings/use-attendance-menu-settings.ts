import { useCallback, useEffect, useRef, useState } from "react";
import { ATTENDANCE_MENU_MAX_OPTIONS, isFixedMenuOption, validateAttendanceMenu } from "../../../shared/attendance-settings-contract.js";
import { api } from "../../api";
import type { AttendanceMenuOption, AttendanceSettingsSector, MenuProcedure } from "./attendance-settings-types";

// The row being written: an option of the menu (its position) or a new one (null), which goes right before the way to a person.
export interface MenuDraft {
  index: number | null;
  name: string;
  sectorId: string | null;
  active?: boolean;
  procedureId?: string;
}

// Only for the check on the screen: the server gives the id of a new option.
const NEW_OPTION_ID = "new-option";

const failure = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

// The menu with the draft in place: an option keeps its position, a new one goes right before "Falar com atendente".
export function menuWithDraft(menu: AttendanceMenuOption[], draft: MenuDraft): AttendanceMenuOption[] {
  const name = draft.name.trim();
  const routing = {
    ...(draft.active === false ? { active: false } : {}),
    ...(draft.procedureId ? { procedureId: draft.procedureId } : {}),
    sectorId: draft.procedureId ? null : draft.sectorId,
  };
  if (draft.index === null) return [...menu.slice(0, -1), { id: "", name, ...routing }, menu[menu.length - 1]];
  return menu.map((option, index) => (index === draft.index
    ? { id: option.id, name, ...routing, sectorId: isFixedMenuOption(option.id) ? null : routing.sectorId }
    : option));
}

// The START menu of the municipality on the settings screen. Every change (an option written, moved or removed) is saved at once,
// and the screen shows the menu the server kept.
export function useAttendanceMenuSettings(municipalityId: string) {
  const [menu, setMenu] = useState<AttendanceMenuOption[]>([]);
  const [procedures, setProcedures] = useState<MenuProcedure[]>();
  const [sectors, setSectors] = useState<AttendanceSettingsSector[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const scope = useRef(municipalityId);
  scope.current = municipalityId;

  const load = useCallback(async () => {
    const captured = municipalityId;
    setLoading(true);
    setLoadError("");
    try {
      const settings = await api.getAttendanceSettings(municipalityId);
      if (scope.current !== captured) return;
      setProcedures(settings.procedures);
      setMenu(settings.menu);
      setSectors(settings.sectors);
    } catch (reason) {
      if (scope.current === captured) setLoadError(failure(reason, "Não foi possível carregar o menu."));
    } finally {
      if (scope.current === captured) setLoading(false);
    }
  }, [municipalityId]);

  useEffect(() => {
    setDraft(null);
    setError("");
    setStatus("");
    void load();
  }, [load]);

  async function save(next: AttendanceMenuOption[], done: string) {
    const captured = municipalityId;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const settings = await api.saveAttendanceMenu(municipalityId, next);
      if (scope.current !== captured) return false;
      setMenu(settings.menu);
      setSectors(settings.sectors);
      setProcedures(settings.procedures);
      setStatus(done);
      return true;
    } catch (reason) {
      if (scope.current === captured) setError(failure(reason, "Não foi possível salvar o menu."));
      return false;
    } finally {
      if (scope.current === captured) setSaving(false);
    }
  }

  const full = menu.length >= ATTENDANCE_MENU_MAX_OPTIONS;
  const busy = saving || loading;

  function startNew() {
    if (full || busy || draft) return;
    setError("");
    setStatus("");
    setDraft({ index: null, name: "", sectorId: null });
  }

  // A sector turned off after the option was saved already sends it to the triage queue; the draft starts from there.
  function startEdit(index: number) {
    if (busy || draft) return;
    const option = menu[index];
    const sectorId = option.sectorId && sectors.some(({ id }) => id === option.sectorId) ? option.sectorId : null;
    setError("");
    setStatus("");
    setDraft({ index, name: option.name, sectorId, active: option.active, procedureId: option.procedureId });
  }

  function cancel() {
    setDraft(null);
    setError("");
  }

  async function saveDraft() {
    if (!draft || busy || draft.procedureId === "") return;
    const next = menuWithDraft(menu, draft);
    const check = validateAttendanceMenu(next.map((option) => (option.id ? option : { ...option, id: NEW_OPTION_ID })), {
      activeSectorIds: new Set(sectors.map(({ id }) => id)),
    });
    if (check.error) {
      setError(check.error);
      return;
    }
    if (await save(next, draft.index === null ? "Opção criada." : "Opção salva.")) setDraft(null);
  }

  // Only the options between the fixed ones move, and only among themselves.
  function canMove(index: number, step: number) {
    const target = index + step;
    return !isFixedMenuOption(menu[index]?.id) && target >= 0 && target < menu.length && !isFixedMenuOption(menu[target].id);
  }

  function move(index: number, step: number) {
    if (busy || draft || !canMove(index, step)) return;
    const next = [...menu];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    void save(next, "Ordem salva.");
  }

  function remove(index: number) {
    if (busy || draft || isFixedMenuOption(menu[index]?.id)) return;
    void save(menu.filter((_, position) => position !== index), "Opção apagada.");
  }

  return {
    menu, sectors, procedures, loading, loadError, saving, error, status, draft, full, busy,
    setDraft, startNew, startEdit, cancel, saveDraft, canMove, move, remove, reload: load,
  };
}
