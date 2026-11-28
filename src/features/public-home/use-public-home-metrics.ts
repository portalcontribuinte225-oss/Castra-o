import { useEffect, useState } from "react";
import { api } from "../../api";
import type { PublicHomeMetrics } from "../../api";

export function usePublicHomeMetrics(municipalityId: string) {
  const [result, setResult] = useState<{ municipalityId: string; metrics: PublicHomeMetrics } | null>(null);

  useEffect(() => {
    setResult(null);
    if (!municipalityId) return;

    const controller = new AbortController();
    api.getPublicHomeMetrics(municipalityId, controller.signal)
      .then((metrics) => {
        if (!controller.signal.aborted) setResult({ municipalityId, metrics });
      })
      .catch(() => {
        // The cards are available even when the counts cannot be loaded.
      });

    return () => controller.abort();
  }, [municipalityId]);

  return result?.municipalityId === municipalityId ? result.metrics : null;
}
