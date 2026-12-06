import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import type { EmailSettings, EmailUseRow } from "./email-integration-types";

// The e-mail screen of one scope: the municipality when there is one, the platform alone for the master without it.
export function useEmailSettings(municipalityId: string, master: boolean, enabled: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [settings, setSettings] = useState<EmailSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const activeId = useRef(municipalityId);
  activeId.current = municipalityId;
  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  const reachable = enabled && (Boolean(municipalityId) || master);

  useEffect(() => {
    let cancelled = false;
    setSettings(null);
    setError("");
    if (!reachable) return;
    setLoading(true);
    api.getEmailSettings(municipalityId).then((loaded) => {
      if (!cancelled) setSettings(loaded);
    }).catch((failure) => {
      if (!cancelled) setError(apiErrorMessage(failure, "Não foi possível carregar a integração de e-mail."));
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [municipalityId, reachable, attempt]);

  // The server answers every switch with the whole screen, so the table never drifts from what is stored.
  async function toggle(row: EmailUseRow) {
    if (saving || !municipalityId || !settings) return;
    const scope = municipalityId;
    const turnOn = !(row.active && settings.integrated);
    setSaving(true);
    setError("");
    try {
      const next = await api.setEmailUseActive(scope, row.key, turnOn);
      if (activeId.current === scope) setSettings(next);
    } catch (failure) {
      if (activeId.current === scope) setError(apiErrorMessage(failure, "Não foi possível alterar a mensagem."));
    } finally { setSaving(false); }
  }

  return { settings, loading, saving, error, ready: Boolean(settings), retry, toggle };
}
