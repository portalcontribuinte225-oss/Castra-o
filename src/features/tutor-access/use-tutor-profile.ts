import { useEffect, useState } from "react";
import { api, ApiError } from "../../api";
import type { SessionUser, TutorProfile, TutorProfileChanges } from "./auth-types";
import { useAuthOperation } from "./use-auth-operation";

export function useTutorProfile(onSaved: (profile: TutorProfile, renewedUser?: SessionUser) => void) {
  const [profile, setProfile] = useState<TutorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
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

  async function saveDetails(changes: TutorProfileChanges) {
    if (!profile || saving) return false;
    setSaving(true); setError(""); setConflict(false);
    const options = operation.begin();
    try {
      const result = await api.updateTutorProfile({ ...changes, version: profile.version }, options);
      if (!options.isCurrent()) return false;
      setProfile(result.profile);
      onSaved(result.profile, result.session?.user);
      return true;
    } catch (failure) {
      if (options.isCurrent()) {
        setConflict(failure instanceof ApiError && failure.status === 409);
        setError(failure instanceof ApiError ? failure.message : "Não foi possível salvar seus dados.");
      }
      return false;
    } finally { if (options.isCurrent()) setSaving(false); }
  }

  function clearSaveError() {
    setError(""); setConflict(false);
  }

  return { profile, loading, saving, error, conflict, saveDetails, clearSaveError, retry: () => setAttempt((current) => current + 1) };
}
