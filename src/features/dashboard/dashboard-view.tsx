import { useMemo, useState } from "react";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import type { AnyRecord } from "../../types";
import { initialRequestTypes, initialTeams } from "../../domain";
import { buildScheduleOccurrences, scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import type { DashboardData } from "./dashboard-data";
import {
  DashboardPeriod,
  DashboardTab,
  fromInputDate,
  periodRange,
  previousPeriodRange,
  seriesGrouping,
  typedRangeOf,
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
const dateRangeStyle = "tw:flex tw:min-w-0 tw:items-center tw:gap-2 tw:text-sm tw:font-medium tw:text-ui-text tw:max-[420px]:w-full";

// One row of controls scopes the cards and charts to the selected period.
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
  const [customRange, setCustomRange] = useState<TypedRange | null>(null);
  const now = new Date();
  const today = scheduleLocalDate(now);
  const { range, shown, previous, grouping } = useMemo(() => {
    const calendarDay = fromInputDate(today)!;
    const range = customRange
      ? periodRange(DashboardPeriod.CUSTOM, customRange, calendarDay)
      : periodRange(DashboardPeriod.LAST_90_DAYS, { from: "", to: "" }, calendarDay);
    return {
      range, shown: typedRangeOf(range), previous: previousPeriodRange(range),
      grouping: seriesGrouping(range),
    };
  }, [customRange, today]);
  const occurrences = useMemo(() => buildScheduleOccurrences(scheduleDays, scheduleRules), [scheduleDays, scheduleRules]);
  const lastOccurrence = scheduleDate(occurrences[occurrences.length - 1]?.date);
  const adoption = useDashboardAdoption({
    municipalityId: selectedMunicipalityId,
    ...shown,
    reservationsThrough: lastOccurrence > today ? lastOccurrence : today,
  });
  const reservations = "data" in adoption ? adoption.data.reservations : undefined;
  const scheduleNotice = scheduleStatus.loading || scheduleStatus.error
    ? { ...scheduleStatus, retry: retrySchedule } : "data" in adoption ? undefined : adoption;
  const scheduleUsages = useMemo(() => (
    reservations && (tab === DashboardTab.OVERVIEW || tab === DashboardTab.SCHEDULE)
      ? dayUsages(occurrences, requests, today, reservations) : []
  ), [occurrences, requests, today, reservations, tab]);
  const data: DashboardData = {
    requests, scheduleUsages, adoption, neighborhoods, municipalities, requestTypes, teams, currentUser, range,
    scheduleNotice,
    previous, grouping, now,
  };
  // An edited date starts a custom range and keeps the other date as shown.
  const typeDay = (field: keyof TypedRange, value: string) => {
    if (!value) return;
    setCustomRange({ ...shown, [field]: value });
  };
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
          <label className={dateRangeStyle}>
            <span>De</span>
            <Input type="date" value={shown.from} max={shown.to} onChange={(event) => typeDay("from", event.target.value)} />
          </label>
          <label className={dateRangeStyle}>
            <span>até</span>
            <Input type="date" value={shown.to} min={shown.from} onChange={(event) => typeDay("to", event.target.value)} />
          </label>
        </div>
      </div>
      {tab !== DashboardTab.ADOPTION && (requestStatus.loading || requestStatus.error) ? (
        <ChartPanel title="Solicitações">
          <DashboardDataNotice {...requestStatus} retry={retryRequests} />
        </ChartPanel>
      ) : <ActiveTab data={data} />}
    </section>
  );
}
