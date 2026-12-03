import { useCallback, useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import type { AnimalHistory } from "./animal-service-types";

export function useAnimalHistory(animalId: string, municipalityId = "") {
  const [record, setRecord] = useState<AnimalHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [pageError, setPageError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setRecord(null);
    setError("");
    setPageError("");
    setLoading(true);
    api.getAnimalHistory(animalId, municipalityId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setRecord(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(apiErrorMessage(failure, "Não foi possível carregar o histórico."));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [animalId, municipalityId, attempt]);

  async function loadMore() {
    if (!record?.nextCursor || loadingMore) return;
    const cursor = record.nextCursor;
    setLoadingMore(true);
    setPageError("");
    try {
      const page = await api.getAnimalHistoryPage(animalId, cursor, municipalityId);
      setRecord((current) => current?.animal.id === animalId && current.nextCursor === cursor
        ? { ...current, history: [...current.history, ...page.history], nextCursor: page.nextCursor } : current);
    } catch (failure) {
      setPageError(apiErrorMessage(failure, "Não foi possível carregar os outros eventos."));
    } finally {
      setLoadingMore(false);
    }
  }
  return { record, loading, loadingMore, loadMore, error, pageError, retry };
}

export async function completeAnimalHistory(record: AnimalHistory, municipalityId = "") {
  const history = [...record.history];
  let cursor = record.nextCursor;
  while (cursor) {
    const page = await api.getAnimalHistoryPage(record.animal.id, cursor, municipalityId);
    if (page.nextCursor === cursor) throw new Error("A página do histórico não avançou.");
    history.push(...page.history);
    cursor = page.nextCursor;
  }
  return { ...record, history, nextCursor: null };
}
