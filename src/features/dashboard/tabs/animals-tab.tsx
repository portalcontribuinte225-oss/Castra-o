import { useMemo } from "react";
import { Cpu, PawPrint, Stethoscope } from "lucide-react";
import { Metric } from "../../../components/ui";
import { animalCounts, animalProfile, animalWeightBands, requestOrigins } from "../animal-metrics";
import { observedPeriod } from "../dashboard-period";
import type { DashboardData } from "../dashboard-data";
import { formatNumber, formatPercent } from "../dashboard-format";
import { ChartPanel } from "../charts/chart-panel";
import { BarLayout, CategoryBarChart } from "../charts/category-bar-chart";
import { SharePie } from "../charts/pie-chart";

export function AnimalsTab({ data }: { data: DashboardData }) {
  const { requests, range: selectedRange, now } = data;
  const range = useMemo(() => observedPeriod(selectedRange, now), [selectedRange, now]);
  const counts = useMemo(() => animalCounts(requests, range), [requests, range]);
  const profile = useMemo(() => animalProfile(requests, range), [requests, range]);
  const weights = useMemo(() => animalWeightBands(requests, range), [requests, range]);
  const origins = useMemo(() => requestOrigins(requests, range), [requests, range]);
  return (
    <>
      <div className="dash-kpis">
        <Metric title="Animais solicitados" value={formatNumber(counts.requested)} icon={PawPrint} trend="no período" />
        <Metric title="Animais atendidos" value={formatNumber(counts.served)} icon={Stethoscope} trend="procedimentos do período" />
        <Metric title="Com microchip" value={formatPercent(counts.microchipShare)} icon={Cpu} trend="dos animais solicitados" />
      </div>
      <div className="dash-grid">
        <ChartPanel title="Espécie" subtitle="Os animais das solicitações do período.">
          <SharePie items={profile.species} showCount caption="Animais das solicitações do período por espécie"
            emptyText="Nenhum animal nas solicitações do período." />
        </ChartPanel>
        <ChartPanel title="Sexo" subtitle="Machos e fêmeas entre os animais do período.">
          <SharePie items={profile.sex} showCount caption="Animais das solicitações do período por sexo"
            emptyText="Nenhum animal nas solicitações do período." />
        </ChartPanel>
        <ChartPanel title="Peso aferido" subtitle="Último peso de cada animal no período.">
          <CategoryBarChart data={weights} series={[{ key: "value", label: "Animais" }]} layout={BarLayout.BARS}
            caption="Animais pesados por faixa de peso" emptyText="Nenhuma pesagem clínica registrada no período." />
        </ChartPanel>
        <ChartPanel title="Origem das solicitações" subtitle="Por onde a demanda chega.">
          <SharePie items={origins} showCount caption="Solicitações do período por origem" emptyText="Nenhuma solicitação recebida no período." />
        </ChartPanel>
      </div>
    </>
  );
}
