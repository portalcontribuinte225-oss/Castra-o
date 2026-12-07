import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import type { AdoptionVisit } from "./adoption-visit-data";

const REFRESH_MS = 15000;

function useVisitResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ key: string; data?: T; error: string }>();
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((count) => count + 1), []);
  const setData = (data: T) => { setState({ key, data, error: "" }); refresh(); };

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let pending = false;
    function read() {
      if (document.hidden || pending) return;
      pending = true;
      void load(controller.signal).then((data) => {
        if (!controller.signal.aborted) setState({ key, data, error: "" });
      }).catch((error) => {
        if (!controller.signal.aborted) setState((current) => ({
          key, data: current?.key === key ? current.data : undefined,
          error: apiErrorMessage(error, "Não foi possível consultar a visita de adoção."),
        }));
      }).finally(() => { pending = false; });
    }
    read();
    const interval = window.setInterval(read, REFRESH_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", read);
    };
  }, [key, load, attempt]);

  const current = state?.key === key ? state : undefined;
  return { data: current?.data, error: current?.error || "", loading: Boolean(key && !current), refresh, setData };
}

export function useAdoptionVisit(id: string, municipalityId: string) {
  const load = useCallback((signal: AbortSignal) => api.getAdoptionVisit(id, municipalityId, signal), [id, municipalityId]);
  return useVisitResource<AdoptionVisit | null>(id && municipalityId ? `${municipalityId}:${id}` : "", load);
}

export function useAgendaAdoptionVisits(municipalityId: string, from: string, to: string, includeAll: boolean) {
  const load = useCallback((signal: AbortSignal) => api.getAdoptionVisits(municipalityId, from, to, signal), [municipalityId, from, to]);
  return useVisitResource<AdoptionVisit[]>(municipalityId || includeAll ? `${municipalityId}:${from}:${to}` : "", load);
}
