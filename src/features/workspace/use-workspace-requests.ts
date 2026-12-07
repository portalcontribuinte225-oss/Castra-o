import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { getItemMunicipalityId, normalizeRequest } from "../../domain";
import type { AnyRecord } from "../../types";

export function useWorkspaceRequests(userId: string | undefined, municipalityId: string, enabled: boolean) {
  const scope = enabled ? JSON.stringify([userId, municipalityId]) : "";
  const [result, setResult] = useState<{ scope: string; rows: AnyRecord[]; loading: boolean; error: string }>();
  const pending = useRef<AbortController>();
  const activeScope = useRef("");

  const refresh = useCallback(async () => {
    if (!scope || activeScope.current !== scope) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setResult((current) => ({ scope, rows: current?.scope === scope ? current.rows : [], loading: true, error: "" }));
    try {
      const list = await api.getRequestSummaries(municipalityId, controller.signal);
      if (!controller.signal.aborted) setResult({ scope, rows: list.map(normalizeRequest), loading: false, error: "" });
    } catch (error) {
      if (!controller.signal.aborted) setResult({ scope, rows: [], loading: false, error: apiErrorMessage(error, "Não foi possível carregar as solicitações.") });
    }
  }, [scope, municipalityId]);

  useEffect(() => {
    activeScope.current = scope;
    if (scope) void refresh();
    else setResult(undefined);
    return () => {
      activeScope.current = "";
      pending.current?.abort();
    };
  }, [scope, refresh]);

  function record(request: AnyRecord) {
    const normalized = normalizeRequest(request);
    const row: AnyRecord = { ...normalized, documents: undefined };
    if (!scope || activeScope.current !== scope || (municipalityId && getItemMunicipalityId(normalized) !== municipalityId)) return normalized;
    setResult((current) => current?.scope !== scope ? current : {
      ...current,
      rows: current.rows.some(({ id }) => id === row.id)
        ? current.rows.map((previous) => previous.id === row.id ? row : previous)
        : [row, ...current.rows],
    });
    return normalized;
  }

  const current = result?.scope === scope ? result : undefined;
  return { requests: current?.rows ?? [], status: { loading: current?.loading ?? Boolean(scope), error: current?.error ?? "" }, refresh, record };
}
