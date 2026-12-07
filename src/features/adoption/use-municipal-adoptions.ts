import { useEffect, useState, type SetStateAction } from "react";
import { api, apiErrorMessage } from "../../api";
import type { AnyRecord } from "../../types";
import { normalizeAdoptionAnimal } from "./adoption-model";

export function useMunicipalAdoptions(municipalityId: string) {
  const [result, setResult] = useState<{ key: string; items: AnyRecord[]; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  const key = `${municipalityId}:${attempt}`;
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!municipalityId) return;
    const controller = new AbortController();
    api.getAdoptions(municipalityId, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setResult({ key, items: rows.map(normalizeAdoptionAnimal) });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ key, items: [], error: apiErrorMessage(error, "Não foi possível carregar as adoções.") });
    });
    return () => controller.abort();
  }, [municipalityId, key]);

  function setAdoptionAnimals(update: SetStateAction<AnyRecord[]>) {
    setResult((previous) => previous?.key === key
      ? { ...previous, items: typeof update === "function" ? update(previous.items) : update }
      : previous);
  }

  function retry() {
    setAttempt((current) => current + 1);
  }

  return { adoptionAnimals: current?.items ?? [], setAdoptionAnimals, loading: Boolean(municipalityId && !current),
    loadError: current?.error || "", retry };
}
