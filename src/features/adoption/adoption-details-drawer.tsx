import { useState, type RefObject } from "react";
import { CheckCircle2, Edit3, HeartHandshake, PawPrint } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import type { AnyRecord } from "../../types";
import { fieldControlStyle } from "../../components/input";
import { adoptionPrimaryButtonStyle } from "./adoption-controls";
import { formatAdoptionDate, getAdoptionDaysInProgram, getAdoptionInterestList, getAdoptionStatusView, getAnimalGradient, getAnimalMainPhoto } from "./adoption-model";
import { isActiveAdoptionVisit, AdoptionInterestStatus, AdoptionProcessAction, AdoptionStatus, AdoptionVisitEvent, AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { DeliveryStatus } from "../../../shared/notification-contract.js";
import { isMobilePhone, onlyPhoneDigits } from "../../../shared/phone-contract.js";
import type { AdoptionVisit } from "./adoption-visit-data";
import { adoptionVisitLabels } from "./adoption-visit-data";

interface AdoptionDetailsDrawerProps {
  animal: AnyRecord;
  drawerLayer: RefObject<HTMLDivElement>;
  canManageAdoptions: boolean;
  isLoadingInterests: boolean;
  isRemovingInterest: boolean;
  interestsError: string;
  processBusy: boolean;
  visit?: AdoptionVisit | null;
  visitError: string;
  canScheduleProcedure: boolean;
  procedureProtocol: string;
  onClose: () => void;
  onEdit: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onConfirm: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onStart: (animal: AnyRecord, interestId: string, trigger: HTMLButtonElement) => void;
  onCancel: (animal: AnyRecord, reason: string, outcome: string) => Promise<void>;
  onResend: (animal: AnyRecord, visitId: string) => Promise<void>;
  onScheduleProcedure: (animal: AnyRecord, trigger: HTMLButtonElement) => void;
  onRemoveInterest: (animalId: string, interestId: string) => void;
}

export function AdoptionDetailsDrawer({
  animal, drawerLayer, canManageAdoptions, isLoadingInterests, isRemovingInterest, interestsError,
  onClose, onEdit, onConfirm, onStart, onCancel, onRemoveInterest, processBusy,
  visit, visitError, canScheduleProcedure, procedureProtocol, onResend, onScheduleProcedure,
}: AdoptionDetailsDrawerProps) {
  const [canceling, setCanceling] = useState("");
  const [reason, setReason] = useState("");
  const statusView = getAdoptionStatusView(animal);
  const interestList = getAdoptionInterestList(animal);
  const interestCount = isLoadingInterests || (interestsError && !interestList.length) ? null : interestList.length;
  const daysInProgram = getAdoptionDaysInProgram(animal);
  const mainPhoto = getAnimalMainPhoto(animal);
  const displayName = animal.name || animal.animal_name || "Animal";
  const available = !animal.status || animal.status === AdoptionStatus.AVAILABLE;
  const inProgress = animal.status === AdoptionStatus.IN_PROGRESS;
  const activeVisit = visit && isActiveAdoptionVisit(visit.status) ? visit : null;
  const selected = interestList.find(({ id }) => id === animal.selected_interest_id);
  const phoneDigits = onlyPhoneDigits(selected?.phone);
  const mobile = phoneDigits.length === 13 && phoneDigits.startsWith("55") ? phoneDigits.slice(2) : phoneDigits;
  const canRecordOutcome = activeVisit && new Date(activeVisit.visitAt).getTime() <= Date.now();
  const history = Array.isArray(animal.process_history) ? animal.process_history : [];
  const actionLabels = { [AdoptionProcessAction.START]: "Adoção iniciada", [AdoptionProcessAction.CANCEL]: "Processo encerrado",
    [AdoptionProcessAction.COMPLETE]: "Adoção concluída", [AdoptionVisitEvent.BOOKED]: "Visita marcada", [AdoptionVisitEvent.RESCHEDULED]: "Visita remarcada" };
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
            <Card className="tw:min-w-0 tw:px-3 tw:py-2"><small>Microchip</small><strong>{animal.animalProfile?.microchip || animal.animal_microchip || "--"}</strong></Card>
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
                  {animal.selected_interest_id !== item.id && !item.status && <small>Aguardando</small>}
                  {item.visit_date && <small>Preferência de visita · {formatAdoptionDate(item.visit_date)}</small>}
                  {canManageAdoptions && inProgress && item.id === animal.selected_interest_id && (
                    isMobilePhone(mobile)
                      ? <a className="tw:mt-1 tw:w-fit tw:rounded-sm tw:font-semibold tw:text-ui-accent-strong tw:underline tw:focus-visible:outline-2"
                        href={`https://wa.me/55${mobile}`} target="_blank" rel="noopener noreferrer">Conversar no WhatsApp</a>
                      : <small>Celular válido com DDD indisponível para contato pelo WhatsApp.</small>
                  )}
                  {canManageAdoptions && animal.status !== AdoptionStatus.ADOPTED && animal.selected_interest_id !== item.id && (
                    <div className="tw:mt-1 tw:flex tw:flex-wrap tw:gap-2">
                      {available && <Button variant="custom" className={adoptionPrimaryButtonStyle}
                        aria-label={`Aceitar ${item.name || "interessado"}`}
                        disabled={processBusy || isLoadingInterests || isRemovingInterest}
                        onClick={(event) => {
                          setCanceling("");
                          setReason("");
                          onStart(animal, item.id, event.currentTarget);
                        }}><HeartHandshake size={15} aria-hidden="true" /> Aceitar</Button>}
                      <Button variant="danger" disabled={processBusy || isLoadingInterests || isRemovingInterest} onClick={() => onRemoveInterest(animal.id, item.id)}>
                        Remover
                      </Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          </div>
          {visitError && <p role="alert" className="form-error">{visitError}</p>}
          {visit && <div className="adoption-drawer-section">
            <h3>Visita de adoção</h3>
            <p>{[formatAdoptionDate(visit.date), visit.time, visit.locationName, visit.locationAddress].filter(Boolean).join(" · ")}</p>
            <p role="status">{adoptionVisitLabels[visit.status]}</p>
            {activeVisit?.invitationError && <p role="alert" className="form-error">{activeVisit.invitationError}</p>}
            {activeVisit?.invitationStatus === DeliveryStatus.SENT && <p>Convite enviado pelo WhatsApp.</p>}
            {canManageAdoptions && inProgress && selected && activeVisit?.status === AdoptionVisitStatus.PENDING && (
              <Button variant="outline" disabled={processBusy} onClick={() => void onResend(animal, activeVisit.id)}>Reenviar convite</Button>
            )}
          </div>}
          {procedureProtocol && <p role="status">Procedimento agendado · Solicitação #{procedureProtocol}</p>}
          {canManageAdoptions && inProgress && canceling && <label className="tw:grid tw:gap-1 tw:text-sm">
            {canceling === AdoptionVisitStatus.NO_ADOPTION ? "Motivo da visita sem adoção *" : "Motivo do cancelamento *"}
            <textarea className={fieldControlStyle} value={reason} maxLength={2000} rows={3} required disabled={processBusy}
              onChange={(event) => setReason(event.target.value)} />
          </label>}
          {history.length > 0 && <div className="adoption-drawer-section">
            <h3>Histórico da adoção</h3>
            <ul className="tw:m-0 tw:grid tw:gap-2 tw:pl-4">
              {[...history].reverse().map(({ action, at, userName, date, time, reason: note }, index) => <li key={`${action}-${at}-${index}`}>
                {[actionLabels[action], formatAdoptionDate(at), userName, date && formatAdoptionDate(date), time].filter(Boolean).join(" · ")}{note && <p className="tw:m-0">{note}</p>}
              </li>)}
            </ul>
          </div>}
        </div>
        {canManageAdoptions && (
          <div className="adoption-drawer-actions tw:flex-wrap">
            <Button variant="outline" className="tw:flex-1" onClick={(event) => onEdit(animal, event.currentTarget)}><Edit3 size={15} aria-hidden="true" /> Editar ficha</Button>
            {animal.status === AdoptionStatus.ADOPTED && canScheduleProcedure && <Button variant="outline"
              onClick={(event) => onScheduleProcedure(animal, event.currentTarget)}>Agendar procedimento</Button>}
            {inProgress && (canceling ? <>
              <Button variant="outline" disabled={processBusy} onClick={() => setCanceling("")}>Voltar</Button>
              <Button variant="danger" disabled={processBusy || !reason.trim()} onClick={() => void onCancel(animal, reason, canceling)}>
                {canceling === AdoptionVisitStatus.NO_ADOPTION ? "Registrar desfecho" : "Confirmar cancelamento"}
              </Button>
            </> : <>
              <Button variant="outline" disabled={processBusy} onClick={() => setCanceling(AdoptionVisitStatus.CANCELLED)}>Cancelar processo</Button>
              {canRecordOutcome && <Button variant="outline" disabled={processBusy} onClick={() => setCanceling(AdoptionVisitStatus.NO_ADOPTION)}>Visita sem adoção</Button>}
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
