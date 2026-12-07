import { CalendarCheck, Clock, Heart, HeartHandshake, PawPrint, UserCheck } from "lucide-react";
import { Metric } from "../../../components/ui";
import { adoptionTimeline, adoptionTotal, adoptionVisitResults, adoptionWait } from "../adoption-metrics";
import type { DashboardData } from "../dashboard-data";
import { DashboardDataNotice } from "../dashboard-data-notice";
import { formatDays, formatNumber } from "../dashboard-format";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { ChartPanel } from "../charts/chart-panel";
import { TimeLineChart } from "../charts/time-line-chart";

export function AdoptionTab({ data: { adoption, range, grouping, now } }: { data: DashboardData }) {
  if (!("data" in adoption)) return (
    <ChartPanel title="Indicadores de adoção">
      <DashboardDataNotice {...adoption} />
    </ChartPanel>
  );

  const { available, inProgress, upcomingVisits, interests, adoptions, visits } = adoption.data;
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Disponíveis" value={formatNumber(available)} icon={PawPrint} trend="hoje" />
        <Metric title="Em adoção" value={formatNumber(inProgress)} icon={HeartHandshake} trend="hoje" />
        <Metric title="Visitas marcadas" value={formatNumber(upcomingVisits)} icon={CalendarCheck} trend="próximas visitas" />
        <Metric title="Adoções concluídas" value={formatNumber(adoptionTotal(adoptions))} icon={UserCheck} trend="no período" />
        <Metric title="Interesses" value={formatNumber(interests)} icon={Heart} trend="nos animais que aguardam adoção" />
        <Metric title="Tempo até a adoção" value={formatDays(adoptionWait(adoptions))} icon={Clock} trend="média no período" />
      </div>
      <div className="dash-grid">
        <ChartPanel wide title="Adoções ao longo do tempo" subtitle="Pela data de conclusão da adoção.">
          <TimeLineChart data={adoptionTimeline(adoptions, range, grouping, now)}
            series={[{ key: "adoptions", label: "Adoções" }]} caption="Adoções concluídas ao longo do tempo"
            emptyText="Nenhuma adoção concluída com data no período." />
        </ChartPanel>
        <ChartPanel wide title="Situação das visitas" subtitle="Pela data marcada para a visita.">
          <CategoryBarChart data={adoptionVisitResults(visits)} layout={BarLayout.BARS}
            series={[{ key: "value", label: "Visitas" }]} caption="Visitas de adoção por situação"
            emptyText="Nenhuma visita de adoção marcada para o período." />
        </ChartPanel>
      </div>
    </>
  );
}
