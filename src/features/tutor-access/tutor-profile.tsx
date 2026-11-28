import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Pencil, Save } from "lucide-react";
import { ContactKind } from "../../../shared/auth-contract.js";
import { Button } from "../../components/button";
import { CloseButton } from "../../components/close-button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { useBackLayer } from "../public-navigation/use-back-layer";
import { tutorDetailsIssues, tutorDetailsPayload, tutorFieldValues } from "../tutor-data/tutor-data";
import type { TutorFieldsValues } from "../tutor-data/tutor-data";
import { TutorFields } from "../tutor-data/tutor-fields";
import type { SessionUser, TutorContactKind, TutorProfile } from "./auth-types";
import { PasswordChangeForm } from "./password-change-form";
import { TutorContactForm } from "./tutor-contact-form";
import { useTutorProfile } from "./use-tutor-profile";

interface TutorProfileDialogProps {
  returnFocus: HTMLElement;
  onClose: () => void;
  onProfileChanged: (profile: TutorProfile) => void;
  onPasswordChanged: (user: SessionUser) => void;
}

export function TutorProfileDialog({ returnFocus, onClose, onProfileChanged, onPasswordChanged }: TutorProfileDialogProps) {
  const titleId = useId();
  const state = useTutorProfile(onProfileChanged);
  const [draft, setDraft] = useState<TutorFieldsValues | null>(null);
  const [contact, setContact] = useState<TutorContactKind | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const working = state.saving || passwordBusy;
  const sectionOpen = Boolean(draft || contact || passwordOpen);
  const profile = state.profile;
  const issues = draft ? tutorDetailsIssues(draft) : {};
  const payload = draft ? tutorDetailsPayload(draft) : null;
  const changed = payload && profile && JSON.stringify(payload) !== JSON.stringify(tutorDetailsPayload(profile));
  const canSave = changed && !state.conflict && !working && !Object.keys(issues).length;

  function close() { if (!working) onClose(); }
  useBackLayer(true, close);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (canSave && payload && await state.saveDetails(payload)) {
      setDraft(null);
      setNotice("Dados atualizados.");
    }
  }

  function cancelSection() {
    setDraft(null);
    setContact(null);
    setPasswordOpen(false);
    state.cancel();
  }

  function contactAction(kind: TutorContactKind, label: string, verified: boolean, value: string) {
    const action = !value ? "Adicionar" : verified ? "Alterar" : "Confirmar ou alterar";
    return <div className="tutor-profile-contact">
      <span>{!value ? "Não informado" : verified ? "Confirmado" : "Não confirmado"}</span>
      <Button variant="outline" disabled={sectionOpen || working} onClick={() => { setNotice(""); setContact(kind); }}>{action} {label}</Button>
    </div>;
  }

  return <ConfigDialogBackdrop returnFocus={returnFocus}>
    <section className="prm-dialog tutor-profile-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="prm-dialog-head">
        <h2 id={titleId}>Meu perfil</h2>
        <CloseButton aria-label="Fechar perfil" onClick={close} disabled={working} />
      </header>
      {state.loading ? <p role="status">Carregando seu perfil...</p> : !profile ? <>
        <p className="form-error-msg" role="alert">{state.error}</p>
        <Button variant="outline" onClick={state.retry}>Tentar novamente</Button>
      </> : <>
        <form onSubmit={save}>
          <TutorFields values={draft || tutorFieldValues(profile)} onChange={draft ? (patch) => setDraft((current) => current && { ...current, ...patch }) : undefined}
            disabled={working} issues={issues} requiredFields={["name"]} readOnlyFields={["cpf", "email", "phone"]}
            contactActions={{
              email: contactAction(ContactKind.EMAIL, "e-mail", profile.emailVerified, profile.email),
              phone: contactAction(ContactKind.PHONE, "telefone", profile.phoneVerified, profile.phone),
            }} />
          {draft && state.error && <p className="form-error-msg" role="alert">{state.error}</p>}
          <div className="tutor-auth-actions">
            {draft ? <>
              <Button type="submit" disabled={!canSave}><Save size={15} aria-hidden="true" />{state.saving ? "Salvando..." : "Salvar alterações"}</Button>
              <Button variant="outline" onClick={cancelSection} disabled={working}>Cancelar</Button>
              {state.conflict && <Button variant="outline" onClick={() => { cancelSection(); state.retry(); }}>Recarregar os dados</Button>}
            </> : <Button variant="outline" disabled={sectionOpen || working} onClick={() => { setNotice(""); setDraft(tutorFieldValues(profile)); }}>
              <Pencil size={15} aria-hidden="true" /> Editar dados
            </Button>}
          </div>
        </form>
        {contact && <TutorContactForm kind={contact} savedValue={profile[contact]} state={state} onCancel={cancelSection}
          onConfirmed={() => { cancelSection(); setNotice("Contato confirmado."); }} />}
        <div className="prm-section-block">
          {passwordOpen ? <PasswordChangeForm external embedded onBusy={setPasswordBusy} onCancel={cancelSection}
            onChanged={(user) => { onPasswordChanged(user); cancelSection(); setNotice("Senha alterada. As sessões anteriores foram encerradas."); }} />
            : <Button variant="outline" disabled={sectionOpen || working} onClick={() => { setNotice(""); setPasswordOpen(true); }}>Alterar senha</Button>}
        </div>
        {notice && <p className="form-success-msg" role="status">{notice}</p>}
      </>}
    </section>
  </ConfigDialogBackdrop>;
}
