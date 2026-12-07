import { useEffect, useState } from "react";
import { api } from "../../api";
import { ScheduleKind } from "../../../shared/schedule-contract.js";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";

export function useCampaignSchedule(municipalityId: string) {
  const [result, setResult] = useState<{ municipalityId: string; days: AvailableScheduleDay[]; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!municipalityId) return;
    const controller = new AbortController();
    api.getCampaignSchedule(municipalityId, ScheduleKind.CAMPAIGN, controller.signal).then(({ days }) => {
      if (!controller.signal.aborted) setResult({ municipalityId, days });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ municipalityId, days: [], error: "Não foi possível carregar as paradas do Buscão." });
    });
    return () => controller.abort();
  }, [municipalityId, attempt]);
  const current = result?.municipalityId === municipalityId ? result : undefined;
  return { days: current?.days ?? [], error: current?.error, loading: Boolean(municipalityId && !current),
    refresh: () => { setResult(undefined); setAttempt((value) => value + 1); } };
}
