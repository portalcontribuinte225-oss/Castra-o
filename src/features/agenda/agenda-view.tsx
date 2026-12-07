import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildScheduleOccurrences, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import type { AnyRecord } from "../../types";
import { isGlobalRole } from "../../utils";
import { ProcessPreviewModal } from "../process-modal/process-modal";
import { canEditRequests, useRequestActions } from "../request-actions/request-actions";
import { ActiveFiltersBar } from "../request-filters/active-filters-bar";
import { FiltersToolbar } from "../../components/filters-toolbar";
import { agendaRange, calendarDate, calendarKey, MONTHS, moveAgendaDate } from "./agenda-calendar";
import type { AgendaViewMode } from "./agenda-calendar";
import { MonthCalendar, WeekCalendar, YearCalendar } from "./agenda-calendar-grid";
import { agendaAdoptionVisits, agendaDayCapacity, agendaDays, buildAgendaVisits, summarizeAgenda } from "./agenda-data";
import { useAgendaAdoptionVisits } from "../adoption/use-adoption-visits";
import { buildAgendaFilterPills, clearAgendaFilter, filterAgendaVisits, initialAgendaFilters, toggleAgendaFilter } from "./agenda-filters";
import type { AgendaFilters } from "./agenda-filters";
import { AgendaFiltersDrawer } from "./agenda-filters-drawer";
import { AgendaDayDrawer, AgendaList, DayAgenda, municipalityLabels } from "./agenda-visit-list";
import { CampaignDayView } from "./campaign-day-view";

const viewTabs: { id: AgendaViewMode; label: string }[] = [
  { id: "month", label: "Mês" },
  { id: "week", label: "Semana" },
  { id: "day", label: "Dia" },
  { id: "year", label: "Ano" },
  { id: "list", label: "Lista" },
];

export function AgendaView({
  requests = [],
  scheduleDays = [],
  scheduleRules = [],
  patchRequest,
  runProcedureAction,
  currentUser,
  canManageRequest = canEditRequests(currentUser?.role),
  canRegisterProcedure = canManageRequest,
  showToast,
  requestTypes = [],
  documentTypes = [],
  teams = { sectors: [], users: [] },
  municipalities = [],
  neighborhoods = [],
  refreshRequests,
  selectedMunicipalityId = "",
  openAdoptionFromAgenda,
}: AnyRecord) {
  const today = scheduleLocalDate();
  const [view, setView] = useState<AgendaViewMode>("month");
  const [showCampaign, setShowCampaign] = useState(false);
  const scheduleOccurrences = useMemo(() => buildScheduleOccurrences(scheduleDays, scheduleRules), [scheduleDays, scheduleRules]);
  const [date, setDate] = useState(() => calendarDate(today));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [filters, setFilters] = useState<AgendaFilters>(initialAgendaFilters);
  const [filtersDraft, setFiltersDraft] = useState<AgendaFilters | null>(null);
  const activeViewButton = useRef<HTMLButtonElement>(null);
  const dayPanelReturnFocus = useRef<HTMLButtonElement>(null);
  const processReturnFocus = useRef<HTMLButtonElement>(null);

  const {
    preview, openRequest, retryPreview, closePreview, updatePreviewTutor, activeSectors, activeUsers,
    applyProcedureAction, updateDocuments, assignFromPreview, rejectRequestFromProcess, confirmSpecialRequest,
  } = useRequestActions({ patchRequest, runProcedureAction, currentUser, teams, showToast });

  const { from, to } = agendaRange(date, view);
  const adoptionVisits = useAgendaAdoptionVisits(selectedMunicipalityId, from, to, isGlobalRole(currentUser?.role));
  const visits = useMemo(() => [...buildAgendaVisits(requests, requestTypes), ...agendaAdoptionVisits(adoptionVisits.data || [])]
    .sort((left, right) => left.date.localeCompare(right.date) || (left.time || "24:00").localeCompare(right.time || "24:00")),
  [requests, requestTypes, adoptionVisits.data]);
  const periodVisits = useMemo(() => visits.filter((visit) => visit.date >= from && visit.date <= to), [visits, from, to]);
  const displayedVisits = useMemo(() => filterAgendaVisits(periodVisits, filters), [periodVisits, filters]);
  const capacity = useMemo(() => agendaDayCapacity(scheduleDays, scheduleRules, requests, { from, to }, today, adoptionVisits.data),
    [scheduleDays, scheduleRules, requests, from, to, today, adoptionVisits.data]);
  const getDay = useMemo(() => agendaDays(capacity, displayedVisits), [capacity, displayedVisits]);
  const locations = useMemo(() => municipalityLabels(municipalities), [municipalities]);
  const summary = useMemo(() => summarizeAgenda(filterAgendaVisits(visits, filters), today, { from, to }), [visits, filters, from, to, today]);
  const typeOptions = useMemo(() => [...new Set(visits.flatMap((visit) => visit.typeLabels))]
    .map((label) => ({ value: label, label })), [visits]);
  const filterPills = buildAgendaFilterPills(filters, typeOptions);
  const summaryCards = [
    { label: "Hoje", count: summary.today, color: "tw:text-ui-ink" },
    { label: "Semana", count: summary.week, color: "tw:text-ui-ink" },
    { label: "Realizados no período", count: summary.completed, color: "tw:text-ui-accent-strong" },
    { label: "Cancelados no período", count: summary.cancelled, color: "tw:text-ui-danger" },
  ];
  const year = date.getFullYear();
  const yearOptions = Array.from({ length: 6 }, (_, index) => year - 2 + index).filter((value) => calendarKey(new Date(value, 0, 1)));

  function openDay(key: string, trigger: HTMLButtonElement) {
    const outsidePeriod = key < from || key > to;
    dayPanelReturnFocus.current = outsidePeriod ? activeViewButton.current : trigger;
    if (outsidePeriod) setDate(calendarDate(key));
    setSelectedDay(key);
  }

  function openProcess(request: AnyRecord, trigger: HTMLButtonElement) {
    processReturnFocus.current = trigger;
    openRequest(request);
  }

  function closeProcess() {
    if (!processReturnFocus.current?.isConnected) activeViewButton.current?.focus();
    processReturnFocus.current = null;
    closePreview();
  }

  function moveDate(steps: number) {
    const next = moveAgendaDate(date, view, steps);
    if (calendarKey(next)) setDate(next);
  }

  const grid = { date, today, getDay, onOpenDay: openDay };
  const visitView = { locations, onOpenProcess: openProcess, onOpenAdoption: openAdoptionFromAgenda };
  return <section className="ag-root">
    {adoptionVisits.error && <p className="form-error-msg" role="alert">{adoptionVisits.error} <Button variant="outline" onClick={adoptionVisits.refresh}>Tentar novamente</Button></p>}
    <div className="tw:grid tw:min-w-0 tw:gap-2.5">
      <div className="page-toolbar ag-header-row">
        {!showCampaign && <div className="ag-month-jump">
          <select className="ag-select" aria-label="Mês" value={date.getMonth()} onChange={(event) => setDate(new Date(year, Number(event.target.value), 1))}>
            {MONTHS.map((label, index) => <option key={label} value={index}>{label}</option>)}
          </select>
          <select className="ag-select" aria-label="Ano" value={year} onChange={(event) => setDate(new Date(Number(event.target.value), date.getMonth(), 1))}>
            {yearOptions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <Button variant="icon" onClick={() => moveDate(-1)} aria-label="Anterior"><ChevronLeft size={13} aria-hidden="true" /></Button>
          <Button variant="icon" onClick={() => moveDate(1)} aria-label="Próximo"><ChevronRight size={13} aria-hidden="true" /></Button>
        </div>}
        <div className="ag-header-fill" />
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:max-[900px]:w-full tw:max-[900px]:justify-center" role="group" aria-label="Visualização da agenda">
          {viewTabs.map((tab) => <Button key={tab.id} ref={!showCampaign && tab.id === view ? activeViewButton : undefined} variant="outline"
            className="tw:aria-pressed:border-ui-accent tw:aria-pressed:bg-ui-accent-soft tw:aria-pressed:text-ui-accent-strong"
            aria-pressed={!showCampaign && tab.id === view} onClick={() => { setShowCampaign(false); setView(tab.id); }}>{tab.label}</Button>)}
          <Button variant="outline" className="tw:aria-pressed:border-ui-accent tw:aria-pressed:bg-ui-accent-soft" aria-pressed={showCampaign}
            ref={showCampaign ? activeViewButton : undefined} onClick={() => setShowCampaign(true)}>Dia do Buscão</Button>
        </div>
        {!showCampaign && <FiltersToolbar sectionLabel="Agenda" activePillCount={filterPills.length} drawerOpen={filtersDraft !== null} onOpenDrawer={() => setFiltersDraft(filters)} />}
      </div>
      {!showCampaign && filterPills.length > 0 && <ActiveFiltersBar resultCount={displayedVisits.length} pills={filterPills} canClear
        onClearDimension={(dimension) => setFilters((current) => clearAgendaFilter(current, dimension))} onClearAll={() => setFilters(initialAgendaFilters)} />}
    </div>

    {showCampaign ? <CampaignDayView today={today} days={scheduleDays} rules={scheduleRules} occurrences={scheduleOccurrences} requests={requests}
      requestTypes={requestTypes} municipalities={municipalities} onOpen={openProcess} onAction={canManageRequest ? runProcedureAction : undefined} /> : <>
    <div className="ag-summary-row">
      {summaryCards.map(({ label, count, color }) => <Card key={label}
        className="tw:grid tw:h-[clamp(66px,11vh,96px)] tw:content-center tw:justify-items-center tw:gap-1.5 tw:p-2 tw:text-center">
        <strong className={`tw:text-[clamp(1.65rem,2.4vw,2.15rem)] tw:leading-none tw:font-semibold tw:tabular-nums ${color}`}>{count}</strong>
        <span className="tw:text-[0.68rem] tw:leading-none tw:font-medium tw:text-ui-muted">{label}</span>
      </Card>)}
    </div>

    <div className="ag-canvas" key={view}>
      {view === "month" && <MonthCalendar {...grid} selectedDay={selectedDay} />}
      {view === "week" && <WeekCalendar {...grid} />}
      {view === "day" && <DayAgenda date={from} day={getDay(from)} today={today} {...visitView} />}
      {view === "year" && <YearCalendar {...grid} onOpenMonth={(key) => { setDate(calendarDate(key)); setView("month"); }} />}
      {view === "list" && <AgendaList visits={displayedVisits} {...visitView} />}
    </div>
    </>}

    {selectedDay && <AgendaDayDrawer date={selectedDay} day={getDay(selectedDay)} today={today} {...visitView} returnFocus={dayPanelReturnFocus.current}
      onClose={() => setSelectedDay(null)} onOpenProcess={(request) => {
        setSelectedDay(null);
        openProcess(request, dayPanelReturnFocus.current || activeViewButton.current);
      }} />}

    {filtersDraft && <AgendaFiltersDrawer visits={periodVisits} filters={filtersDraft} typeOptions={typeOptions}
      onToggle={(dimension, value) => setFiltersDraft((current) => current && toggleAgendaFilter(current, dimension, value))}
      onClear={() => setFiltersDraft(initialAgendaFilters)}
      onApply={() => { setFilters(filtersDraft); setFiltersDraft(null); }} onClose={() => setFiltersDraft(null)} />}

    {preview && <ProcessPreviewModal
      key={preview.id}
      preview={preview}
      onRetry={retryPreview}
      readOnly={!canManageRequest}
      canRegisterProcedure={canRegisterProcedure}
      neighborhoods={neighborhoods}
      onTutorSaved={(request) => updatePreviewTutor(request, refreshRequests)}
      requestTypes={requestTypes}
      documentTypes={documentTypes}
      sectors={activeSectors}
      users={activeUsers}
      municipalities={municipalities}
      scheduleOccurrences={scheduleOccurrences}
      currentUserId={currentUser?.id || ""}
      returnFocus={processReturnFocus.current}
      onClose={closeProcess}
      onRejectProcess={rejectRequestFromProcess}
      onAssign={assignFromPreview}
      onConfirmSpecial={confirmSpecialRequest}
      onProcedureAction={applyProcedureAction}
      onUpdateDocuments={updateDocuments}
    />}
  </section>;
}
