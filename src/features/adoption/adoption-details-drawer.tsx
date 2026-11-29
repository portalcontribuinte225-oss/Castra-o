import type { RefObject } from "react";
import { CheckCircle2, Edit3, PawPrint, RefreshCw } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import type { AnyRecord } from "../../types";
import { adoptionPrimaryButtonStyle } from "./adoption-controls";
import { formatAdoptionDate, getAdoptionDaysInProgram, getAdoptionInterestList, getAdoptionStatusView, getAnimalGradient, getAnimalMainPhoto } from "./adoption-model";
import { ADOPTION_STATUS_ADOPTED, ADOPTION_STATUS_AVAILABLE } from "./adoption-status";

interface AdoptionDetailsDrawerProps {
  animal: AnyRecord;
  drawerLayer: RefObject<HTMLDivElement>;
  canManageAdoptions: boolean;
  isLoadingInterests: boolean;
  isRemovingInterest: boolean;
  interestsError: string;
  onClose: () => void;
  onEdit: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onConfirm: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onStatusChange: (animal: AnyRecord, status: string) => void;
  onRemoveInterest: (animalId: string, interestId: string) => void;
}

export function AdoptionDetailsDrawer({
  animal, drawerLayer, canManageAdoptions, isLoadingInterests, isRemovingInterest, interestsError,
  onClose, onEdit, onConfirm, onStatusChange, onRemoveInterest,
}: AdoptionDetailsDrawerProps) {
  const statusView = getAdoptionStatusView(animal);
  const interestList = getAdoptionInterestList(animal);
  const interestCount = isLoadingInterests || (interestsError && !interestList.length) ? null : interestList.length;
  const daysInProgram = getAdoptionDaysInProgram(animal);
  const mainPhoto = getAnimalMainPhoto(animal);
  const displayName = animal.name || animal.animal_name || "Animal";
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
                  {item.visit_date && <small>Visita: {formatAdoptionDate(item.visit_date)}</small>}
                  {canManageAdoptions && (
                    <Button variant="danger" className="tw:mt-1 tw:justify-self-start" disabled={isLoadingInterests || isRemovingInterest} onClick={() => onRemoveInterest(animal.id, item.id)}>
                      Remover
                    </Button>
                  )}
                </Card>
              ))}
            </div>
          </div>
        </div>
        {canManageAdoptions && (
          <div className="adoption-drawer-actions tw:flex-wrap">
            <Button variant="outline" className="tw:flex-1" onClick={(event) => onEdit(animal, event.currentTarget)}><Edit3 size={15} aria-hidden="true" /> Editar ficha</Button>
            {animal.status === ADOPTION_STATUS_ADOPTED ? (
              <Button variant="outline" className="tw:flex-1" onClick={() => onStatusChange(animal, ADOPTION_STATUS_AVAILABLE)}><RefreshCw size={15} aria-hidden="true" /> Reativar</Button>
            ) : (
              <Button variant="custom" className={`${adoptionPrimaryButtonStyle} tw:flex-1`} onClick={(event) => onConfirm(animal, event.currentTarget)}><CheckCircle2 size={15} aria-hidden="true" /> Concluir adoção</Button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
