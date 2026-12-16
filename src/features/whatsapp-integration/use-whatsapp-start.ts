import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { CONFIG_KEYS } from "../../domain";
import type { WhatsappFlowCheck } from "./whatsapp-integration-types";
import type { useWhatsappCredentials } from "./use-whatsapp-credentials";

type Credentials = ReturnType<typeof useWhatsappCredentials>;

const FLOW_ID_PATTERN = /^\d{5,30}$/;

const failure = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

// The START of the municipality (on, with an optional published Flow) and the verification of that Flow with the Meta. Saving goes
// through the WhatsApp configuration, where the server checks a Flow, when there is one, before turning the START on.
export function useWhatsappStart(municipalityId: string, credentials: Credentials) {
  const savedEnabled = Boolean(credentials.settings.start);
  const savedFlowId = String(credentials.settings.start?.flowId || "");
  const [enabled, setEnabled] = useState(savedEnabled);
  const [flowId, setFlowIdValue] = useState(savedFlowId);
  const [publishing, setPublishing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [checking, setChecking] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [check, setCheck] = useState<WhatsappFlowCheck | null>(null);
  const [checkError, setCheckError] = useState("");
  const scope = useRef(municipalityId);
  scope.current = municipalityId;

  useEffect(() => {
    setEnabled(savedEnabled);
    setFlowIdValue(savedFlowId);
    setSaveStatus("");
    setCheck(null);
    setCheckError("");
  }, [municipalityId, savedEnabled, savedFlowId, credentials.ready]);

  const validFlowId = FLOW_ID_PATTERN.test(flowId.trim());
  // The Flow is optional; one that was typed must be valid.
  const savableFlowId = !flowId.trim() || validFlowId;
  const changed = enabled !== savedEnabled || (enabled && flowId.trim() !== savedFlowId);

  function setFlowId(value: string) {
    setFlowIdValue(value.replace(/\D/g, ""));
    setCheck(null);
  }

  async function save() {
    if (saving || !credentials.ready || (enabled && !savableFlowId)) return;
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
    enabled, setEnabled, flowId, setFlowId, validFlowId, savableFlowId, changed, saving, saveStatus, save, check, checkError, checking, registering,
    publishing,
    publish: () => run(() => api.publishWhatsappFlow(municipalityId, flowId.trim()), setPublishing, "Verifique o status do Flow na Meta."),
    verify: () => run(() => api.checkWhatsappFlow(municipalityId, flowId.trim()), setChecking, "Não foi possível verificar o Flow."),
    registerKey: () => run(() => api.registerWhatsappFlowKey(municipalityId, flowId.trim()), setRegistering, "Não foi possível cadastrar a chave no número."),
  };
}
