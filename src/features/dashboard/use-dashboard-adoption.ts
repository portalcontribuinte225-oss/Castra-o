import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import type { DashboardAdoptionRequest, DashboardAdoptionState } from "./dashboard-adoption-data";

export function useDashboardAdoption({
  municipalityId, from, to, reservationsThrough,
}: DashboardAdoptionRequest): DashboardAdoptionState {
  const key = JSON.stringify([municipalityId, from, to, reservationsThrough]);
  const [result, setResult] = useState<{ key: string; state: DashboardAdoptionState }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    void api.getDashboardAdoption({ municipalityId, from, to, reservationsThrough }, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult({ key, state: { loading: false, data } });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ key, state: {
        loading: false,
        error: apiErrorMessage(error, "Não foi possível carregar os indicadores de adoção."),
        retry: () => setAttempt((count) => count + 1),
      } });
    });
    return () => controller.abort();
  }, [municipalityId, from, to, reservationsThrough, key, attempt]);

  return result?.key === key ? result.state : { loading: true };
}
