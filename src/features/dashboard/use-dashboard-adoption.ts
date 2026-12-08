import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import type { DashboardAdoptionRequest, DashboardAdoptionState } from "./dashboard-adoption-data";

export function useDashboardAdoption(query: DashboardAdoptionRequest | null): DashboardAdoptionState {
  const { municipalityId, from, to, reservationsFrom, reservationsThrough } = query ?? {};
  const key = JSON.stringify([municipalityId, from, to, reservationsFrom, reservationsThrough]);
  const [result, setResult] = useState<{ key: string; state: DashboardAdoptionState }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (municipalityId === undefined) return;
    const controller = new AbortController();
    setResult(undefined);
    void api.getDashboardAdoption({ municipalityId, from, to, reservationsFrom, reservationsThrough }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, state: { loading: false, data } });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ key, state: {
        loading: false,
        error: apiErrorMessage(error, "Não foi possível carregar os indicadores de adoção."),
        retry: () => setAttempt((count) => count + 1),
      } });
    });
    return () => controller.abort();
  }, [municipalityId, from, to, reservationsFrom, reservationsThrough, key, attempt]);

  return result?.key === key ? result.state : { loading: true };
}
