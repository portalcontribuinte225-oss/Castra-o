import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import type { AttendanceMenuData, AttendanceMenuOption, AttendanceSettings, AutomationSettings, SectionChange } from "./attendance-settings-types";

export function useAttendanceSettings(municipalityId: string) {
  const [settings, setSettings] = useState<AttendanceSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const revision = useRef(0);

  const clear = () => { setError(""); setStatus(""); };
  const load = useCallback(async () => {
    const token = ++revision.current;
    setSettings(null);
    setError("");
    setStatus("");
    try {
      const data = await api.getAttendanceSettings(municipalityId);
      if (token === revision.current) setSettings(data);
    } catch (reason) {
      if (token === revision.current) setError(reason instanceof Error ? reason.message : "Não foi possível carregar a central.");
    }
  }, [municipalityId]);

  useEffect(() => {
    void load();
    return () => { revision.current++; };
  }, [load]);

  async function write(request: () => Promise<AttendanceMenuData | AutomationSettings>, done: string) {
    if (busy) return false;
    const token = revision.current;
    clear();
    setBusy(true);
    try {
      const result = await request();
      if (token !== revision.current) return false;
      setSettings((current) => current && { ...current, ...result });
      setStatus(done);
      return true;
    } catch (reason) {
      if (token === revision.current) setError(reason instanceof Error ? reason.message : "Não foi possível salvar as alterações.");
      return false;
    } finally {
      if (token === revision.current) setBusy(false);
    }
  }

  const save = (change: SectionChange) => write(() => api.saveAttendanceSection(municipalityId, change), "Alterações salvas.");
  const saveMenu = (menu: AttendanceMenuOption[], done: string) => write(() => api.saveAttendanceMenu(municipalityId, menu), done);
  return { settings, busy, error, status, load, clear, save, saveMenu };
}
