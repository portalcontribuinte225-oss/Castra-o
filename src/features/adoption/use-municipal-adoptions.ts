import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import type { AnyRecord } from "../../types";
import { normalizeAdoptionAnimal } from "./adoption-model";

export function useMunicipalAdoptions(municipalityId: string) {
  const [adoptionAnimals, setAdoptionAnimals] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.getAdoptions(municipalityId, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setAdoptionAnimals(rows.map(normalizeAdoptionAnimal));
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(apiErrorMessage(error, "Não foi possível carregar as adoções."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [municipalityId, attempt]);

  function retry() {
    setLoadError("");
    setLoading(true);
    setAttempt((current) => current + 1);
  }

  return { adoptionAnimals, setAdoptionAnimals, loading, loadError, retry };
}
