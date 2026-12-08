import { useState } from "react";
import { normalizeRequestProtocol } from "../../../shared/request-access-contract.js";
import { api, ApiError } from "../../api";
import { useAuthOperation } from "../tutor-access/use-auth-operation";
import type { PublicRequestStatus } from "./access-types";

export function usePublicRequestStatus(municipalityId: string, initialProtocol: string) {
  const [protocol, setProtocol] = useState(initialProtocol);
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

  function changeProtocol(value: string) {
    setProtocol(value);
    clearLookup();
  }

  async function consult() {
    if (!municipalityId || loading) return;
    setResult(null);
    const normalized = normalizeRequestProtocol(protocol);
    if (!normalized) {
      setError("Informe o protocolo completo, com o número e o ano.");
      return;
    }
    const request = operation.begin();
    setLoading(true);
    setError("");
    try {
      const status = await api.requestAccess.status(municipalityId, normalized, request);
      if (request.isCurrent()) setResult(status);
    } catch (failure) {
      if (request.isCurrent()) setError(failure instanceof ApiError && failure.status < 500
        ? failure.message : "Não foi possível consultar a solicitação agora. Tente novamente.");
    } finally {
      if (request.isCurrent()) setLoading(false);
    }
  }

  return { protocol, result, loading, error, changeProtocol, clearLookup, consult };
}
