import { useEffect, useState } from "react";
import { api, ApiError } from "../../api";
import type { AuthChallenge, AuthRequestOptions, TutorContactKind, TutorProfile } from "./auth-types";
import { DeliveryStatus } from "../../../shared/notification-contract.js";
import type { TutorDetails } from "../tutor-data/tutor-data";
import { useAuthOperation } from "./use-auth-operation";

export function useTutorProfile(onChanged: (profile: TutorProfile) => void) {
  const [profile, setProfile] = useState<TutorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [challenge, setChallenge] = useState<AuthChallenge | null>(null);
  const [attempt, setAttempt] = useState(0);
  const operation = useAuthOperation("tutor-profile");
  useEffect(() => {
    const controller = new AbortController();
    setProfile(null); setLoading(true); setError(""); setConflict(false);
    api.getTutorProfile({ signal: controller.signal }).then((data) => { if (!controller.signal.aborted) setProfile(data.profile); })
      .catch(() => { if (!controller.signal.aborted) setError("Não foi possível carregar seu perfil."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  async function run<T>(action: (options: AuthRequestOptions) => Promise<T>, fallback: string): Promise<T | null> {
    if (saving) return null;
    setSaving(true); setError(""); setConflict(false);
    const options = operation.begin();
    try {
      const result = await action(options);
      return options.isCurrent() ? result : null;
    } catch (failure) {
      if (options.isCurrent()) {
        setConflict(failure instanceof ApiError && failure.status === 409);
        setError(failure instanceof ApiError ? failure.message : fallback);
      }
      return null;
    } finally { if (options.isCurrent()) setSaving(false); }
  }

  function applyProfile(next: TutorProfile) {
    setProfile(next);
    onChanged(next);
  }

  async function saveDetails(input: Partial<TutorDetails>) {
    if (!profile) return false;
    const result = await run((options) => api.updateTutorProfile({ ...input, version: profile.version }, options), "Não foi possível salvar seus dados.");
    if (!result) return false;
    applyProfile(result.profile);
    return true;
  }

  async function requestCode(kind: TutorContactKind, value: string, currentPassword: string) {
    const result = await run((options) => api.requestContactChallenge({ kind, value, currentPassword }, options), "Não foi possível enviar o código.");
    if (!result) return false;
    setChallenge(result);
    if (!result.delivery?.some((delivery) => delivery.status === DeliveryStatus.SENT)) {
      setError("O envio do código não foi confirmado. Aguarde o intervalo e tente novamente.");
    }
    return true;
  }

  async function confirm(code: string) {
    if (!challenge) return false;
    const result = await run((options) => api.confirmContactChallenge(challenge.challengeId, code, options), "Não foi possível confirmar o contato.");
    if (!result) return false;
    applyProfile(result.profile);
    setChallenge(null);
    return true;
  }

  function cancel() {
    setChallenge(null); setError(""); setConflict(false);
  }

  return { profile, loading, saving, error, conflict, challenge, saveDetails, requestCode, confirm, cancel, retry: () => setAttempt((current) => current + 1) };
}
