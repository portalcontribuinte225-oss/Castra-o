import { useMemo } from "react";
import { CircleCheck, ListTodo, MapPin, MapPinOff, Percent, Trophy } from "lucide-react";
import { Metric } from "../../../components/ui";
import { observedPeriod } from "../dashboard-period";
import type { DashboardData } from "../dashboard-data";
import { formatNumber, formatPercent, pluralize } from "../dashboard-format";
import { neighborhoodAttendanceRanking, neighborhoodReport } from "../neighborhood-metrics";
import { NeighborhoodTable } from "../neighborhood-table";
import { ChartEmpty, ChartPanel } from "../charts/chart-panel";
import { CategoryBarChart } from "../charts/category-bar-chart";

export function NeighborhoodsTab({ data }: { data: DashboardData }) {
  const { requests, neighborhoods, municipalities, requestTypes, range: selectedRange, now } = data;
  const range = useMemo(() => observedPeriod(selectedRange, now), [selectedRange, now]);
  const report = useMemo(() => neighborhoodReport(requests, neighborhoods, requestTypes, range, municipalities),
    [requests, neighborhoods, requestTypes, range, municipalities]);
  const ranking = useMemo(() => neighborhoodAttendanceRanking(report.rows), [report]);
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Bairros cadastrados" value={formatNumber(report.registeredCount)} icon={MapPin} trend="ativos no município" />
        <Metric title="Com atendimento" value={formatNumber(report.servedCount)} icon={CircleCheck} trend="em todo o histórico" />
        <Metric title="Nunca atendidos" value={formatNumber(report.neverServedCount)} icon={MapPinOff} trend="nenhuma realização" />
        <Metric title="Cobertura" value={formatPercent(report.coverage)} icon={Percent} trend="dos cadastrados, em todo o histórico" />
        <Metric
          title="Maior demanda"
          value={report.topDemand?.name || "Nenhum"}
          icon={Trophy}
          trend={report.topDemand ? `${pluralize(report.topDemand.requested, "solicitação", "solicitações")} no período` : "sem solicitações"}
        />
        <Metric
          title="Maior fila"
          value={report.topQueue?.name || "Nenhum"}
          icon={ListTodo}
          trend={report.topQueue ? `${formatNumber(report.topQueue.open)} em aberto` : "sem fila"}
        />
      </div>
      <div className="dash-grid">
        <ChartPanel wide title="Animais atendidos por bairro" subtitle="Pelo bairro do animal ou, quando indisponível, pelo bairro do tutor.">
          {ranking.length ? <CategoryBarChart data={ranking} series={[{ key: "value", label: "Animais" }]}
            caption="Animais atendidos no período por bairro" minColumnWidth={140} /> :
            <ChartEmpty text="Nenhum animal atendido no período." />}
        </ChartPanel>
        <ChartPanel
          wide
          title="Bairros"
          subtitle={report.registeredCount
            ? "Onde já houve trabalho e onde falta. Clique no título de uma coluna para ordenar."
            : "Nenhum bairro cadastrado: cadastre em Configurar Ambiente → Bairros para ver também os que nunca foram atendidos."}
        >
          <NeighborhoodTable rows={report.rows} />
        </ChartPanel>
      </div>
    </>
  );
}
