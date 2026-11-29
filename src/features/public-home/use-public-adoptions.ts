import { useEffect, useState } from "react";
import { api } from "../../api";
import type { AnyRecord } from "../../types";
import { normalizeAdoptionAnimal } from "../adoption/adoption-model";

interface AdoptionCatalog {
  municipalityId: string;
  animals: AnyRecord[] | null;
}

export function usePublicAdoptions(municipalityId: string) {
  const [result, setResult] = useState<AdoptionCatalog | null>(null);

  useEffect(() => {
    setResult(null);
    if (!municipalityId) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.getAdoptions(municipalityId, signal).then((list) => {
      if (!signal.aborted) setResult({ municipalityId, animals: list.map(normalizeAdoptionAnimal) });
    }).catch(() => {
      if (!signal.aborted) setResult({ municipalityId, animals: null });
    });
    return () => controller.abort();
  }, [municipalityId]);

  function updateAnimal(updated: AnyRecord) {
    setResult((current) => {
      if (!current?.animals || current.municipalityId !== municipalityId) return current;
      return {
        ...current,
        animals: current.animals.map((animal) => animal.id === updated.id ? normalizeAdoptionAnimal(updated) : animal),
      };
    });
  }

  const catalog = result?.municipalityId === municipalityId ? result : null;
  return {
    animals: catalog?.animals ?? [],
    loading: Boolean(municipalityId && !catalog),
    failed: catalog?.animals === null,
    updateAnimal,
  };
}
