import { reportPeriod, filterTags } from "./report-filters";
import { modeLabels, type ReportQuery, type Column, type ReportValue } from "./report-model";
import type { OperationalReport } from "./operational-report";

export type ExportFormat = "pdf" | "xlsx";
export interface ReportExport {
  title: string; municipality: string; issued: string; details: string[];
  metrics: [string, ReportValue][]; fields: Column[]; rows: ReportValue[][];
}

// Send just the chosen columns and protected labels to the worker. No request objects or raw filters.
export function exportData(report: OperationalReport, q: ReportQuery, municipality: string, now: Date): ReportExport {
  const tags = filterTags(q).filter((t) => t.dimension !== "period");
  return {
    title: `Relatório · ${modeLabels[report.mode]}`, municipality,
    issued: now.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    details: [reportPeriod(q), ...tags.map((tag) => tag.label), report.detail, ...report.notes].filter(Boolean),
    metrics: report.metrics, fields: report.visible,
    rows: report.rows.map(({ cells }) => report.visible.map((key) => cells[key] ?? "")),
  };
}

export function saveExport(blob: Blob, format: ExportFormat, mode: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `relatorio-${modeLabels[mode].toLowerCase().replace(" ", "-")}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
