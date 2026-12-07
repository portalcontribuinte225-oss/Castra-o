import { useEffect, useState } from "react";
import { api } from "../../api";
import type { AnyRecord } from "../../types";
import { normalizeAdoptionAnimal } from "../adoption/adoption-model";

interface AdoptionCatalog {
  key: string;
  animals: AnyRecord[];
  total: number;
  page: number;
  pageSize: number;
  settledPage: number;
  attempt: number;
  failed: boolean;
}

export function usePublicAdoptions(municipalityId: string, { species = "", sex = "", age = "" } = {}) {
  const [result, setResult] = useState<AdoptionCatalog | null>(null);
  const [requested, setRequested] = useState({ key: "", page: 1, attempt: 0 });
  const key = JSON.stringify([municipalityId, species, sex, age]);
  if (requested.key !== key) setRequested({ key, page: 1, attempt: 0 });
  const page = requested.key === key ? requested.page : 1;
  const attempt = requested.key === key ? requested.attempt : 0;
  const catalog = result?.key === key ? result : null;
  const loading = Boolean(municipalityId && (!catalog || catalog.settledPage !== page || catalog.attempt !== attempt));

  useEffect(() => {
    if (!municipalityId) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.getPublicAdoptions({ municipalityId, species, sex, age, page }, signal).then((data) => {
      if (signal.aborted) return;
      setResult((current) => {
        const animals = new Map((page > 1 && current?.key === key ? current.animals : []).map((animal) => [animal.id, animal]));
        for (const item of data.items) animals.set(item.id, normalizeAdoptionAnimal(item));
        return { key, animals: [...animals.values()], total: data.total, page: data.page, pageSize: data.pageSize, settledPage: page, attempt, failed: false };
      });
    }).catch(() => {
      if (!signal.aborted) setResult((current) => ({ key, animals: current?.key === key ? current.animals : [],
        total: current?.key === key ? current.total : 0, page: current?.key === key ? current.page : 0,
        pageSize: current?.key === key ? current.pageSize : 0,
        settledPage: page, attempt, failed: true }));
    });
    return () => controller.abort();
  }, [municipalityId, species, sex, age, page, attempt, key]);

  function updateAnimal(updated: AnyRecord) {
    setResult((current) => {
      if (!current || current.key !== key) return current;
      return {
        ...current,
        animals: current.animals.map((animal) => animal.id === updated.id ? normalizeAdoptionAnimal(updated) : animal),
      };
    });
  }

  const hasMore = Boolean(catalog && catalog.page * catalog.pageSize < catalog.total);

  function loadMore() {
    if (loading || !catalog || (!hasMore && !catalog.failed)) return;
    setRequested({ key, page: catalog.page + 1, attempt: attempt + 1 });
  }

  return {
    animals: catalog?.animals ?? [],
    loading,
    failed: !loading && Boolean(catalog?.failed),
    hasMore,
    loadMore,
    updateAnimal,
  };
}
