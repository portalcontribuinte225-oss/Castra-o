import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Pencil, Save } from "lucide-react";
import { validateNewPassword } from "../../../shared/auth-contract.js";
import { Button } from "../../components/button";
import { CloseButton } from "../../components/close-button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { ConfigField } from "../../components/ui";
import { isValidPhone } from "../../utils";
import { useBackLayer } from "../public-navigation/use-back-layer";
import { registrationContactIssues, tutorDetailsIssues, tutorDetailsPayload, tutorFieldValues } from "../tutor-data/tutor-data";
import type { TutorDetails, TutorForm } from "../tutor-data/tutor-data";
import { TutorFields } from "../tutor-data/tutor-fields";
import type { SessionUser, TutorProfile } from "./auth-types";
import { useTutorProfile } from "./use-tutor-profile";

interface TutorProfileDialogProps {
  returnFocus: HTMLElement;
  onClose: () => void;
  onSaved: (profile: TutorProfile, renewedUser?: SessionUser) => void;
}

export function TutorProfileDialog({ returnFocus, onClose, onSaved }: TutorProfileDialogProps) {
  const titleId = useId();
  const passwordIssueId = `${titleId}-password`;
  const state = useTutorProfile(onSaved);
  const [draft, setDraft] = useState<(TutorForm & { confirmPassword: string }) | null>(null);
  const [notice, setNotice] = useState("");
  const profile = state.profile;
  const savedValues = profile && tutorFieldValues(profile);
  const savedDetails = savedValues && tutorDetailsPayload(savedValues);
  const changes: Partial<TutorDetails> = draft && savedDetails ? Object.fromEntries(
    Object.entries(tutorDetailsPayload(draft)).filter(([field, value]) => value !== savedDetails[field as keyof TutorDetails]),
  ) : {};
  const detailsChanged = Object.keys(changes).length > 0;
  const issues = draft && detailsChanged ? tutorDetailsIssues(draft) : {};
  const { email } = registrationContactIssues(changes.email || "", "", true, false);
  if (email) issues.email = email;
  if (changes.phone && (!isValidPhone(changes.phone) || !/^[1-9]/.test(changes.phone))) {
    issues.phone = "Informe um telefone válido, com DDD.";
  }
  const passwordIssue = draft && (draft.password || draft.confirmPassword) ? validateNewPassword(draft.password) : "";
  const confirmIssue = draft && !passwordIssue && draft.password !== draft.confirmPassword ? "As senhas não conferem." : "";
  const canSave = (detailsChanged || Boolean(draft?.password)) && !state.conflict && !state.saving
    && !Object.keys(issues).length && !passwordIssue && !confirmIssue;
  const passwordDisabled = !draft || state.saving;

  function close() { if (!state.saving) onClose(); }
  useBackLayer(true, close);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (draft && canSave && await state.saveDetails({ ...changes, ...(draft.password ? { password: draft.password } : {}) })) {
      setDraft(null);
      setNotice("Alterações salvas.");
    }
  }

  function cancelEdit() {
    setDraft(null);
    state.clearSaveError();
  }

  return <ConfigDialogBackdrop returnFocus={returnFocus}>
    <section className="prm-dialog tutor-profile-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="prm-dialog-head">
        <h2 id={titleId}>Meu perfil</h2>
        <CloseButton aria-label="Fechar perfil" onClick={close} disabled={state.saving} />
      </header>
      {state.loading ? <p role="status">Carregando seu perfil...</p> : !savedValues ? <>
        <p className="form-error-msg" role="alert">{state.error}</p>
        <Button variant="outline" onClick={state.retry}>Tentar novamente</Button>
      </> : <>
        <form onSubmit={save}>
          <TutorFields values={draft || savedValues} onChange={draft ? (patch) => setDraft((current) => current && { ...current, ...patch }) : undefined}
            disabled={state.saving} issues={issues} requiredFields={["name"]} readOnlyFields={["cpf"]} />
          <div className="prm-section-block">
            <h3 className="prm-section-title">Alterar senha (opcional)</h3>
            <div className="two-column-fields">
              <ConfigField className="prm-field" label="Nova senha" type="password" autoComplete="new-password"
                disabled={passwordDisabled} value={draft?.password || ""} invalid={Boolean(passwordIssue)}
                aria-describedby={passwordIssue ? passwordIssueId : undefined}
                onChange={(password) => setDraft((current) => current && { ...current, password })} />
              <ConfigField className="prm-field" label="Confirmar nova senha" type="password" autoComplete="new-password"
                disabled={passwordDisabled} value={draft?.confirmPassword || ""} invalid={Boolean(confirmIssue)}
                aria-describedby={confirmIssue ? passwordIssueId : undefined}
                onChange={(confirmPassword) => setDraft((current) => current && { ...current, confirmPassword })} />
            </div>
            {(passwordIssue || confirmIssue) && <p className="field-error-message" id={passwordIssueId}>{passwordIssue || confirmIssue}</p>}
          </div>
          {draft && state.error && <p className="form-error-msg" role="alert">{state.error}</p>}
          <div className="tutor-auth-actions">
            {draft ? <>
              <Button type="submit" disabled={!canSave}><Save size={15} aria-hidden="true" />{state.saving ? "Salvando..." : "Salvar alterações"}</Button>
              <Button variant="outline" onClick={cancelEdit} disabled={state.saving}>Cancelar</Button>
              {state.conflict && <Button variant="outline" onClick={() => { cancelEdit(); state.retry(); }}>Recarregar os dados</Button>}
            </> : <Button variant="outline" onClick={() => { setNotice(""); setDraft({ ...savedValues, password: "", confirmPassword: "" }); }}>
              <Pencil size={15} aria-hidden="true" /> Editar dados
            </Button>}
          </div>
        </form>
        {notice && <p className="form-success-msg" role="status">{notice}</p>}
      </>}
    </section>
  </ConfigDialogBackdrop>;
}
