import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { CONFIG_KEYS } from "../../domain";
import type { WhatsappFlowCheck } from "./whatsapp-integration-types";
import type { useWhatsappCredentials } from "./use-whatsapp-credentials";

type Credentials = ReturnType<typeof useWhatsappCredentials>;

const FLOW_ID_PATTERN = /^\d{5,30}$/;

const failure = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

// The START of the municipality (on, with the published Flow it sends) and the verification of that Flow with the Meta. Saving goes
// through the WhatsApp configuration, where the server checks the Flow before turning the START on.
export function useWhatsappStart(municipalityId: string, credentials: Credentials) {
  const savedFlowId = String(credentials.settings.start?.flowId || "");
  const [enabled, setEnabled] = useState(Boolean(savedFlowId));
  const [flowId, setFlowIdValue] = useState(savedFlowId);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [checking, setChecking] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [check, setCheck] = useState<WhatsappFlowCheck | null>(null);
  const [checkError, setCheckError] = useState("");
  const scope = useRef(municipalityId);
  scope.current = municipalityId;

  useEffect(() => {
    setEnabled(Boolean(savedFlowId));
    setFlowIdValue(savedFlowId);
    setSaveStatus("");
    setCheck(null);
    setCheckError("");
  }, [municipalityId, savedFlowId, credentials.ready]);

  const validFlowId = FLOW_ID_PATTERN.test(flowId.trim());
  const changed = enabled !== Boolean(savedFlowId) || (enabled && flowId.trim() !== savedFlowId);

  function setFlowId(value: string) {
    setFlowIdValue(value.replace(/\D/g, ""));
    setCheck(null);
  }

  async function save() {
    if (saving || !credentials.ready || (enabled && !validFlowId)) return;
    const captured = municipalityId;
    setSaving(true);
    setSaveStatus("Salvando...");
    try {
      const stored = await api.setConfig(CONFIG_KEYS.whatsapp, { start: enabled ? { flowId: flowId.trim() } : null }, municipalityId);
      if (scope.current !== captured) return;
      credentials.setSettings((current) => ({ ...current, start: stored?.value?.start }));
      setSaveStatus(enabled ? "START ligado." : "START desligado.");
    } catch (error) {
      if (scope.current === captured) setSaveStatus(`Não foi possível salvar: ${failure(error, "tente novamente.")}`);
    } finally {
      if (scope.current === captured) setSaving(false);
    }
  }

  async function run(action: () => Promise<WhatsappFlowCheck>, setBusy: (busy: boolean) => void, fallback: string) {
    const captured = municipalityId;
    setBusy(true);
    setCheckError("");
    try {
      const result = await action();
      if (scope.current === captured) setCheck(result);
    } catch (error) {
      if (scope.current === captured) setCheckError(failure(error, fallback));
    } finally {
      if (scope.current === captured) setBusy(false);
    }
  }

  return {
    enabled, setEnabled, flowId, setFlowId, validFlowId, changed, saving, saveStatus, save, check, checkError, checking, registering,
    verify: () => run(() => api.checkWhatsappFlow(municipalityId, flowId.trim()), setChecking, "Não foi possível verificar o Flow."),
    registerKey: () => run(() => api.registerWhatsappFlowKey(municipalityId, flowId.trim()), setRegistering, "Não foi possível cadastrar a chave no número."),
  };
}
