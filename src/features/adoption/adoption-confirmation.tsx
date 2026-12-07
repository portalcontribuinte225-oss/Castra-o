import { useId, useRef, useState } from "react";
import { tutorAddressOf } from "../../../shared/tutor-address.js";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { useModalFocus } from "../../components/modal-focus";
import { ConfigField, configFieldStyle, configTextareaStyle } from "../../components/ui";
import type { AnyRecord } from "../../types";
import { tutorFieldValues } from "../tutor-data/tutor-data";
import { TutorFields } from "../tutor-data/tutor-fields";
import { adoptionPrimaryButtonStyle } from "./adoption-controls";
import { AdoptionProcessAction } from "../../../shared/adoption-contract.js";

interface AdoptionConfirmationProps {
  animal: AnyRecord;
  municipalityId: string;
  returnFocus: HTMLButtonElement;
  onClose: () => void;
  onSaved: (updated: AnyRecord) => void;
}

export function AdoptionConfirmation({ animal, municipalityId, returnFocus, onClose, onSaved }: AdoptionConfirmationProps) {
  const [adoptionModalForm, setAdoptionModalForm] = useState(() => {
    const empty = {
      name: "", cpf: "", cep: "", address: "", neighborhood: "", city: "", state: "", email: "", phone: "",
      procedimentos: "", doencas: "", alergias: "", comportamento: "", vacinas: "",
    };
    const tutor = animal.adoption_tutor || {};
    const selected = animal.interests?.find(({ id }) => id === animal.selected_interest_id);
    return {
      ...empty,
      ...tutorFieldValues({ ...empty, ...tutor, ...tutorAddressOf(tutor), name: selected?.name || tutor.tutor || "", phone: selected?.phone || tutor.phone || "", cpf: selected?.cpf || tutor.cpf || "" }),
      microchip: animal.animal_microchip || "",
      adopted_at: new Date().toISOString().slice(0, 10),
    };
  });
  const [adoptionModalStep, setAdoptionModalStep] = useState(0);
  const [isSavingAdoption, setIsSavingAdoption] = useState(false);
  const [formError, setFormError] = useState("");
  const confirmLayer = useRef<HTMLDivElement>(null);
  const confirmTitle = useId();
  const confirmPanel = useId();
  useModalFocus(confirmLayer, true, returnFocus);

  function closeAdoptionConfirmModal() {
    if (!isSavingAdoption) onClose();
  }

  function updateAdoptionModalForm(field, value) {
    setAdoptionModalForm((prev) => ({ ...prev, [field]: value }));
  }

  async function submitAdoptionConfirm() {
    if (isSavingAdoption) return;
    setIsSavingAdoption(true);
    setFormError("");
    try {
      const patch = {
        process_action: AdoptionProcessAction.COMPLETE,
        animal_microchip: adoptionModalForm.microchip,
        adopted_at: adoptionModalForm.adopted_at ? new Date(adoptionModalForm.adopted_at + "T12:00:00").toISOString() : new Date().toISOString(),
        adoption_tutor: {
          tutor: adoptionModalForm.name,
          cpf: adoptionModalForm.cpf,
          cep: adoptionModalForm.cep,
          address: adoptionModalForm.address,
          neighborhood: adoptionModalForm.neighborhood,
          city: adoptionModalForm.city,
          state: adoptionModalForm.state,
          email: adoptionModalForm.email,
          phone: adoptionModalForm.phone,
        },
        adoption_notes: adoptionModalForm.procedimentos,
      };
      const updated = await api.updateAdoption(animal.id, patch, municipalityId);
      onSaved(updated);
    } catch (err) {
      setFormError(apiErrorMessage(err, "Não foi possível confirmar a adoção."));
    } finally {
      setIsSavingAdoption(false);
    }
  }

  return (
    <div className="modal-backdrop" ref={confirmLayer} data-managed-dialog="" onMouseDown={(e) => { if (e.target === e.currentTarget) closeAdoptionConfirmModal(); }}>
      <Card className="auth-modal adoption-confirm-modal" role="dialog" aria-modal="true" aria-labelledby={confirmTitle} aria-busy={isSavingAdoption}>
        <header className="modal-header">
          <div className="modal-header-text">
            <h2 id={confirmTitle}>Confirmar adoção - {animal.name || animal.animal_name}</h2>
          </div>
          <CloseButton onClick={closeAdoptionConfirmModal} disabled={isSavingAdoption} />
        </header>

        <div className="tw:flex tw:flex-wrap tw:gap-1.5 tw:border-b tw:border-card-border tw:px-4 tw:pb-3" role="tablist" aria-label="Etapas da adoção" onKeyDown={(event) => {
          const next = { ArrowLeft: (adoptionModalStep + 2) % 3, ArrowRight: (adoptionModalStep + 1) % 3, Home: 0, End: 2 }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          setAdoptionModalStep(next);
          event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
        }}>
          {["Tutor", "Procedimentos", "Dados do Animal"].map((label, index) => (
            <Button
              key={label}
              variant="custom"
              role="tab"
              id={`${confirmPanel}-${index}`}
              tabIndex={index === adoptionModalStep ? 0 : -1}
              aria-controls={confirmPanel}
              aria-selected={index === adoptionModalStep}
              className="tw:border-card-border tw:bg-card-surface tw:font-medium tw:text-ui-text tw:aria-selected:border-ui-accent tw:aria-selected:bg-ui-accent-soft tw:aria-selected:text-ui-accent-strong"
              onClick={() => setAdoptionModalStep(index)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="adoption-confirm-body" role="tabpanel" id={confirmPanel} aria-labelledby={`${confirmPanel}-${adoptionModalStep}`}>
          {adoptionModalStep === 0 && (
            <div className="adoption-confirm-panel">
              <TutorFields values={adoptionModalForm} disabled={isSavingAdoption}
                onChange={(patch) => setAdoptionModalForm((current) => ({ ...current, ...patch }))} />
              <ConfigField label="Microchip *" value={adoptionModalForm.microchip} onChange={(value) => updateAdoptionModalForm("microchip", value)} />
            </div>
          )}

          {adoptionModalStep === 1 && (
            <div className="adoption-confirm-panel">
              <ConfigField label="Data da adoção" value={adoptionModalForm.adopted_at} onChange={(v) => updateAdoptionModalForm("adopted_at", v)} type="date" />
              <label className={configFieldStyle}>
                Procedimentos realizados
                <textarea
                  className={`${configTextareaStyle} tw:min-h-[130px] tw:resize-y`}
                  value={adoptionModalForm.procedimentos}
                  onChange={(e) => updateAdoptionModalForm("procedimentos", e.target.value)}
                  placeholder="Descreva os procedimentos realizados, observações e encaminhamentos..."
                  rows={6}
                />
              </label>
            </div>
          )}

          {adoptionModalStep === 2 && (
            <div className="adoption-confirm-panel">
              <label className={configFieldStyle}>
                Doenças pré-existentes
                <textarea
                  className={`${configTextareaStyle} tw:min-h-[130px] tw:resize-y`}
                  value={adoptionModalForm.doencas}
                  onChange={(e) => updateAdoptionModalForm("doencas", e.target.value)}
                  placeholder="Ex: diabetes, displasia, cardiopatia..."
                  rows={2}
                />
              </label>
              <label className={configFieldStyle}>
                Alergias conhecidas
                <textarea
                  className={`${configTextareaStyle} tw:min-h-[130px] tw:resize-y`}
                  value={adoptionModalForm.alergias}
                  onChange={(e) => updateAdoptionModalForm("alergias", e.target.value)}
                  placeholder="Ex: alergia a penicilina, sensibilidade a frango..."
                  rows={2}
                />
              </label>
              <label className={configFieldStyle}>
                Vacinas aplicadas
                <textarea
                  className={`${configTextareaStyle} tw:min-h-[130px] tw:resize-y`}
                  value={adoptionModalForm.vacinas}
                  onChange={(e) => updateAdoptionModalForm("vacinas", e.target.value)}
                  placeholder="Ex: V8, antirrábica, giárdia..."
                  rows={2}
                />
              </label>
              <label className={configFieldStyle}>
                Comportamento
                <textarea
                  className={`${configTextareaStyle} tw:min-h-[130px] tw:resize-y`}
                  value={adoptionModalForm.comportamento}
                  onChange={(e) => updateAdoptionModalForm("comportamento", e.target.value)}
                  placeholder="Ex: sociável com crianças, não convive com outros animais, tímido..."
                  rows={2}
                />
              </label>
            </div>
          )}
        </div>

        <div className="adoption-confirm-footer">
          {formError && <p role="alert" className="form-error">{formError}</p>}
          <Button variant="custom" className={adoptionPrimaryButtonStyle} onClick={submitAdoptionConfirm} disabled={isSavingAdoption || !adoptionModalForm.microchip.trim()}>
            {isSavingAdoption ? "Salvando..." : "Confirmar adoção"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
