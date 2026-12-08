import { useState } from "react";
import { api, ApiError } from "../../api";
import { useAuthOperation } from "../tutor-access/use-auth-operation";
import type { PublicRequestStatus } from "./access-types";

export function usePublicRequestStatus(municipalityId: string) {
  const [result, setResult] = useState<PublicRequestStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const operation = useAuthOperation(municipalityId);

  function clearLookup() {
    operation.cancel();
    setResult(null);
    setError("");
    setLoading(false);
  }

  async function consult(protocol: string) {
    if (!municipalityId || loading) return;
    setResult(null);
    const request = operation.begin();
    setLoading(true);
    setError("");
    try {
      const status = await api.requestAccess.status(municipalityId, protocol, request);
      if (request.isCurrent()) setResult(status);
    } catch (failure) {
      if (request.isCurrent()) setError(failure instanceof ApiError && failure.status < 500
        ? failure.message : "Não foi possível consultar a solicitação agora. Tente novamente.");
    } finally {
      if (request.isCurrent()) setLoading(false);
    }
  }

  return { result, loading, error, clearLookup, consult };
}
