import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import { CalendarDays, Hand, Plus } from "lucide-react";
import type { AnyRecord } from "../../types";
import { displayText, getItemMunicipalityId, initialAiSettings, initialBreeds, initialNeighborhoods, initialDocumentTypes, initialRequestTypes, initialSpecies, initialTeams, requestIsInProcedure, requestResultLabel, requestTypeLabel, triageStatusTone } from "../../domain";
import { StatusBadge } from "../../components/ui";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { createRequestDocumentDataUrl } from "../municipal-documents/request-document-pdf";
import { matchesRequestSearch } from "../request-filters/request-search";
import { useAccreditationReview } from "../access-requests/access-requests-view";
import { matchesAccessRequestSearch } from "../access-requests/access-request-filters";
import { canEditRequests, useRequestActions } from "../request-actions/request-actions";
import { ProcessPreviewModal } from "../process-modal/process-modal";
import { buildScheduleOccurrences, displayScheduleDate, requestAppointment, ScheduleKind, scheduleLocalDate, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import { ADOPTION_REQUEST_SOURCE_LABEL } from "../../../shared/adoption-contract.js";
import { ACCESS_REQUEST_SOURCE, RequestFilterDimension, isRequestFiltersEmpty } from "../request-filters/request-filters";
import { RequestFiltersDrawer } from "../request-filters/request-filters-drawer";
import { FiltersToolbar } from "../../components/filters-toolbar";
import { DataGrid, DataGridRow, DataGridState } from "../../components/data-grid";
import { GridPagination } from "../../components/grid-pagination";
import { lastGridPage, localGridPage, useGridPagination } from "../../components/use-grid-pagination";
import { RegisterArrivalButton } from "../process-modal/register-arrival-button";
import { pendingArrivalVisits } from "../process-modal/request-arrival";
import { useRequestFilterResults, useRequestFilters } from "../request-filters/use-request-filters";
import { RequestStatus } from "../../../shared/request-contract.js";
import { AccessRequestStatus } from "../../../shared/access-request-contract.js";
import { RequestDoneCard } from "../request-requester/request-done-card";
import { isAwaitingProcedureClosure, isClosedRequest } from "../../../shared/request-procedure-contract.js";
import { ProcedureRequestForm } from "../procedure-request/procedure-request-form-entry";

const QuickAttendance = lazy(() => import("../quick-attendance/quick-attendance").then((module) => ({ default: module.QuickAttendance })));

export function RequestDashboard({
  requests,
  scheduleDays = [],
  scheduleRules = [],
  notificationRequest,
  setNotificationRequest,
  currentUser,
  patchRequest,
  runProcedureAction,
  showToast,
  createRequest,
  requestTypes = initialRequestTypes,
  documentTypes = initialDocumentTypes,
  speciesOptions = initialSpecies,
  breeds = initialBreeds,
  neighborhoods = initialNeighborhoods,
  refreshRequests,
  aiSettings = initialAiSettings,
  teams = initialTeams,
  municipalities = [],
  globalSearch = "",
  accessAttempt = 0,
  reviewAccessRequest,
  onOpenAccreditedUser,
  requestStatus = { loading: false, error: "" },
  retryRequests,
  selectedMunicipalityId = "",
  canQuickAttend = false,
  canManageRequest = false,
  canRegisterProcedure = false,
  canIssuePrescription = false,
}) {
  const { filters: requestFilters, actions: requestFilterActions } = useRequestFilters();
  const [quickLocation, setQuickLocation] = useState({ municipalityId: "", active: false });
  const quickAvailable = canQuickAttend && Boolean(selectedMunicipalityId);
  const quickStarted = quickAvailable && quickLocation.municipalityId === selectedMunicipalityId;
  const quickActive = quickStarted && quickLocation.active;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [createRequestOpen, setCreateRequestOpen] = useState(false);
  const [previewReception, setPreviewReception] = useState(false);
  const { openReview, reviewFeedback, reviewModal } = useAccreditationReview(reviewAccessRequest, onOpenAccreditedUser);
  const [accessResult, setAccessResult] = useState<{ key: string; items: AnyRecord[] }>();
  const accessKey = JSON.stringify([selectedMunicipalityId, accessAttempt]);
  const accessRequests = accessResult?.key === accessKey ? accessResult.items : [];
  useEffect(() => {
    const controller = new AbortController();
    api.getAccessRequests(selectedMunicipalityId, controller.signal)
      .then((items) => { if (!controller.signal.aborted) setAccessResult({ key: accessKey, items }); })
      .catch(() => {});
    return () => controller.abort();
  }, [selectedMunicipalityId, accessKey]);
  const assumingRequest = useRef(false);
  const [assuming, setAssuming] = useState(false);
  // The request just made at the counter: the modal shows its last screen until it is closed.
  const [createdRequest, setCreatedRequest] = useState<AnyRecord | null>(null);
  function closeCreateRequest() {
    setCreateRequestOpen(false);
    setCreatedRequest(null);
  }
  const {
    preview,
    openRequest,
    openLoadedRequest,
    retryPreview,
    closePreview: closeRequestPreview,
    updatePreviewTutor,
    activeSectors,
    activeUsers,
    applyProcedureAction,
    updateDocuments,
    selfAssignmentFor,
    assignFromPreview,
    rejectRequestFromProcess,
    confirmSpecialRequest,
  } = useRequestActions({ patchRequest, runProcedureAction, currentUser, selectedMunicipalityId, teams, showToast });

  function openRequestPreview(request: AnyRecord, openReception = false) {
    setPreviewReception(openReception);
    openRequest(request);
  }

  async function assumeRequest(request: AnyRecord, assignment: { sectorId: string; userId: string }) {
    if (assumingRequest.current) return;
    assumingRequest.current = true;
    setAssuming(true);
    setPreviewReception(false);
    try {
      const result = await assignFromPreview(request, assignment, true);
      if (result.ok === false) showToast?.({ title: "Não foi possível assumir a solicitação", tone: "warning", detail: result.message });
    } finally {
      assumingRequest.current = false;
      setAssuming(false);
    }
  }

  useEffect(() => {
    if (!notificationRequest || getItemMunicipalityId(notificationRequest) !== selectedMunicipalityId) return;
    setPreviewReception(false);
    openLoadedRequest(notificationRequest);
    setNotificationRequest(null);
  }, [notificationRequest, openLoadedRequest, selectedMunicipalityId, setNotificationRequest]);
  const visibleRequests = useMemo(
    () => requests.filter((request) => matchesRequestSearch(request, globalSearch)),
    [requests, globalSearch],
  );
  const scheduleOccurrences = useMemo(() => buildScheduleOccurrences(scheduleDays, scheduleRules), [scheduleDays, scheduleRules]);
  const appointments = useMemo(() => {
    const result = new Map<string, NonNullable<ReturnType<typeof requestAppointment>>>();
    for (const request of requests) {
      const appointment = requestAppointment(request, scheduleOccurrences);
      if (appointment) result.set(request.id, appointment);
    }
    return result;
  }, [requests, scheduleOccurrences]);
  const visibleAccessRequests = useMemo(
    () => (Array.isArray(accessRequests) ? accessRequests : [])
      .filter((item) => matchesAccessRequestSearch(item, globalSearch))
      .map((item) => ({
        __source: ACCESS_REQUEST_SOURCE,
        id: item.id,
        protocol: item.protocol,
        municipalityId: item.municipalityId,
        accessRequest: item,
        tutor: item.responsibleName || item.organizationName || "Solicitante",
        animals: [{ name: item.organizationName || item.requesterLabel || "Credenciamento" }],
        responsible: item.assignedSector || "",
        preferredSchedule: "",
        appointment: "",
        status: item.status === AccessRequestStatus.APPROVED ? RequestStatus.COMPLETED
          : item.status === AccessRequestStatus.REJECTED ? RequestStatus.REJECTED : RequestStatus.NEW,
        tags: [],
        rescheduleCount: 0,
      })),
    [accessRequests, globalSearch],
  );
  const today = displayScheduleDate(scheduleLocalDate());
  const pendingArrivalIds = useMemo(() => {
    if (!canManageRequest) return undefined;
    const ids = new Set<string>();
    for (const request of visibleRequests) {
      if (pendingArrivalVisits(request, requestTypes, today).length > 0) ids.add(request.id);
    }
    return ids;
  }, [canManageRequest, visibleRequests, requestTypes, today]);
  const listItems = useMemo(
    () => [...visibleRequests, ...visibleAccessRequests],
    [visibleRequests, visibleAccessRequests],
  );
  const visibleRequestFilters = useMemo(
    () => quickActive && requestFilters.todayOnly ? { ...requestFilters, todayOnly: false } : requestFilters,
    [quickActive, requestFilters],
  );
  const {
    activeRequests,
    counts: filterCounts,
    pills: filterPills,
    typeOptions,
    assigneeOptions,
    locationOptions,
  } = useRequestFilterResults({
    filters: visibleRequestFilters,
    normalizedRequests: requests,
    listItems,
    users: teams.users,
    today,
    pendingArrivalIds,
    appointments,
  });
  function toggleProcedures() {
    if (!quickActive && requestFilters.arrivalPending) requestFilterActions.clearDimension(RequestFilterDimension.ARRIVAL);
    setQuickLocation({ municipalityId: selectedMunicipalityId, active: !quickActive });
  }
  function toggleArrivalFilter() {
    if (quickActive && !requestFilters.arrivalPending) toggleProcedures();
    requestFilterActions.toggleArrival();
  }
  const paging = useGridPagination("requests", JSON.stringify([selectedMunicipalityId, globalSearch, requestFilters]));
  const page = Math.min(paging.page, lastGridPage(activeRequests.length, paging.pageSize));
  return (
    <section className="data-grid-page tw:gap-3.5">
      {reviewFeedback}
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        {canManageRequest && <Button
          variant="custom"
          className="tw:border-[color:var(--action-primary-border)] tw:bg-[var(--action-primary)] tw:font-semibold tw:text-[color:var(--action-primary-ink)] tw:enabled:hover:bg-[var(--action-primary-hover)] tw:max-[760px]:w-full"
          onClick={() => setCreateRequestOpen(true)}
        >
          <Plus size={18} aria-hidden="true" />
          Criar Solicitação
        </Button>}
        <FiltersToolbar
          shortcut={{ label: "Hoje", icon: <CalendarDays size={14} aria-hidden="true" />, active: requestFilters.todayOnly, count: filterCounts.today, onToggle: requestFilterActions.toggleToday }}
          procedures={quickAvailable ? { active: quickActive, onToggle: toggleProcedures } : undefined}
          activePillCount={filterPills.length}
          drawerOpen={filtersOpen}
          onOpenDrawer={() => setFiltersOpen(true)}
          onClearFilters={isRequestFiltersEmpty(visibleRequestFilters) ? undefined : requestFilterActions.clearAll}
        />
      </div>
      {quickStarted && <div className="data-grid-pane" hidden={!quickActive}>
        <Suspense fallback={<p role="status">Carregando procedimentos...</p>}>
          <QuickAttendance key={selectedMunicipalityId} municipalityId={selectedMunicipalityId} requests={activeRequests}
            receiptRequests={requests}
            municipality={municipalities.find((item) => item.id === selectedMunicipalityId) || null}
            canIssuePrescription={canIssuePrescription}
            requestTypes={requestTypes} today={visibleRequestFilters.todayOnly ? today : ""} onOpen={openRequestPreview} onRefresh={refreshRequests} onSave={applyProcedureAction} />
        </Suspense>
      </div>}
      {!quickActive && (requestStatus.loading || requestStatus.error || activeRequests.length === 0 ? (
          <DataGridState loading={requestStatus.loading} error={requestStatus.error} retry={retryRequests} />
        ) : <DataGrid label="Solicitações" stickyHeader className={canManageRequest ? "requests-grid-with-actions" : undefined}
          columns={["Protocolo", "Tutor", "Animal", "Procedimento solicitado", "Responsável", "Agenda", "Tipo de agenda", "Status", ...(canManageRequest ? ["Ações"] : [])]}><tbody>
        {localGridPage(activeRequests, page, paging.pageSize).map((request) => {
          const isAccessRequest = request.__source === ACCESS_REQUEST_SOURCE;
          const appointment = appointments.get(request.id);
          const campaignAppointment = appointment?.kind === ScheduleKind.CAMPAIGN;
          const agendaLabel = appointment ? [appointment.date, scheduleSlotLabel(appointment)].filter(Boolean).join(" · ") : request.preferredSchedule || request.appointment;
          const selfAssignment = canManageRequest && !isAccessRequest ? selfAssignmentFor(request) : null;
          const showRescheduled = request.status === RequestStatus.SCHEDULED && request.rescheduleCount > 0
            && !isAwaitingProcedureClosure(request) && !requestIsInProcedure(request);
          function openRow(row: HTMLTableRowElement) {
            if (isAccessRequest) openReview(request.accessRequest, row);
            else openRequestPreview(request);
          }
          return (
            <DataGridRow key={request.id} label={`Abrir ${isAccessRequest ? "credenciamento" : "solicitação"} #${request.protocol}`} onOpen={openRow}>
              <td>#{request.protocol}</td>
              <td>{displayText(request.tutor)}</td>
              <td>{request.animals.map((animal) => displayText(animal.name)).join(", ") || "Animal não informado"}</td>
              <td>{isAccessRequest ? "Credenciamento" : requestTypeLabel(request)}
                {request.adoption_id && <small className="tw:block tw:text-ui-muted">{ADOPTION_REQUEST_SOURCE_LABEL}</small>}
              </td>
              <td>{displayText(request.responsible) || "—"}</td>
              <td>{agendaLabel || "—"}
                {campaignAppointment && appointment.locationName && <small className="tw:block">{appointment.locationName}</small>}
              </td>
              <td>
                {campaignAppointment
                  ? <span className="tw:font-semibold tw:text-[#c2410c]">BusCão</span>
                  : agendaLabel ? "Normal" : "—"}
              </td>
              <td>
                {isClosedRequest(request) ? (
                  <span className={`tc-result-badge tc-result-badge--${request.status === RequestStatus.COMPLETED ? "success" : "canceled"}`}>
                    {requestResultLabel(request)}
                  </span>
                ) : showRescheduled ? (
                  <span className="prm-reschedule-badge">Reagendado</span>
                ) : (
                  <StatusBadge status={request.status} label={requestResultLabel(request)} className={`triage-status-badge ${triageStatusTone(request)}`} />
                )}
              </td>
              {canManageRequest && <td>{selfAssignment ? (
                <Button variant="icon" title="Assumir solicitação" aria-label="Assumir solicitação" aria-disabled={assuming || undefined}
                  onClick={(event) => {
                    event.stopPropagation();
                    void assumeRequest(request, selfAssignment);
                  }}><Hand size={18} aria-hidden="true" /></Button>
              ) : !isAccessRequest && <RegisterArrivalButton request={request} requestTypes={requestTypes} today={today}
                onChooseVisit={() => openRequestPreview(request, true)} onSave={applyProcedureAction}
                onError={(detail) => showToast?.({ title: "Não foi possível registrar a chegada", tone: "warning", detail })} />}</td>}
            </DataGridRow>
          );
        })}
      </tbody></DataGrid>)}
      {!quickActive && <GridPagination {...paging} page={page} total={activeRequests.length} busy={requestStatus.loading || Boolean(requestStatus.error)} />}
      {reviewModal}

      {filtersOpen && (
        <RequestFiltersDrawer
          filters={requestFilters}
          counts={filterCounts}
          typeOptions={typeOptions}
          assigneeOptions={assigneeOptions}
          locationOptions={locationOptions}
          onToggleSchedule={requestFilterActions.toggleSchedule}
          onToggleArrival={canManageRequest ? toggleArrivalFilter : undefined}
          onToggleStage={requestFilterActions.toggleStage}
          onToggleType={requestFilterActions.toggleType}
          onToggleAssignee={requestFilterActions.toggleAssignee}
          onClose={() => setFiltersOpen(false)}
        />
      )}

      {preview && (
        <ProcessPreviewModal
          key={preview.id}
          preview={preview}
          openReception={previewReception}
          onRetry={retryPreview}
          readOnly={!canManageRequest}
          canRegisterProcedure={canRegisterProcedure}
          canViewHistory={canEditRequests(currentUser?.role)}
          neighborhoods={neighborhoods}
          onTutorSaved={(request) => updatePreviewTutor(request, refreshRequests)}
          requestTypes={requestTypes}
          documentTypes={documentTypes}
          sectors={activeSectors}
          users={activeUsers}
          municipalities={municipalities}
          scheduleOccurrences={scheduleOccurrences}
          currentUserId={currentUser?.id || ""}
          onClose={closeRequestPreview}
          onRejectProcess={rejectRequestFromProcess}
          onAssign={assignFromPreview}
          onConfirmSpecial={confirmSpecialRequest}
          onProcedureAction={applyProcedureAction}
          onUpdateDocuments={updateDocuments}
        />
      )}

      {createRequestOpen && (
        <ConfigDialogBackdrop>
          <Card className="internal-request-modal" role="dialog" aria-modal="true" aria-labelledby="internal-request-title">
            <header className="tw:flex tw:shrink-0 tw:items-center tw:justify-between tw:gap-3 tw:px-2 tw:py-1">
              <h2 id="internal-request-title" className="tw:m-0 tw:text-base tw:font-semibold tw:text-ui-ink">Nova solicitação</h2>
              <CloseButton onClick={closeCreateRequest} />
            </header>
            {createdRequest ? (
              <div className="nr-body">
                <RequestDoneCard
                  protocol={createdRequest.protocol}
                  followUp={(createdRequest.workflow_data || createdRequest.workflowData)?.followUp}
                  createRequirement={() => createRequestDocumentDataUrl(createdRequest, municipalities.find((item) => item.id === createdRequest.municipalityId))}
                  closeLabel="Fechar"
                  onClose={closeCreateRequest}
                />
              </div>
            ) : (
              <ProcedureRequestForm
                key={`internal-procedure-${selectedMunicipalityId || currentUser.municipalityId || ""}`}
                createRequest={createRequest}
                currentUser={currentUser}
                selectedMunicipalityId={selectedMunicipalityId || currentUser.municipalityId || ""}
                initialMunicipalityId={selectedMunicipalityId || currentUser.municipalityId || ""}
                internalSimple
                onDone={setCreatedRequest}
                requestTypes={requestTypes}
                aiSettings={aiSettings}
                speciesOptions={speciesOptions}
                breeds={breeds}
                neighborhoods={neighborhoods}
              />
            )}
          </Card>
        </ConfigDialogBackdrop>
      )}

    </section>
  );
}
