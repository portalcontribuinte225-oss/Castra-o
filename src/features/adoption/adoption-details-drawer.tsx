import { useState, type RefObject } from "react";
import { CheckCircle2, Edit3, HeartHandshake, PawPrint } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import type { AnyRecord } from "../../types";
import { fieldControlStyle } from "../../components/input";
import { adoptionPrimaryButtonStyle } from "./adoption-controls";
import { formatAdoptionDate, getAdoptionDaysInProgram, getAdoptionInterestList, getAdoptionStatusView, getAnimalGradient, getAnimalMainPhoto } from "./adoption-model";
import { AdoptionInterestStatus, AdoptionProcessAction, AdoptionStatus } from "../../../shared/adoption-contract.js";

interface AdoptionDetailsDrawerProps {
  animal: AnyRecord;
  drawerLayer: RefObject<HTMLDivElement>;
  canManageAdoptions: boolean;
  isLoadingInterests: boolean;
  isRemovingInterest: boolean;
  interestsError: string;
  processBusy: boolean;
  onClose: () => void;
  onEdit: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onConfirm: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onStart: (animal: AnyRecord, interestId: string) => Promise<void>;
  onCancel: (animal: AnyRecord, reason: string) => Promise<void>;
  onRemoveInterest: (animalId: string, interestId: string) => void;
}

export function AdoptionDetailsDrawer({
  animal, drawerLayer, canManageAdoptions, isLoadingInterests, isRemovingInterest, interestsError,
  onClose, onEdit, onConfirm, onStart, onCancel, onRemoveInterest, processBusy,
}: AdoptionDetailsDrawerProps) {
  const [candidate, setCandidate] = useState("");
  const [canceling, setCanceling] = useState(false);
  const [reason, setReason] = useState("");
  const statusView = getAdoptionStatusView(animal);
  const interestList = getAdoptionInterestList(animal);
  const interestCount = isLoadingInterests || (interestsError && !interestList.length) ? null : interestList.length;
  const daysInProgram = getAdoptionDaysInProgram(animal);
  const mainPhoto = getAnimalMainPhoto(animal);
  const displayName = animal.name || animal.animal_name || "Animal";
  const available = !animal.status || animal.status === AdoptionStatus.AVAILABLE;
  const inProgress = animal.status === AdoptionStatus.IN_PROGRESS;
  const history = Array.isArray(animal.process_history) ? animal.process_history : [];
  const actionLabels = { [AdoptionProcessAction.START]: "Adoção iniciada", [AdoptionProcessAction.CANCEL]: "Processo cancelado", [AdoptionProcessAction.COMPLETE]: "Adoção concluída" };
  return (
    <div className="adoption-drawer-layer tw:z-[300]" ref={drawerLayer} data-managed-dialog="">
      <div className="adoption-drawer-scrim" aria-hidden="true" onClick={onClose} />
      <aside className="adoption-drawer" role="dialog" aria-modal="true" aria-label={`Ficha de ${displayName}`}>
        <div className={`adoption-drawer-photo ${getAnimalGradient(animal)}`}>
          {mainPhoto ? <img src={mainPhoto} alt={displayName} /> : <PawPrint size={48} />}
          <div className="tw:absolute tw:right-3 tw:top-3">
            <CloseButton onClick={onClose} aria-label="Fechar ficha" />
          </div>
          <span className={`adoption-card-status ${statusView.className}`}>{statusView.label}</span>
        </div>
        <div className="adoption-drawer-body">
          <h2>{displayName}</h2>
          <p>{[animal.species, animal.sex, animal.age].filter(Boolean).join(" - ") || "Dados básicos não informados"}</p>
          <div className="adoption-drawer-facts">
            <Card className="tw:min-w-0 tw:px-3 tw:py-2"><small>Interesses</small><strong>{interestCount ?? "—"}</strong></Card>
            <Card className="tw:min-w-0 tw:px-3 tw:py-2"><small>No programa</small><strong>{daysInProgram !== null ? `${daysInProgram} dias` : "--"}</strong></Card>
            <Card className="tw:min-w-0 tw:px-3 tw:py-2"><small>Microchip</small><strong>{animal.animal_microchip || animal.microchip || "--"}</strong></Card>
            <Card className="tw:min-w-0 tw:px-3 tw:py-2"><small>Status</small><strong>{statusView.label}</strong></Card>
          </div>
          {(animal.tone || animal.description) && (
            <div className="adoption-drawer-section">
              <h3>Perfil</h3>
              <p>{animal.tone || animal.description}</p>
            </div>
          )}
          <div className="adoption-drawer-section">
            <div className="adoption-drawer-section-header">
              <h3>Interessados</h3>
              {interestCount !== null && <span>{interestCount}</span>}
            </div>
            <div className="adoption-drawer-interests">
              {isLoadingInterests && <p role="status">Carregando interessados...</p>}
              {interestsError && <p className="form-error" role="alert">{interestsError}</p>}
              {interestCount === 0 && <p role="status">Nenhum interessado ainda.</p>}
              {interestList.map((item) => (
                <Card className="adoption-drawer-interest" key={item.id}>
                  <strong>{item.name || "Interessado"}</strong>
                  <span>{item.phone || "Telefone não informado"}</span>
                  {(animal.selected_interest_id === item.id || item.status === AdoptionInterestStatus.SELECTED) && <small>Interessado selecionado</small>}
                  {item.status === AdoptionInterestStatus.NOT_SELECTED && <small>Não selecionado</small>}
                  {item.visit_date && <small>Visita: {formatAdoptionDate(item.visit_date)}</small>}
                  {canManageAdoptions && animal.status !== AdoptionStatus.ADOPTED && animal.selected_interest_id !== item.id && (
                    <Button variant="danger" className="tw:mt-1 tw:justify-self-start" disabled={isLoadingInterests || isRemovingInterest} onClick={() => onRemoveInterest(animal.id, item.id)}>
                      Remover
                    </Button>
                  )}
                </Card>
              ))}
            </div>
          </div>
          {canManageAdoptions && available && interestList.length > 0 && <label className="tw:grid tw:gap-1 tw:text-sm">
            Interessado para adoção
            <select className={fieldControlStyle} value={candidate} onChange={(event) => setCandidate(event.target.value)} disabled={processBusy}>
              <option value="">Selecione um interessado</option>
              {interestList.map(({ id, name, phone }) => <option key={id} value={id}>{[name, phone].filter(Boolean).join(" · ")}</option>)}
            </select>
          </label>}
          {canManageAdoptions && inProgress && canceling && <label className="tw:grid tw:gap-1 tw:text-sm">
            Motivo do cancelamento *
            <textarea className={fieldControlStyle} value={reason} maxLength={2000} rows={3} required disabled={processBusy}
              onChange={(event) => setReason(event.target.value)} />
          </label>}
          {history.length > 0 && <div className="adoption-drawer-section">
            <h3>Histórico da adoção</h3>
            <ul className="tw:m-0 tw:grid tw:gap-2 tw:pl-4">
              {[...history].reverse().map(({ action, at, userName, reason: note }, index) => <li key={`${action}-${at}-${index}`}>
                {actionLabels[action]} · {formatAdoptionDate(at)}{userName && ` · ${userName}`}{note && <p className="tw:m-0">{note}</p>}
              </li>)}
            </ul>
          </div>}
        </div>
        {canManageAdoptions && (
          <div className="adoption-drawer-actions tw:flex-wrap">
            <Button variant="outline" className="tw:flex-1" onClick={(event) => onEdit(animal, event.currentTarget)}><Edit3 size={15} aria-hidden="true" /> Editar ficha</Button>
            {available && <Button variant="custom" className={`${adoptionPrimaryButtonStyle} tw:flex-1`}
              disabled={processBusy || isLoadingInterests || !interestList.some(({ id }) => id === candidate)}
              onClick={() => { setCanceling(false); setReason(""); void onStart(animal, candidate); }}><HeartHandshake size={15} aria-hidden="true" /> Iniciar adoção</Button>}
            {inProgress && (canceling ? <>
              <Button variant="outline" disabled={processBusy} onClick={() => setCanceling(false)}>Voltar</Button>
              <Button variant="danger" disabled={processBusy || !reason.trim()} onClick={() => void onCancel(animal, reason)}>Confirmar cancelamento</Button>
            </> : <>
              <Button variant="outline" disabled={processBusy} onClick={() => setCanceling(true)}>Cancelar processo</Button>
              <Button variant="custom" className={`${adoptionPrimaryButtonStyle} tw:flex-1`}
                disabled={processBusy || !interestList.some(({ id }) => id === animal.selected_interest_id)}
                onClick={(event) => onConfirm(animal, event.currentTarget)}><CheckCircle2 size={15} aria-hidden="true" /> Concluir adoção</Button>
            </>)}
          </div>
        )}
      </aside>
    </div>
  );
}
