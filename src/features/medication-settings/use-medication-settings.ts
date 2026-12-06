import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, apiErrorMessage } from "../../api";
import { medicationInput, newMedication } from "./medication-draft";
import type { Medication, MedicationCatalog, MedicationDraft, MedicationErrors } from "./medication-types";

export function useMedicationSettings(municipalityId: string) {
  const [catalog, setCatalog] = useState<MedicationCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState<MedicationDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [details, setDetails] = useState<MedicationErrors>({});
  const loadRequest = useRef<AbortController>();
  const saveRequest = useRef<AbortController>();

  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const request = new AbortController();
    loadRequest.current = request;
    setLoading(true);
    setLoadError("");
    try {
      const data = await api.getMedicationCatalog(municipalityId, request.signal);
      if (!request.signal.aborted) setCatalog(data);
    } catch (reason) {
      if (!request.signal.aborted) setLoadError(apiErrorMessage(reason, "Não foi possível carregar os medicamentos."));
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [municipalityId]);

  useEffect(() => {
    void load();
    return () => {
      loadRequest.current?.abort();
      saveRequest.current?.abort();
    };
  }, [load]);

  function clearFeedback() {
    setMessage("");
    setError("");
    setDetails({});
  }

  function open(medication?: Medication) {
    setDraft(medication ?? newMedication());
    setDirty(!medication || medication.rules.some(({ scopeReviewRequired }) => scopeReviewRequired));
    clearFeedback();
  }

  function close() {
    if (saveRequest.current) return;
    setDraft(null);
    clearFeedback();
  }

  function change(patch: Partial<MedicationDraft>) {
    setDraft((current) => current && { ...current, ...patch });
    setDirty(true);
    clearFeedback();
  }

  async function persist(ruleIds?: string[]) {
    if (!draft || saveRequest.current || (ruleIds && (dirty || draft.version === null || !catalog?.canApprove))) return;
    const request = new AbortController();
    saveRequest.current = request;
    setSaving(true);
    clearFeedback();
    try {
      const saved = ruleIds
        ? await api.approveMedicationRules(municipalityId, draft.id, draft.version, ruleIds, request.signal)
        : await api.saveMedication(municipalityId, draft.id, medicationInput(draft), request.signal);
      if (request.signal.aborted) return;
      setCatalog((current) => {
        if (!current) return current;
        const medications = current.medications.some(({ id }) => id === saved.id)
          ? current.medications.map((item) => item.id === saved.id ? saved : item)
          : [...current.medications, saved];
        return { ...current, medications };
      });
      setDraft(saved);
      setDirty(false);
      setMessage(ruleIds ? "Regras aprovadas." : "Medicamento salvo.");
    } catch (reason) {
      if (request.signal.aborted) return;
      setError(apiErrorMessage(reason, "Não foi possível atualizar o medicamento."));
      if (reason instanceof ApiError && reason.status === 400 && reason.details && typeof reason.details === "object") {
        setDetails(reason.details as MedicationErrors);
      }
      if (reason instanceof ApiError && (reason.status === 404 || reason.status === 409)) void load();
    } finally {
      if (saveRequest.current === request) saveRequest.current = undefined;
      if (!request.signal.aborted) setSaving(false);
    }
  }

  return { catalog, loading, loadError, draft, dirty, saving, message, error, details, open, close, change, persist, reload: load };
}
