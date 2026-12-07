import { useMemo } from "react";
import { CalendarCheck, CalendarDays, Gauge, Layers3, Ticket, UserX } from "lucide-react";
import { Metric } from "../../../components/ui";
import { scheduleDate, ScheduleKind, scheduleLocalDate } from "../../../../shared/schedule-contract.js";
import type { DashboardData } from "../dashboard-data";
import { DashboardDataNotice } from "../dashboard-data-notice";
import { formatNumber, formatPercent, pluralize } from "../dashboard-format";
import {
  daysInRange,
  pastDaysInRange,
  entryMatrix,
  hourBandLabel,
  noShowsByTime,
  occupancyByLocation,
  occupancyByTime,
  occupancyByWeekday,
  scheduleSummary,
  scheduleCapacityByKind,
} from "../schedule-metrics";
import { CalendarHeat } from "../charts/calendar-heat";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { ChartPanel } from "../charts/chart-panel";
import { HeatMatrix } from "../charts/heat-matrix";
import { CAMPAIGN_COLOR } from "../charts/chart-colors";

const SHARE_SERIES = [{ key: "value", label: "Ocupação" }];
const NO_SHOW_SERIES = [{ key: "value", label: "Faltas" }];
const CAPACITY_SERIES = [
  { key: ScheduleKind.REGULAR, label: "Agenda Normal" },
  { key: ScheduleKind.CAMPAIGN, label: "BusCão", color: CAMPAIGN_COLOR },
];

export function ScheduleTab({ data }: { data: DashboardData }) {
  const { requests, scheduleUsages: usages, scheduleNotice, range, now } = data;
  const today = scheduleLocalDate(now);
  const calendar = useMemo(() => daysInRange(usages, range)
    .map((day) => ({ ...day, ahead: scheduleDate(day.dateText) > today })), [usages, range, today]);
  const days = useMemo(() => pastDaysInRange(usages, range, now), [usages, range, now]);
  const summary = useMemo(() => scheduleSummary(usages, range, now), [usages, range, now]);
  const byTime = useMemo(() => occupancyByTime(days), [days]);
  const byWeekday = useMemo(() => occupancyByWeekday(days), [days]);
  const byLocation = useMemo(() => occupancyByLocation(days), [days]);
  const noShows = useMemo(() => noShowsByTime(requests, range), [requests, range]);
  const entries = useMemo(() => entryMatrix(requests, range), [requests, range]);
  const ready = !scheduleNotice;
  const capacity = scheduleCapacityByKind(days);
  const hasOfferedSlots = days.some(({ vacancies }) => vacancies > 0);
  const comparison = [
    { label: "Vagas ofertadas", [ScheduleKind.REGULAR]: capacity[ScheduleKind.REGULAR].vacancies, [ScheduleKind.CAMPAIGN]: capacity[ScheduleKind.CAMPAIGN].vacancies },
    { label: "Vagas ocupadas", [ScheduleKind.REGULAR]: capacity[ScheduleKind.REGULAR].used, [ScheduleKind.CAMPAIGN]: capacity[ScheduleKind.CAMPAIGN].used },
  ];
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Dias de agenda" value={ready ? formatNumber(summary.days) : "—"} icon={CalendarDays} trend="até hoje, no período" />
        <Metric title="Vagas ofertadas" value={ready ? formatNumber(summary.vacancies) : "—"} icon={Layers3} trend="até hoje, no período" />
        <Metric title="Ocupação" value={ready ? formatPercent(summary.occupancy) : "—"} icon={Gauge} trend={ready && pluralize(summary.used, "vaga ocupada", "vagas ocupadas")} />
        <Metric title="Faltas" value={formatNumber(noShows.total)} icon={UserX} trend="agendamentos sem comparecimento" />
        <Metric title="Vagas livres à frente" value={ready ? formatNumber(summary.freeAhead) : "—"} icon={Ticket} trend="de hoje em diante" />
        <Metric
          title="Próximo dia com vaga"
          value={ready ? summary.nextOpenDay?.dateText.slice(0, 5) ?? "Nenhum" : "—"}
          icon={CalendarCheck}
          trend={ready && (summary.nextOpenDay ? pluralize(summary.nextOpenDay.remaining, "vaga livre", "vagas livres") : "sem vagas nas próximas agendas")}
        />
      </div>
      <div className="dash-grid">
        <ChartPanel wide title="Vagas na Agenda Normal e no BusCão" subtitle="Vagas ofertadas e ocupadas no período, até hoje.">
          {scheduleNotice ? <DashboardDataNotice {...scheduleNotice} /> : <CategoryBarChart data={comparison} series={CAPACITY_SERIES}
            emptyText="Nenhuma vaga ofertada no período até hoje." caption="Vagas ofertadas e ocupadas por tipo de agenda" />}
        </ChartPanel>
        {ready && <>
          <ChartPanel wide title="Ocupação de cada dia" subtitle="Cada dia de agenda colorido por quanto das vagas foi ocupado.">
            <CalendarHeat days={calendar} />
          </ChartPanel>
          <ChartPanel wide title="Ocupação por horário" subtitle="Percentual de vagas ocupadas a cada hora do dia.">
            <CategoryBarChart hourly showZeroValues={hasOfferedSlots} data={byTime}
              series={SHARE_SERIES} format={formatPercent} maxValue={100} missingValueLabel="Sem agenda"
              emptyText="Nenhuma vaga ofertada no período até hoje." caption="Ocupação das vagas por horário" />
          </ChartPanel>
        </>}
        <ChartPanel wide title="Faltas por horário" subtitle="Quantidade de faltas pela hora agendada.">
          <CategoryBarChart hourly data={noShows.hours} series={NO_SHOW_SERIES} caption="Quantidade de faltas por horário"
            emptyText={noShows.total ? "As faltas registradas estão sem horário." : "Nenhuma falta registrada no período."} />
          {!!noShows.withoutTime?.value && (
            <p className="tw:m-0 tw:border-t tw:border-card-border tw:pt-3 tw:text-sm tw:text-ui-muted">
              <strong>{noShows.withoutTime.label}</strong> · {pluralize(noShows.withoutTime.value, "falta", "faltas")} · {noShows.withoutTime.detail}
            </p>
          )}
        </ChartPanel>
        {ready && <ChartPanel title="Ocupação por dia da semana" subtitle="Que dia da semana rende mais.">
          <CategoryBarChart data={byWeekday} showZeroValues series={SHARE_SERIES} format={formatPercent} maxValue={100}
            emptyText="Nenhuma vaga ofertada no período até hoje." caption="Ocupação das vagas por dia da semana" />
        </ChartPanel>}
        {ready && byLocation.length > 0 && (
          <ChartPanel title="Ocupação por unidade de atendimento" subtitle="Percentual e total de vagas ocupadas em cada unidade.">
            <CategoryBarChart data={byLocation} series={SHARE_SERIES} layout={BarLayout.BARS} format={formatPercent} maxValue={100} barLabelKey="barLabel" caption="Ocupação das vagas por unidade de atendimento" />
          </ChartPanel>
        )}
        <ChartPanel wide title="Quando as solicitações chegam" subtitle="Dia da semana e horário em que as solicitações do período foram registradas.">
          <HeatMatrix
            data={entries}
            caption="Solicitações do período por dia da semana e faixa de horário"
            rowHeader="Dia"
            emptyText="Nenhuma solicitação com hora de registro no período."
            describe={(row, column, value) => `${row}, ${hourBandLabel(column)}: ${pluralize(value, "solicitação", "solicitações")}`}
          />
        </ChartPanel>
      </div>
    </>
  );
}
