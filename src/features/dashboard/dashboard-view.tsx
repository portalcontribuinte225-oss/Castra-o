import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import type { AnyRecord } from "../../types";
import { initialRequestTypes, initialTeams } from "../../domain";
import { buildScheduleOccurrences, scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import type { DashboardData } from "./dashboard-data";
import {
  DashboardTab,
  periodRange,
  type TypedRange,
} from "./dashboard-period";
import { AnimalsTab } from "./tabs/animals-tab";
import { AdoptionTab } from "./tabs/adoption-tab";
import { NeighborhoodsTab } from "./tabs/neighborhoods-tab";
import { OverviewTab } from "./tabs/overview-tab";
import { QueueTab } from "./tabs/queue-tab";
import { ScheduleTab } from "./tabs/schedule-tab";
import { TeamTab } from "./tabs/team-tab";
import { dayUsages } from "./schedule-metrics";
import { useDashboardAdoption } from "./use-dashboard-adoption";
import { ChartPanel } from "./charts/chart-panel";
import { DashboardDataNotice } from "./dashboard-data-notice";

const TABS: { id: DashboardTab; label: string; view: (props: { data: DashboardData }) => JSX.Element }[] = [
  { id: DashboardTab.OVERVIEW, label: "Visão geral", view: OverviewTab },
  { id: DashboardTab.QUEUE, label: "Fila", view: QueueTab },
  { id: DashboardTab.SCHEDULE, label: "Agenda e horários", view: ScheduleTab },
  { id: DashboardTab.NEIGHBORHOODS, label: "Bairros", view: NeighborhoodsTab },
  { id: DashboardTab.TEAM, label: "Equipe", view: TeamTab },
  { id: DashboardTab.ANIMALS, label: "Animais", view: AnimalsTab },
  { id: DashboardTab.ADOPTION, label: "Adoção", view: AdoptionTab },
];

const pressedControlStyle = "tw:border-card-border tw:bg-card-surface tw:font-medium tw:text-ui-text tw:enabled:hover:bg-card-page tw:aria-pressed:border-[color:var(--ink-700)] tw:aria-pressed:bg-[var(--ui-action-soft)] tw:aria-pressed:font-semibold tw:aria-pressed:text-[color:var(--selected-ink)]";
const DATE_FIELDS = [{ field: "from", label: "De" }, { field: "to", label: "Até" }] as const;

export function DashboardView({
  requests = [],
  scheduleDays = [],
  scheduleRules = [],
  neighborhoods = [],
  municipalities = [],
  requestTypes = initialRequestTypes,
  teams = initialTeams,
  currentUser = null,
  selectedMunicipalityId = "",
  requestStatus = { loading: false, error: "" },
  retryRequests,
  scheduleStatus = { loading: false, error: "" },
  retrySchedule,
}: AnyRecord) {
  const [tab, setTab] = useState(DashboardTab.OVERVIEW);
  const [dates, setDates] = useState<TypedRange>({ from: "", to: "" });
  const now = new Date();
  const today = scheduleLocalDate(now);
  const range = useMemo(() => periodRange(dates), [dates]);
  const occurrences = useMemo(() => range ? buildScheduleOccurrences(scheduleDays, scheduleRules, dates.from, dates.to) : [],
    [scheduleDays, scheduleRules, dates, range]);
  const adoption = useDashboardAdoption(range ? {
    municipalityId: selectedMunicipalityId,
    from: dates.from || undefined,
    to: dates.to || undefined,
    reservationsFrom: scheduleDate(occurrences[0]?.date) || undefined,
    reservationsThrough: scheduleDate(occurrences[occurrences.length - 1]?.date) || undefined,
  } : null);
  const reservations = "data" in adoption ? adoption.data.reservations : undefined;
  const scheduleNotice = scheduleStatus.loading || scheduleStatus.error
    ? { ...scheduleStatus, retry: retrySchedule } : "data" in adoption ? undefined : adoption;
  const scheduleUsages = useMemo(() => (
    reservations && (tab === DashboardTab.OVERVIEW || tab === DashboardTab.SCHEDULE)
      ? dayUsages(occurrences, requests, today, reservations) : []
  ), [occurrences, requests, today, reservations, tab]);
  const data: DashboardData | null = range && {
    requests, scheduleUsages, adoption, neighborhoods, municipalities, requestTypes, teams, currentUser, range,
    scheduleNotice, now,
  };
  const typeDay = (field: keyof TypedRange, value: string) => setDates((current) => ({ ...current, [field]: value }));
  const ActiveTab = (TABS.find((item) => item.id === tab) || TABS[0]).view;
  return (
    <section className="dash-root">
      <div className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
        <nav className="tw:grid tw:min-w-0 tw:max-w-full tw:grid-flow-col tw:auto-cols-fr tw:gap-1.5 tw:max-[900px]:w-full tw:max-[900px]:grid-flow-row tw:max-[900px]:grid-cols-3 tw:max-[480px]:grid-cols-2" aria-label="Abas do painel">
          {TABS.map((item) => (
            <Button key={item.id} variant="custom" className={`${pressedControlStyle} tw:min-w-0`} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
              {item.label}
            </Button>
          ))}
        </nav>
        <div className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-2" role="group" aria-label="Período">
          {DATE_FIELDS.map(({ field, label }) => (
            <div key={field} className="tw:flex tw:min-w-0 tw:items-center tw:gap-1 tw:max-[420px]:w-full">
              <label className="tw:flex tw:min-w-0 tw:items-center tw:gap-2 tw:text-sm tw:font-medium tw:text-ui-text tw:max-[420px]:grow">
                <span className="tw:w-5">{label}</span>
                <Input type="date" value={dates[field]} aria-invalid={!range} aria-describedby={range ? undefined : "dash-period-error"}
                  onChange={(event) => typeDay(field, event.target.value)} />
              </label>
              {dates[field] && (
                <Button variant="icon" aria-label={field === "from" ? "Limpar data inicial" : "Limpar data final"}
                  onClick={() => typeDay(field, "")}><X size={16} aria-hidden="true" /></Button>
              )}
            </div>
          ))}
        </div>
      </div>
      {!data ? (
        <p id="dash-period-error" className="tw:m-0 tw:text-sm tw:text-red-700" role="alert">
          {dates.from && dates.to && dates.from > dates.to ? "A data final deve ser igual ou posterior à inicial." : "Informe uma data válida."}
        </p>
      ) : tab !== DashboardTab.ADOPTION && (requestStatus.loading || requestStatus.error) ? (
        <ChartPanel title="Solicitações">
          <DashboardDataNotice {...requestStatus} retry={retryRequests} />
        </ChartPanel>
      ) : <ActiveTab data={data} />}
    </section>
  );
}
