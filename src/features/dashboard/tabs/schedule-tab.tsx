import { useMemo } from "react";
import { CalendarCheck, CalendarDays, Gauge, Layers3, Ticket, UserX } from "lucide-react";
import { Metric } from "../../../components/ui";
import type { DashboardData } from "../dashboard-data";
import { formatNumber, formatPercent, pluralize } from "../dashboard-format";
import {
  dayUsages,
  daysInRange,
  pastDaysInRange,
  entryMatrix,
  hourBandLabel,
  noShowCount,
  noShowsByTime,
  occupancyByLocation,
  occupancyByTime,
  occupancyByWeekday,
  scheduleSummary,
} from "../schedule-metrics";
import { CalendarHeat } from "../charts/calendar-heat";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { ChartPanel } from "../charts/chart-panel";
import { HeatMatrix } from "../charts/heat-matrix";

const SHARE_SERIES = [{ key: "value", label: "Ocupação" }];
const NO_SHOW_SERIES = [{ key: "value", label: "Faltas" }];

export function ScheduleTab({ data }: { data: DashboardData }) {
  const { requests, scheduleDays, scheduleRules, range, now } = data;
  const usages = useMemo(() => dayUsages(scheduleDays, requests, scheduleRules, now), [scheduleDays, requests, scheduleRules, now]);
  const calendar = useMemo(() => daysInRange(usages, range).map((day) => ({ ...day, ahead: day.date > now })), [usages, range, now]);
  const days = useMemo(() => pastDaysInRange(usages, range, now), [usages, range, now]);
  const summary = useMemo(() => scheduleSummary(usages, range, now), [usages, range, now]);
  const byTime = useMemo(() => occupancyByTime(days), [days]);
  const byWeekday = useMemo(() => occupancyByWeekday(days), [days]);
  const byLocation = useMemo(() => occupancyByLocation(days), [days]);
  const noShows = useMemo(() => noShowsByTime(requests, range), [requests, range]);
  const missed = useMemo(() => noShowCount(requests, range), [requests, range]);
  const entries = useMemo(() => entryMatrix(requests, range), [requests, range]);
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Dias de agenda" value={formatNumber(summary.days)} icon={CalendarDays} trend="já realizados no período" />
        <Metric title="Vagas ofertadas" value={formatNumber(summary.vacancies)} icon={Layers3} trend="nos dias que já passaram" />
        <Metric title="Ocupação" value={formatPercent(summary.occupancy)} icon={Gauge} trend={pluralize(summary.used, "vaga ocupada", "vagas ocupadas")} />
        <Metric title="Faltas" value={formatNumber(missed)} icon={UserX} trend="agendados que não vieram" />
        <Metric title="Vagas livres à frente" value={formatNumber(summary.freeAhead)} icon={Ticket} trend="de hoje em diante" />
        <Metric
          title="Próximo dia com vaga"
          value={summary.nextOpenDay ? summary.nextOpenDay.dateText.slice(0, 5) : "Nenhum"}
          icon={CalendarCheck}
          trend={summary.nextOpenDay ? pluralize(summary.nextOpenDay.remaining, "vaga livre", "vagas livres") : "sem vagas nas próximas agendas"}
        />
      </div>
      <div className="dash-grid">
        <ChartPanel wide title="Ocupação de cada dia" subtitle="Cada dia de agenda colorido por quanto das vagas foi ocupado.">
          <CalendarHeat days={calendar} />
        </ChartPanel>
        <ChartPanel wide title="Ocupação por horário" subtitle="Percentual de vagas ocupadas a cada hora do dia.">
          <CategoryBarChart hourly data={byTime} series={SHARE_SERIES} format={formatPercent} maxValue={100} missingValueLabel="Sem agenda" caption="Ocupação das vagas por horário" />
        </ChartPanel>
        <ChartPanel wide title="Faltas por horário" subtitle="Quantidade de faltas pela hora agendada.">
          <CategoryBarChart hourly data={noShows.hours} series={NO_SHOW_SERIES} caption="Quantidade de faltas por horário" />
          {noShows.withoutTime && (
            <p className="tw:m-0 tw:border-t tw:border-card-border tw:pt-3 tw:text-sm tw:text-ui-muted">
              <strong>{noShows.withoutTime.label}</strong> · {pluralize(noShows.withoutTime.value, "falta", "faltas")} · {noShows.withoutTime.detail}
            </p>
          )}
        </ChartPanel>
        <ChartPanel title="Ocupação por dia da semana" subtitle="Que dia da semana rende mais.">
          <CategoryBarChart data={byWeekday} series={SHARE_SERIES} format={formatPercent} maxValue={100} caption="Ocupação das vagas por dia da semana" />
        </ChartPanel>
        {byLocation.length > 0 && (
          <ChartPanel title="Ocupação por unidade de atendimento" subtitle="Percentual e total de vagas ocupadas em cada unidade.">
            <CategoryBarChart data={byLocation} series={SHARE_SERIES} layout={BarLayout.BARS} format={formatPercent} maxValue={100} barLabelKey="barLabel" caption="Ocupação das vagas por unidade de atendimento" />
          </ChartPanel>
        )}
        <ChartPanel wide title="Quando as solicitações chegam" subtitle="Dia da semana e horário em que as solicitações do período foram registradas.">
          <HeatMatrix
            data={entries}
            caption="Solicitações do período por dia da semana e faixa de horário"
            rowHeader="Dia"
            describe={(row, column, value) => `${row}, ${hourBandLabel(column)}: ${pluralize(value, "solicitação", "solicitações")}`}
          />
        </ChartPanel>
      </div>
    </>
  );
}
