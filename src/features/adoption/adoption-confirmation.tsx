import { useState } from "react";
import { AdoptionProcessAction } from "../../../shared/adoption-contract.js";
import { isValidCpf } from "../../utils";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import { ProcessDialog } from "../process-modal/process-dialog";
import { registrationContactIssues, tutorDetailsIssues, tutorFieldValues } from "../tutor-data/tutor-data";
import { TutorFields } from "../tutor-data/tutor-fields";
import { adoptionPrimaryButtonStyle } from "./adoption-controls";

interface AdoptionConfirmationProps {
  animal: AnyRecord;
  municipalityId: string;
  returnFocus: HTMLButtonElement;
  canScheduleProcedure: boolean;
  onClose: () => void;
  onSaved: (updated: AnyRecord, schedule: boolean) => void;
}

export function AdoptionConfirmation({ animal, municipalityId, returnFocus, canScheduleProcedure, onClose, onSaved }: AdoptionConfirmationProps) {
  const [tutor, setTutor] = useState(() => {
    const saved = animal.adoption_tutor || {};
    const selected = animal.interests?.find(({ id }) => id === animal.selected_interest_id);
    return tutorFieldValues({
      ...saved, name: selected?.name || saved.tutor || "", phone: selected?.phone || saved.phone || "", cpf: selected?.cpf || saved.cpf || "",
    });
  });
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const contactIssues = registrationContactIssues(tutor.email, tutor.phone);
  const issues = { ...tutorDetailsIssues(tutor), ...contactIssues, cpf: isValidCpf(tutor.cpf) ? "" : "Informe um CPF válido." };

  async function save(schedule: boolean) {
    if (saving) return;
    setAttempted(true);
    if (Object.values(issues).some(Boolean)) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api.updateAdoption(animal.id, {
        process_action: AdoptionProcessAction.COMPLETE, adoption_tutor: { ...tutor, tutor: tutor.name },
      }, municipalityId);
      onSaved(updated, schedule);
    } catch (failure) {
      setError(apiErrorMessage(failure, "Não foi possível concluir a adoção."));
    } finally {
      setSaving(false);
    }
  }

  return <ProcessDialog title={`Concluir adoção de ${animal.name || animal.animal_name}`}
    busy={saving} returnFocus={returnFocus} onClose={onClose}
    actions={<>
      <Button variant={canScheduleProcedure ? "outline" : "custom"} className={canScheduleProcedure ? "" : adoptionPrimaryButtonStyle}
        disabled={saving} onClick={() => void save(false)}>{saving ? "Salvando..." : "Concluir adoção"}</Button>
      {canScheduleProcedure && <Button variant="custom" className={adoptionPrimaryButtonStyle} disabled={saving}
        onClick={() => void save(true)}>Concluir e agendar</Button>}
    </>}>
    <TutorFields values={tutor} disabled={saving} requiredFields={["name", "cpf", "phone"]} issues={attempted ? issues : undefined}
      onChange={(patch) => setTutor((current) => ({ ...current, ...patch }))} />
    {error && <p role="alert" className="form-error-msg">{error}</p>}
  </ProcessDialog>;
}
