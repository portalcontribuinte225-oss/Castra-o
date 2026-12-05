import { useId, useRef, useState } from "react";
import { CalendarDays, History } from "lucide-react";
import {
  CLOSED_WITHOUT_ATTENDANCE, POSITIVE_CLOSURE, ProcedureAction, ProcedureActionErrorCode, ProcedureStatus, REQUESTED_SCHEDULE_KEY,
  appointmentNumberOfAnimals, distinctProcedureSchedules, isAwaitingProcedureClosure, isClosedRequest, isOpenProcedure, needsProcedureAssignment,
  openProcedureSelections, scheduleFromRequest,
} from "../../../shared/request-procedure-contract.js";
import { RequestOrigin, RequestStatus } from "../../../shared/request-contract.js";
import { displayScheduleDate, procedureGroupScheduleSelection, scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { DocumentPreviewModal } from "../../components/document-preview-modal";
import { useModalFocus } from "../../components/modal-focus";
import { StatusBadge } from "../../components/ui";
import { displayText, getItemMunicipalityId, normalizeRequestType, requestResultLabel, requestTypeDomainLabels, requestTypeLabel } from "../../domain";
import type { AnyRecord } from "../../types";
import { getUserUploadedProcessDocuments } from "../../utils";
import { resolveRequestDocument } from "../municipal-documents/request-document-pdf";
import { neighborhoodNames } from "../neighborhoods/neighborhoods";
import { TutorDataTab } from "../tutor-data/tutor-data-tab";
import { generateProcessReportPdf } from "../process-report/process-report-pdf";
import { AttachmentsTab } from "./attachments-tab";
import { buildAttachmentRows, canReviewAttachment, isBlockingAttachment } from "./attachment-rows";
import { AbsenceDialog, FinishAttendanceDialog } from "./process-attendance-dialogs";
import { AssignDialog, NoteDialog, RejectDialog, UnsavedChangesDialog } from "./process-dialogs";
import { downloadProcessFile } from "./process-document-preview";
import { requestDocumentTypes } from "./process-documents";
import { ProcessFooter } from "./process-footer";
import { ProcessDialog, ProcessDialogErrorContext } from "./process-dialog";
import { ProcessHeader } from "./process-header";
import { ProcessHistoryTab } from "./process-history-tab";
import { ProcessTab } from "./process-labels";
import { ProcessPreviewStatus, procedureTargetKey } from "./process-types";
import type { AppointmentSlot, ProcessActionResult, ProcedureOperation, ProcedureTarget, ProcessPreview } from "./process-types";
import { PrescriptionDialog } from "./prescription-dialog";
import { PROCEDURE_ACTION_PERMISSIONS, WorkspaceAction } from "../../../shared/config-permission-contract.js";
import { processAnimalLabel, ProceduresTab } from "./procedures-tab";
import { RescheduleDialog } from "./reschedule-dialog";
import { getSpecialRequestSection, specialRequestConfirmLabel } from "./special-request-sections";
import { useAttachmentActions } from "./use-attachment-actions";
import { useProcessProcedures } from "./use-process-procedures";

enum DialogKind { ASSIGN, RESCHEDULE, ABSENCE, REMOVE, FINISH, PRESCRIPTION, SPECIAL_REJECT, UNSAVED }
type Dialog = { kind: DialogKind.REMOVE; target: ProcedureTarget } | { kind: Exclude<DialogKind, DialogKind.REMOVE> };
type Assignment = { sectorId: string; userId: string };

interface ProcessModalProps {
  canRegisterProcedure?: boolean;
  canIssuePrescription?: boolean;
  canViewHistory?: boolean;
  request: AnyRecord;
  readOnly?: boolean;
  neighborhoods?: AnyRecord[];
  requestTypes?: AnyRecord[];
  documentTypes?: AnyRecord[];
  sectors?: AnyRecord[];
  users?: AnyRecord[];
  municipalities?: AnyRecord[];
  currentUserId?: string;
  currentUserName?: string;
  currentProfessionalRegistry?: string;
  returnFocus?: HTMLElement | null;
  onClose: () => void;
  onTutorSaved?: (request: AnyRecord) => void | Promise<void>;
  onAssign?: (request: AnyRecord, assignment: Assignment) => Promise<ProcessActionResult>;
  onRejectProcess?: (request: AnyRecord, data: { category: string; note: string }) => Promise<ProcessActionResult>;
  onConfirmSpecial?: (request: AnyRecord) => Promise<ProcessActionResult>;
  onProcedureAction?: (request: AnyRecord, operation: ProcedureOperation, title: string, detail?: string) => Promise<ProcessActionResult>;
  onUpdateDocuments?: (request: AnyRecord, patch: AnyRecord, note: string) => Promise<ProcessActionResult>;
}

export function ProcessPreviewModal({ preview, onRetry, ...props }: Omit<ProcessModalProps, "request"> & {
  preview: ProcessPreview;
  onRetry: () => void;
}) {
  if (preview.status === ProcessPreviewStatus.READY) return <ProcessModal {...props} request={preview.request} />;
  const failed = preview.status === ProcessPreviewStatus.ERROR;
  return (
    <ProcessDialog title={`Processo ${preview.protocol}`} busy={false} onClose={props.onClose} returnFocus={props.returnFocus}
      actions={failed && <Button onClick={onRetry}>Tentar novamente</Button>}>
      {failed ? <p className="form-error-msg" role="alert">Não foi possível carregar os dados atualizados do processo.</p>
        : <p className="prm-muted-note" role="status">Carregando o processo...</p>}
    </ProcessDialog>
  );
}

function slotLabel(slot: AppointmentSlot) {
  const dateTime = [displayScheduleDate(slot.date) || slot.date, slot.slotTime && `às ${slot.slotTime}`].filter(Boolean).join(" ");
  return [dateTime, slot.locationName].filter(Boolean).join(" · ");
}

function AppointmentSummary({ requested, current, status, tone }: { requested: AppointmentSlot | null; current: AppointmentSlot[]; status: string; tone: string }) {
  const changed = current.length !== 1 || scheduleDate(current[0].date) !== scheduleDate(requested?.date) || current[0].slotTime !== requested?.slotTime
    || (current[0].occurrenceKey || "") !== (requested?.occurrenceKey || "")
    || (current[0].locationName || "") !== (requested?.locationName || "");
  return <div className="prm-appointment-summary">
    <CalendarDays size={14} aria-hidden="true" />
    {requested && <span>Solicitado: {slotLabel(requested)}</span>}
    {changed && current.length > 0 && <span>· Agendamento atual: {current.map(slotLabel).join(" / ")}</span>}
    <span className="prm-appointment-status" data-tone={tone}>· {status}</span>
  </div>;
}

export function ProcessModal({ request, readOnly = true, canRegisterProcedure = !readOnly, canIssuePrescription = !readOnly, canViewHistory = !readOnly,
  neighborhoods = [], requestTypes = [], documentTypes = [], sectors = [], users = [], municipalities = [],
  currentUserId = "", currentUserName = "", currentProfessionalRegistry = "", returnFocus, onClose, onTutorSaved, onAssign, onRejectProcess, onConfirmSpecial,
  onProcedureAction, onUpdateDocuments }: ProcessModalProps) {
  const workflow = request.workflow_data || request.workflowData || {};
  const municipality = municipalities.find((item) => item.id === request.municipalityId) || null;
  const local = (item: AnyRecord) => !getItemMunicipalityId(item) || getItemMunicipalityId(item) === request.municipalityId;
  const localTypes = requestTypes.filter(local);
  const localSectors = sectors.filter(local);
  const localUsers = users.filter(local);
  const SpecialSection = getSpecialRequestSection(request);
  const internal = request.origin === RequestOrigin.INTERNAL;
  const kind = normalizeRequestType(request.request_type || request.type);
  const [tab, setTab] = useState(SpecialSection ? ProcessTab.PROCEDURES : ProcessTab.ATTACHMENTS);
  const [tutorVisited, setTutorVisited] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [actionError, setActionError] = useState<{ dialog: Dialog | null; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tutorBusy, setTutorBusy] = useState(false);
  const [tutorDirty, setTutorDirty] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reservationFailure, setReservationFailure] = useState<{ version: string; message: string }>();
  const [historyCount, setHistoryCount] = useState<number>();
  const [tutorSlot, setTutorSlot] = useState<HTMLDivElement | null>(null);
  const panelId = useId();
  const overlay = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const attachmentTrigger = useRef<HTMLButtonElement | null>(null);
  const writing = useRef(false);
  useModalFocus(overlay, true, returnFocus);

  const procedures = useProcessProcedures(request, localTypes);
  const attachments = useAttachmentActions(request, municipality, onUpdateDocuments);
  const pending = busy || tutorBusy || Boolean(attachments.busyId) || attachments.uploadingEvidence;
  const closed = isClosedRequest(request);
  const editable = !readOnly && !closed;
  const proceduresEditable = canRegisterProcedure && !closed;
  const prescriptionsEditable = canIssuePrescription && !closed;
  const { animals, scheduled, marked, batch } = procedures;
  const all = animals.flatMap((animal, animalIndex) => animal.procedures.map((procedure) => ({ animalIndex, procedure })));
  const assignmentRequired = needsProcedureAssignment(request);
  const assignmentMessage = "Defina o setor e o responsável pelo processo.";
  const resultsBlocked = assignmentRequired && scheduled.length > 0;
  const clinicalSaveBlocked = resultsBlocked && batch.results.length > 0;
  const unidentifiedProcedures = !SpecialSection && (!animals.length || animals.some((animal) => !animal.procedures.length));
  const procedureWarning = unidentifiedProcedures ? "Confira os tipos de procedimento no cadastro deste processo." : "";
  const canClose = !unidentifiedProcedures && !clinicalSaveBlocked && all.length > 0 && all.every(({ animalIndex, procedure }) =>
    !isOpenProcedure(procedure) || marked.has(procedureTargetKey({ animalIndex, requestTypeId: procedure.requestTypeId })));
  const anyDone = batch.results.length > 0 || all.some(({ procedure }) => procedure.status === ProcedureStatus.DONE);
  const confirmed = scheduled.length > 0 || request.status === RequestStatus.SCHEDULED;
  const current = distinctProcedureSchedules(animals);
  const animalCount = appointmentNumberOfAnimals(animals);
  const requestVersion = `${request.id}:${request.updatedAt}`;
  const selection = procedureGroupScheduleSelection(current);
  let reservationUnavailable = "";
  if (!confirmed && animalCount > 0) {
    if (!selection) reservationUnavailable = "A reserva atual não identifica um único horário.";
    else if (selection.date < scheduleLocalDate()) reservationUnavailable = "A data da reserva já passou.";
    else if (reservationFailure?.version === requestVersion) reservationUnavailable = reservationFailure.message;
  }
  const originalSchedule = workflow[REQUESTED_SCHEDULE_KEY];
  const requested = originalSchedule === undefined ? scheduleFromRequest(request) : originalSchedule;
  const retainedSchedules = current.length ? current : distinctProcedureSchedules(animals, () => true);
  const localDocumentTypes = documentTypes.filter(local);
  const documentDefinitions = requestDocumentTypes(SpecialSection ? request : {
    ...request, animals: animals.map(({ procedures }) => ({ requestTypeIds: procedures.map(({ requestTypeId }) => requestTypeId) })),
  }, localTypes, localDocumentTypes);
  const pendingDocumentIds = new Set(requestDocumentTypes({ created_at: request.created_at, animals: openProcedureSelections(animals) },
    localTypes, localDocumentTypes).filter((document) => document.required !== false).map((document) => document.id));
  const { name: documentName, fileName } = resolveRequestDocument(request);
  const rows = buildAttachmentRows({ uploads: getUserUploadedProcessDocuments(request.documents),
    documentTypes: documentDefinitions.map((document) => ({
      ...document, required: !internal && (SpecialSection ? document.required !== false : pendingDocumentIds.has(document.id)),
    })),
    requestDocument: {
      label: SpecialSection ? requestTypeDomainLabels[kind] || "Requerimento municipal" : documentName.toUpperCase(),
      protocol: request.protocol, fileName,
    },
  });
  const documentsBlocked = rows.some(isBlockingAttachment);
  const scheduleBlocked = procedureWarning || (clinicalSaveBlocked ? assignmentMessage
    : batch.results.length ? "Salve os procedimentos marcados antes de alterar a agenda."
    : documentsBlocked ? "Aprove os documentos obrigatórios do processo."
      : assignmentRequired ? assignmentMessage : "");
  const documentDraft = !internal && rows.some((row) => canReviewAttachment(row) && attachments.decisions[row.id]);
  const draftSections = [
    documentDraft && "Análise de documentos",
    procedures.dirty && "Procedimento e saúde",
    tutorDirty && "Dados do tutor",
  ].filter(Boolean) as string[];

  async function perform(action: () => Promise<ProcessActionResult | null> | undefined, permitted = editable) {
    if (pending || !permitted || writing.current) return false;
    writing.current = true;
    setBusy(true);
    setActionError(null);
    try {
      const result = await action();
      if (result?.ok === false) setActionError({ dialog, message: result.message });
      if (!result?.ok) return false;
      setDialog(null);
      setHistoryCount(undefined);
      return true;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function act(operation: ProcedureOperation, title: string, detail?: string) {
    const permission = PROCEDURE_ACTION_PERMISSIONS[operation.action];
    const permitted = permission === WorkspaceAction.ISSUE_PRESCRIPTIONS ? prescriptionsEditable
      : permission === WorkspaceAction.REGISTER_PROCEDURES ? proceduresEditable : editable;
    const saved = await perform(async () => {
      const result = await onProcedureAction?.(request, operation, title, detail);
      if (result?.ok === false) {
        if (result.code === ProcedureActionErrorCode.RESERVATION_UNAVAILABLE) {
          setReservationFailure({ version: requestVersion, message: result.message });
          return null;
        } else if (result.code === ProcedureActionErrorCode.RESERVATION_AVAILABLE) {
          setReservationFailure(undefined);
          setDialog(null);
          setActionError({ dialog: null, message: result.message });
          return null;
        }
      }
      return result ?? null;
    }, permitted);
    if (saved && (operation.action === ProcedureAction.SAVE || operation.action === ProcedureAction.CLOSE)) procedures.clearDrafts();
    return saved;
  }

  async function downloadReport() {
    setReportLoading(true);
    setReportError("");
    try {
      const report = await generateProcessReportPdf(request, municipality, localTypes);
      downloadProcessFile(report.dataUrl, report.fileName);
    } catch {
      setReportError("Não foi possível gerar o relatório do processo agora. Tente novamente em instantes.");
    } finally {
      setReportLoading(false);
    }
  }

  function changeTab(next: ProcessTab) {
    if (next === ProcessTab.TUTOR) setTutorVisited(true);
    if (body.current) body.current.scrollTop = 0;
    setActionError(null);
    setTab(next);
  }

  const closeDialog = () => {
    if (pending) return;
    setDialog(null);
    setActionError(null);
  };
  const save = () => act({ action: ProcedureAction.SAVE, data: batch }, "Alterações salvas");
  const selectedForAbsence = scheduled.find((item) => item.animalIndex === procedures.animalIndex
    && item.requestTypeId === procedures.selectedProcedure?.requestTypeId) || scheduled[0];
  const removal = dialog?.kind === DialogKind.REMOVE ? all.find(({ animalIndex, procedure }) =>
    animalIndex === dialog.target.animalIndex && procedure.requestTypeId === dialog.target.requestTypeId) : undefined;
  const specialTitle = SpecialSection ? requestTypeLabel(request) : "Atendimento de animais";
  const currentError = actionError?.dialog === dialog ? actionError.message : "";
  const rejected = request.status === RequestStatus.REJECTED;
  const appointmentStatus = request.status === RequestStatus.COMPLETED ? POSITIVE_CLOSURE
    : closed || isAwaitingProcedureClosure(request) ? requestResultLabel(request)
      : confirmed ? "Confirmado" : request.documentStage ? requestResultLabel(request) : "Aguardando confirmação";

  return (
    <ProcessDialogErrorContext.Provider value={dialog ? currentError : ""}>
      <div className="modal-backdrop prm-backdrop" data-managed-dialog="" ref={overlay}>
        <div className="prm-modal" role="dialog" aria-modal="true" aria-labelledby={`${panelId}-title`}>
          <ProcessHeader protocol={request.protocol} title={specialTitle} subtitle={`Tutor: ${displayText(request.tutor)}`}
            appointment={SpecialSection ? <StatusBadge status={request.status} /> : <AppointmentSummary requested={requested} current={retainedSchedules}
              tone={request.status === RequestStatus.CANCELLED || rejected ? "negative" : confirmed || closed ? "positive" : "neutral"}
              status={appointmentStatus} />}
            tabs={[{ id: ProcessTab.ATTACHMENTS, label: "Análise de documentos" },
              { id: ProcessTab.PROCEDURES, label: SpecialSection ? specialTitle : "Procedimento e saúde" },
              { id: ProcessTab.TUTOR, label: "Dados do tutor" },
              ...(canViewHistory ? [{ id: ProcessTab.HISTORY, label: "Histórico", count: historyCount ?? (request.rawHistory.length + 1), icon: <History size={15} aria-hidden="true" /> }] : [])]}
            activeTab={tab} panelId={panelId} busy={pending} reportLoading={reportLoading} onTab={changeTab} onReport={downloadReport}
            onClose={() => draftSections.length ? setDialog({ kind: DialogKind.UNSAVED }) : onClose()} />
          <div ref={body} className="prm-body" role="tabpanel" id={panelId} aria-labelledby={`${panelId}-${tab}`}>
            {reportError && <p className="form-error-msg" role="alert">{reportError}</p>}
            {!dialog && currentError && <p className="form-error-msg" role="alert">{currentError}</p>}
            {tab === ProcessTab.ATTACHMENTS && <AttachmentsTab rows={rows} reviewRequired={!internal} canReview={editable}
              hasAssignedUser={Boolean(request.assignedUserId)} canAttach={editable} busy={pending}
              uploadingEvidence={attachments.uploadingEvidence} error={attachments.error}
              onPreview={(row, trigger) => { attachmentTrigger.current = trigger; void attachments.open(row); }} onDownload={attachments.save}
              decisions={attachments.decisions} onDecision={attachments.markDecision} onDecisionNote={attachments.changeDecisionNote}
              onSaveReviews={async (marked) => { if (await attachments.saveReviews(marked)) setHistoryCount(undefined); }}
              onEvidence={attachments.attachEvidence} />}
            {tab === ProcessTab.PROCEDURES && (SpecialSection ? <SpecialSection request={request} /> : <>
              {procedureWarning && <p className="prm-muted-note" role="status">{procedureWarning}</p>}
              {proceduresEditable && resultsBlocked && <p className="prm-muted-note" role="status">{assignmentMessage} A atribuição libera o registro de realização.</p>}
              <ProceduresTab animals={animals} animalIndex={procedures.animalIndex} selectedType={procedures.selectedProcedure?.requestTypeId || ""}
                health={procedures.health} marked={marked} scheduled={scheduled} readOnly={!proceduresEditable} canIssuePrescription={prescriptionsEditable} busy={pending}
                resultsBlocked={resultsBlocked}
                onAnimal={procedures.selectAnimal} onHealth={procedures.changeHealth} onMark={procedures.toggleResults}
                onRemove={(target) => setDialog({ kind: DialogKind.REMOVE, target })} onPrescriptions={() => setDialog({ kind: DialogKind.PRESCRIPTION })} />
            </>)}
            {tutorVisited && <div hidden={tab !== ProcessTab.TUTOR}>
              <TutorDataTab requestId={request.id} municipalityId={request.municipalityId} neighborhoodNames={neighborhoodNames(neighborhoods.filter(local))}
                readOnly={!editable} busy={busy} onBusy={setTutorBusy} onDirtyChange={setTutorDirty}
                onSaved={async () => { await onTutorSaved?.(request); setHistoryCount(undefined); }} actionsSlot={tutorSlot} />
            </div>}
            {tab === ProcessTab.HISTORY && canViewHistory && <ProcessHistoryTab requestId={request.id} onCount={setHistoryCount} />}
          </div>
          <ProcessFooter tab={tab} busy={pending} readOnly={readOnly} canRegisterProcedure={proceduresEditable} closed={closed}
            responsible={`Setor: ${request.assignedSectorName || "Não definido"} · Responsável: ${request.responsible || "Não atribuído"}`}
            dirty={procedures.dirty} clinicalSaveBlocked={clinicalSaveBlocked} confirmed={confirmed} canClose={canClose} hasOpenProcedures={animalCount > 0}
            canMarkAbsent={scheduled.length > 0 && batch.results.length === 0} scheduleBlocked={scheduleBlocked}
            reservationUnavailable={reservationUnavailable} actionsSlot={setTutorSlot}
            onAssign={() => setDialog({ kind: DialogKind.ASSIGN })} onSave={save}
            onConfirmSchedule={() => act({ action: ProcedureAction.CONFIRM_SCHEDULE }, "Agendamento confirmado")}
            onReschedule={() => setDialog({ kind: DialogKind.RESCHEDULE })}
            onAbsent={() => setDialog({ kind: DialogKind.ABSENCE })} onFinish={() => setDialog({ kind: DialogKind.FINISH })}
            specialActions={SpecialSection ? (editable ? <>
              <Button variant="danger" disabled={pending || assignmentRequired} onClick={() => setDialog({ kind: DialogKind.SPECIAL_REJECT })}>Indeferir</Button>
              <Button disabled={pending || assignmentRequired} onClick={() => void perform(() => onConfirmSpecial?.(request))}>{specialRequestConfirmLabel(request)}</Button>
            </> : false) : undefined} />
        </div>
      </div>

      {attachments.preview && <DocumentPreviewModal document={attachments.preview} onClose={attachments.closePreview} returnFocus={attachmentTrigger.current} />}
      {dialog?.kind === DialogKind.ASSIGN && <AssignDialog sectors={localSectors} users={localUsers} initial={{ sectorId: request.assignedSectorId, userId: request.assignedUserId }}
        currentUserId={currentUserId} busy={pending} onClose={closeDialog} onConfirm={(assignment) => void perform(() => onAssign?.(request, assignment))} />}
      {dialog?.kind === DialogKind.RESCHEDULE && <RescheduleDialog requestId={request.id} municipalityId={request.municipalityId} schedules={current}
        animalCount={animalCount} busy={pending} onClose={closeDialog}
        onConfirm={(schedule, reason) => act({ action: ProcedureAction.RESCHEDULE, data: { schedule, reason } },
          confirmed ? "Reagendamento salvo" : "Reserva atualizada", confirmed ? undefined : "Aguardando confirmação da agenda.")} />}
      {dialog?.kind === DialogKind.ABSENCE && selectedForAbsence && <AbsenceDialog animals={animals} scheduled={scheduled} initial={selectedForAbsence} busy={pending}
        onClose={closeDialog} onConfirm={(results) => act({ action: ProcedureAction.NO_SHOW, data: { results } }, "Não comparecimento registrado")} />}
      {dialog?.kind === DialogKind.REMOVE && removal && <NoteDialog title="Remover procedimento"
        description={`${processAnimalLabel(animals[removal.animalIndex], removal.animalIndex)} · ${removal.procedure.name}. O procedimento será preservado no histórico.`}
        label="Motivo da remoção *" placeholder="Informe o motivo" confirmLabel="Confirmar remoção" busy={pending} maxLength={1000} showCancel={false}
        onClose={closeDialog} onConfirm={(reason) => act({ action: ProcedureAction.REMOVE, data: { target: dialog.target, reason } }, "Procedimento removido")} />}
      {dialog?.kind === DialogKind.FINISH && <FinishAttendanceDialog animals={animals} marked={marked} title={anyDone ? POSITIVE_CLOSURE : CLOSED_WITHOUT_ATTENDANCE}
        busy={pending} onClose={closeDialog} onConfirm={() => act({ action: ProcedureAction.CLOSE, data: batch }, "Atendimento encerrado")} />}
      {dialog?.kind === DialogKind.PRESCRIPTION && <PrescriptionDialog request={request} animals={animals} municipality={municipality} defaultProfessionalName={currentUserName} defaultProfessionalRegistry={currentProfessionalRegistry}
        readOnly={!prescriptionsEditable} busy={pending} onClose={closeDialog}
        onSave={(prescriptions) => act({ action: ProcedureAction.PRESCRIPTION, data: { prescriptions } }, "Receitas atualizadas")} />}
      {dialog?.kind === DialogKind.SPECIAL_REJECT && <RejectDialog title="Indeferir solicitação" subject="" busy={pending} onClose={closeDialog}
        onConfirm={({ reason, note }) => perform(() => onRejectProcess?.(request, { category: reason, note }))} />}
      {dialog?.kind === DialogKind.UNSAVED && <UnsavedChangesDialog busy={pending} sections={draftSections} onClose={closeDialog} onDiscard={onClose}
        onSave={procedures.dirty && !documentDraft && !tutorDirty && !clinicalSaveBlocked
          ? async () => { if (await save()) onClose(); } : undefined} />}
    </ProcessDialogErrorContext.Provider>
  );
}
