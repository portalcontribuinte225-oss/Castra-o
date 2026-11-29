import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Save } from "lucide-react";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { hasTutorChanges, tutorFormIssues } from "./tutor-data";
import type { TutorData } from "./tutor-data";
import { TutorFields } from "./tutor-fields";
import { useTutorData } from "./use-tutor-data";

interface TutorDataTabProps {
  requestId: string;
  municipalityId: string;
  // The neighborhoods the municipality registered; with none the neighborhood is typed.
  neighborhoodNames: string[];
  readOnly: boolean;
  busy?: boolean;
  onBusy?: (busy: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSaved?: (tutor: TutorData) => void | Promise<void>;
  // Where the save button goes: the fixed footer of the process.
  actionsSlot: HTMLElement | null;
}

// The "Dados do tutor" tab of the attendance: the staff corrects the tutor's data and may set a new password for the account.
export function TutorDataTab({ requestId, municipalityId, neighborhoodNames, readOnly, busy = false, onBusy, onDirtyChange, onSaved, actionsSlot }: TutorDataTabProps) {
  const formId = useId();
  const [editing, setEditing] = useState(false);
  const { tutor, form, loading, error, saving, saveError, conflict, notice, change, save, retry } = useTutorData(requestId, municipalityId, onSaved);
  if (loading && !tutor) return <p className="prm-muted-note" role="status">Carregando os dados do tutor...</p>;
  if (error) return <div className="prm-section"><p className="form-error" role="alert">{error}</p><Button variant="outline" onClick={retry}>Tentar novamente</Button></div>;
  if (!tutor || !form) return <p className="prm-muted-note">Esta solicitação não tem um tutor com acesso cadastrado.</p>;
  const contactOnly = tutor.contactOnly === true;
  const issues = tutorFormIssues(form, contactOnly);
  const invalid = Object.keys(issues).length > 0;
  const locked = readOnly || busy || saving || !editing;
  const canSave = !locked && !conflict && !invalid && hasTutorChanges(tutor, form);
  function changeDraft(patch: Parameters<typeof change>[0]) {
    onDirtyChange?.(hasTutorChanges(tutor, { ...form, ...patch }));
    change(patch);
  }
  function stopEditing() {
    setEditing(false);
    onDirtyChange?.(false);
  }
  async function submit() {
    if (!canSave) return;
    onBusy?.(true);
    try { if (await save()) stopEditing(); } finally { onBusy?.(false); }
  }
  return (
    <form id={formId} className="prm-section prm-tutor-data" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      {contactOnly && <p className="prm-section-block prm-muted-note">O tutor ainda não se identificou nesta solicitação.</p>}
      <TutorFields values={form} onChange={editing && !readOnly ? changeDraft : undefined} disabled={locked}
        readOnlyFields={contactOnly ? [] : ["cpf"]} requiredFields={contactOnly ? [] : ["name", "phone"]}
        issues={issues} neighborhoodNames={neighborhoodNames} />
      {!readOnly && !contactOnly && !tutor.hasAccess && <p className="prm-muted-note">Este tutor ainda não tem acesso ao sistema.</p>}
      {!readOnly && editing && tutor.hasAccess && (
        <div className="prm-section-block">
          <p className="prm-section-title">Acesso</p>
          <label className="prm-field">
            <span>Nova senha</span>
            <Input type="password" autoComplete="new-password" value={form.password} disabled={saving} aria-invalid={issues.password ? true : undefined} aria-describedby={`${formId}-password-hint`} placeholder="Deixe em branco para manter a senha atual" onChange={(event) => changeDraft({ password: event.target.value })} />
            <small id={`${formId}-password-hint`}>O tutor passa a entrar com esta senha, sem precisar trocá-la.</small>
          </label>
          {issues.password && <small className="field-error-message">{issues.password}</small>}
        </div>
      )}
      {saveError && <p className="form-error-msg" role="alert">{saveError}</p>}
      {conflict && <Button variant="outline" onClick={() => { stopEditing(); retry(); }}>Recarregar os dados</Button>}
      {notice && <p className="form-success-msg" role="status">{notice}</p>}
      {!readOnly && actionsSlot && createPortal(editing
        ? <Button type="submit" form={formId} disabled={!canSave}><Save size={15} aria-hidden="true" /> {saving ? "Salvando..." : "Salvar alterações"}</Button>
        : <Button disabled={busy} onClick={() => setEditing(true)}><Pencil size={15} aria-hidden="true" /> Editar dados</Button>, actionsSlot)}
    </form>
  );
}
