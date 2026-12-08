import { useMemo } from "react";
import { CalendarCheck, CalendarDays, Gauge, Layers3, Ticket, UserX } from "lucide-react";
import { Metric } from "../../../components/ui";
import { scheduleDate, ScheduleKind, scheduleLocalDate } from "../../../../shared/schedule-contract.js";
import { fromInputDate, observedPeriod } from "../dashboard-period";
import type { DashboardData } from "../dashboard-data";
import { DashboardDataNotice } from "../dashboard-data-notice";
import { formatDate, formatNumber, formatPercent, pluralize } from "../dashboard-format";
import {
  daysInRange,
  pastDaysInRange,
  noShowsByTime,
  occupancyByLocation,
  occupancyByTime,
  occupancyByWeekday,
  scheduleSummary,
  scheduleCapacityByKind,
  upcomingDays,
} from "../schedule-metrics";
import { CalendarHeat } from "../charts/calendar-heat";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { ChartEmpty, ChartPanel } from "../charts/chart-panel";
import { CAMPAIGN_COLOR } from "../charts/chart-colors";

const SHARE_SERIES = [{ key: "value", label: "Ocupação" }];
const NO_SHOW_SERIES = [{ key: "value", label: "Faltas" }];
const AGENDA_TYPES = [
  { kind: ScheduleKind.REGULAR, label: "Agenda Normal", color: "var(--dash-series-1)" },
  { kind: ScheduleKind.CAMPAIGN, label: "BusCão", color: CAMPAIGN_COLOR },
] as const;

export function ScheduleTab({ data }: { data: DashboardData }) {
  const { requests, scheduleUsages: usages, scheduleNotice, range, now } = data;
  const today = scheduleLocalDate(now);
  const inRange = useMemo(() => daysInRange(usages, range), [usages, range]);
  const calendar = useMemo(() => inRange.map((day) => ({ ...day, ahead: scheduleDate(day.dateText) >= today })), [inRange, today]);
  const capacity = useMemo(() => scheduleCapacityByKind(upcomingDays(inRange, now)), [inRange, now]);
  const days = useMemo(() => pastDaysInRange(usages, range, now), [usages, range, now]);
  const summary = useMemo(() => scheduleSummary(usages, range, now), [usages, range, now]);
  const byTime = useMemo(() => occupancyByTime(days), [days]);
  const byWeekday = useMemo(() => occupancyByWeekday(days), [days]);
  const byLocation = useMemo(() => occupancyByLocation(days), [days]);
  const noShows = useMemo(() => noShowsByTime(requests, observedPeriod(range, now)), [requests, range, now]);
  const ready = !scheduleNotice;
  const hasOfferedSlots = days.some(({ vacancies }) => vacancies > 0);
  const nextOpen = fromInputDate(scheduleDate(summary.nextOpenDay?.dateText));
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Dias de agenda" value={ready ? formatNumber(summary.days) : "—"} icon={CalendarDays} trend="no período" />
        <Metric title="Vagas ofertadas" value={ready ? formatNumber(summary.vacancies) : "—"} icon={Layers3} trend="no período" />
        <Metric title="Ocupação até hoje" value={ready ? formatPercent(summary.occupancy) : "—"} icon={Gauge} trend={ready && pluralize(summary.used, "vaga ocupada", "vagas ocupadas")} />
        <Metric title="Faltas" value={formatNumber(noShows.total)} icon={UserX} trend="agendamentos sem comparecimento" />
        <Metric title="Vagas livres à frente" value={ready ? formatNumber(summary.freeAhead) : "—"} icon={Ticket} trend="de hoje em diante, no período" />
        <Metric
          title="Próximo dia com vaga"
          value={ready ? (nextOpen ? formatDate(nextOpen) : "Nenhum") : "—"}
          icon={CalendarCheck}
          trend={ready && (summary.nextOpenDay ? pluralize(summary.nextOpenDay.remaining, "vaga livre", "vagas livres") : "sem vagas à frente no período")}
        />
      </div>
      <div className="dash-grid dash-grid-calendar">
        <ChartPanel title="Agenda por dia" subtitle="Ocupação dos dias anteriores e vagas para os próximos atendimentos.">
          {scheduleNotice ? <DashboardDataNotice {...scheduleNotice} /> : <CalendarHeat days={calendar} initialDay={today} />}
        </ChartPanel>
        <ChartPanel title="Vagas à frente por tipo" subtitle="De hoje em diante, dentro do período selecionado.">
          {scheduleNotice ? <DashboardDataNotice {...scheduleNotice} /> :
            AGENDA_TYPES.some(({ kind }) => capacity[kind].vacancies > 0) ? (
              <div className="dash-capacity">
                {AGENDA_TYPES.map(({ kind, label, color }) => {
                  const { vacancies, used } = capacity[kind];
                  return (
                    <div className="dash-capacity-kind" key={kind} style={{ borderInlineStartColor: color }}>
                      <h3>{label}</h3>
                      <dl>
                        <div><dt>Ofertadas</dt><dd>{formatNumber(vacancies)}</dd></div>
                        <div><dt>Reservadas</dt><dd>{formatNumber(used)}</dd></div>
                        <div><dt>Livres</dt><dd>{formatNumber(vacancies - used)}</dd></div>
                      </dl>
                    </div>
                  );
                })}
              </div>
            ) : <ChartEmpty text="Nenhuma vaga ofertada à frente no período." />}
        </ChartPanel>
      </div>
      <div className="dash-grid dash-grid-hours">
        {ready && (
          <ChartPanel title="Ocupação por horário" subtitle="Percentual de vagas ocupadas por hora, até hoje.">
            <CategoryBarChart hourly showZeroValues={hasOfferedSlots} data={byTime}
              series={SHARE_SERIES} format={formatPercent} maxValue={100} missingValueLabel="Sem agenda"
              emptyText="Nenhuma vaga ofertada no período até hoje." caption="Ocupação das vagas por horário" />
          </ChartPanel>
        )}
        <ChartPanel wide={!ready} title="Faltas por horário" subtitle="Quantidade de faltas pela hora agendada.">
          <CategoryBarChart hourly data={noShows.hours} series={NO_SHOW_SERIES} caption="Quantidade de faltas por horário"
            emptyText={noShows.total ? "As faltas registradas estão sem horário." : "Nenhuma falta registrada no período."} />
          {!!noShows.withoutTime?.value && (
            <p className="tw:m-0 tw:border-t tw:border-card-border tw:pt-3 tw:text-sm tw:text-ui-muted">
              <strong>{noShows.withoutTime.label}</strong> · {pluralize(noShows.withoutTime.value, "falta", "faltas")} · {noShows.withoutTime.detail}
            </p>
          )}
        </ChartPanel>
      </div>
      {ready && <div className="dash-grid">
        <ChartPanel wide={!byLocation.length} title="Ocupação por dia da semana" subtitle="Vagas ocupadas por dia da semana, até hoje.">
          <CategoryBarChart data={byWeekday} showZeroValues series={SHARE_SERIES} format={formatPercent} maxValue={100}
            emptyText="Nenhuma vaga ofertada no período até hoje." caption="Ocupação das vagas por dia da semana" />
        </ChartPanel>
        {byLocation.length > 0 && (
          <ChartPanel title="Ocupação por unidade de atendimento" subtitle="Percentual e total de vagas ocupadas em cada unidade, até hoje.">
            <CategoryBarChart data={byLocation} series={SHARE_SERIES} layout={BarLayout.BARS} format={formatPercent} maxValue={100} barLabelKey="barLabel" caption="Ocupação das vagas por unidade de atendimento" />
          </ChartPanel>
        )}
      </div>}
    </>
  );
}
