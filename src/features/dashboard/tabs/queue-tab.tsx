import { useMemo } from "react";
import { CalendarClock, CircleX, History, Hourglass, Inbox, Repeat2 } from "lucide-react";
import { Metric } from "../../../components/ui";
import type { DashboardData } from "../dashboard-data";
import { formatDays, formatNumber, formatPercent, pluralize } from "../dashboard-format";
import { completionTimeSeries, conversionFunnel, queueAges, queueSnapshot, unsuccessfulOutcomes } from "../queue-metrics";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { ChartPanel } from "../charts/chart-panel";
import { SharePie } from "../charts/pie-chart";
import { observedPeriod } from "../dashboard-period";
import { entryMatrix, hourBandLabel } from "../schedule-metrics";
import { HeatMatrix } from "../charts/heat-matrix";
import { TimeLineChart } from "../charts/time-line-chart";

export function QueueTab({ data }: { data: DashboardData }) {
  const { requests, range: selectedRange, now } = data;
  const range = useMemo(() => observedPeriod(selectedRange, now), [selectedRange, now]);
  const snapshot = useMemo(() => queueSnapshot(requests, range, now), [requests, range, now]);
  const ages = useMemo(() => queueAges(requests, now), [requests, now]);
  const funnel = useMemo(() => conversionFunnel(requests, range), [requests, range]);
  const outcomes = useMemo(() => unsuccessfulOutcomes(requests, range), [requests, range]);
  const times = useMemo(() => completionTimeSeries(requests, range, now), [requests, range, now]);
  const entries = useMemo(() => entryMatrix(requests, range), [requests, range]);
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Em análise" value={formatNumber(snapshot.inAnalysis)} icon={Inbox} trend="aguardam triagem hoje" />
        <Metric title="Na agenda" value={formatNumber(snapshot.waitingProcedure)} icon={CalendarClock} trend="aguardam procedimento hoje" />
        <Metric title="Espera média" value={formatDays(snapshot.averageWait)} icon={Hourglass} trend="da fila em aberto" />
        <Metric title="Mais antiga na fila" value={formatDays(snapshot.oldestWait)} icon={History} trend="a que espera há mais tempo" />
        <Metric title="Canceladas" value={formatNumber(snapshot.cancelled)} icon={CircleX} trend="saíram no período" />
        <Metric title="Reagendadas" value={formatNumber(snapshot.rescheduled)} icon={Repeat2} trend="entre as do período" />
      </div>
      <div className="dash-grid">
        <ChartPanel title="Idade da fila" subtitle="Há quanto tempo as solicitações em aberto hoje esperam.">
          <CategoryBarChart data={ages} series={[{ key: "value", label: "Solicitações" }]} caption="Solicitações em aberto por tempo de espera"
            emptyText="Nenhuma solicitação em aberto com data de entrada." />
        </ChartPanel>
        <ChartPanel title="Até onde as solicitações chegam" subtitle="Dos pedidos de procedimento do período, quantos foram agendados e quantos realizados.">
          <CategoryBarChart
            data={funnel}
            series={[{ key: "value", label: "Das recebidas" }]}
            layout={BarLayout.BARS}
            format={formatPercent}
            maxValue={100}
            emptyText="Nenhuma solicitação de procedimento recebida no período."
            caption="Parte das solicitações do período que chegou a cada etapa"
          />
        </ChartPanel>
      </div>
      <div className="dash-grid dash-grid-lead">
        <ChartPanel title="Tempo até concluir" subtitle="Média de dias entre a entrada e a conclusão da solicitação de procedimento.">
          <TimeLineChart data={times} series={[{ key: "days", label: "Dias até concluir" }]} format={formatDays}
            caption="Média de dias até concluir, por período" emptyText="Nenhuma solicitação de procedimento concluída com datas no período." />
        </ChartPanel>
        <ChartPanel title="Encerradas sem atendimento" subtitle="Por que as solicitações saíram da fila no período.">
          <SharePie items={outcomes} caption="Solicitações encerradas sem atendimento por motivo"
            emptyText="Nenhum cancelamento ou indeferimento no período." />
        </ChartPanel>
        <ChartPanel wide title="Quando as solicitações chegam" subtitle="Dia da semana e horário de registro das solicitações do período.">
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
