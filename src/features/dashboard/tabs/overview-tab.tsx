import { useMemo } from "react";
import { CircleCheck, ClipboardList, Clock, FileText, TriangleAlert, UserCheck } from "lucide-react";
import { ScheduleKind } from "../../../../shared/schedule-contract.js";
import { Metric } from "../../../components/ui";
import { DashboardDataNotice } from "../dashboard-data-notice";
import type { DashboardData } from "../dashboard-data";
import { formatDays, formatNumber, formatPercent } from "../dashboard-format";
import { flowSeries, openQueueSize, periodTotals, queueAlerts, queueStageCounts, type QueueAlert } from "../overview-metrics";
import { observedPeriod, previousPeriodRange } from "../dashboard-period";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { ChartPanel } from "../charts/chart-panel";
import { SharePie } from "../charts/pie-chart";
import { KpiTrend, TrendGoal, TrendUnit } from "../charts/kpi-trend";
import { TimeLineChart } from "../charts/time-line-chart";
import { daysInRange, scheduleCapacityByKind } from "../schedule-metrics";
import { CAMPAIGN_COLOR } from "../charts/chart-colors";

function AlertList({ items }: { items: QueueAlert[] }) {
  return (
    <ul className="dash-alerts">
      {items.map((item) => {
        const Icon = item.value ? TriangleAlert : CircleCheck;
        return (
          <li key={item.label} className={item.value ? "is-warn" : "is-ok"}>
            <Icon size={18} aria-hidden="true" />
            <strong>{formatNumber(item.value)}</strong>
            <span>{item.label}</span>
            <small>{item.detail}</small>
          </li>
        );
      })}
    </ul>
  );
}

export function OverviewTab({ data }: { data: DashboardData }) {
  const { requests, scheduleNotice, scheduleUsages, range, now } = data;
  const current = useMemo(() => periodTotals(requests, observedPeriod(range, now)), [requests, range, now]);
  const before = useMemo(() => {
    const previous = previousPeriodRange(range, now);
    return previous ? periodTotals(requests, previous) : null;
  }, [requests, range, now]);
  const queue = useMemo(() => openQueueSize(requests), [requests]);
  const flow = useMemo(() => flowSeries(requests, range, now), [requests, range, now]);
  const stages = useMemo(() => queueStageCounts(requests), [requests]);
  const alerts = useMemo(() => queueAlerts(requests, now), [requests, now]);
  const capacity = scheduleCapacityByKind(daysInRange(scheduleUsages, range));
  const occupied = [
    { label: "Agenda Normal", value: capacity[ScheduleKind.REGULAR].used },
    { label: "BusCão", value: capacity[ScheduleKind.CAMPAIGN].used },
  ];
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Solicitações" value={formatNumber(current.entries)} icon={FileText} trend={before ? <KpiTrend current={current.entries} previous={before.entries} /> : "por data de entrada"} />
        <Metric title="Fila ativa" value={formatNumber(queue)} icon={ClipboardList} trend="em aberto hoje" />
        <Metric title="Realizadas" value={formatNumber(current.completed)} icon={CircleCheck} trend={before ? <KpiTrend current={current.completed} previous={before.completed} /> : "por data de realização"} />
        <Metric
          title="Comparecimento"
          value={formatPercent(current.attendanceRate)}
          icon={UserCheck}
          trend={before ? <KpiTrend current={current.attendanceRate} previous={before.attendanceRate} unit={TrendUnit.POINTS} /> : "dos agendamentos com resultado"}
        />
        <Metric
          title="Tempo até concluir"
          value={formatDays(current.averageDaysToComplete)}
          icon={Clock}
          trend={before ? <KpiTrend current={current.averageDaysToComplete} previous={before.averageDaysToComplete} unit={TrendUnit.DAYS} goal={TrendGoal.FALL} /> : "média das realizadas"}
        />
      </div>
      <div className="dash-grid dash-overview-grid">
        <ChartPanel wide title="Entradas e realizadas" subtitle="Quando as entradas passam das realizadas, a fila cresce.">
          <TimeLineChart
            data={flow}
            series={[{ key: "entries", label: "Entradas" }, { key: "completed", label: "Realizadas" }]}
            caption="Solicitações que entraram e que foram realizadas, por período"
            emptyText="Nenhuma entrada ou conclusão no período."
          />
        </ChartPanel>
        <ChartPanel title="Fila atual por etapa" subtitle="Solicitações em aberto hoje.">
          <CategoryBarChart data={stages} layout={BarLayout.BARS} series={[{ key: "value", label: "Solicitações" }]}
            caption="Solicitações em aberto por etapa" emptyText="Nenhuma solicitação em aberto." />
        </ChartPanel>
        <ChartPanel title="Agenda Normal × BusCão" subtitle="Vagas ocupadas no histórico e reservas futuras no período.">
          {scheduleNotice ? <DashboardDataNotice {...scheduleNotice} /> : (
            <SharePie items={occupied} colors={{ BusCão: CAMPAIGN_COLOR }} showCount showZeroValues
              caption="Vagas ocupadas e reservadas por tipo de agenda" emptyText="Nenhuma vaga ocupada ou reservada no período." />
          )}
        </ChartPanel>
        <ChartPanel title="Pede atenção hoje" subtitle="Solicitações em aberto que precisam de alguém.">
          <AlertList items={alerts} />
        </ChartPanel>
      </div>
    </>
  );
}
