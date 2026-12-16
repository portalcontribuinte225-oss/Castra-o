import type { ExportFormat, ReportExport } from "./report-export";
import { reportPdf } from "./report-print";
import { reportSpreadsheet } from "./report-xlsx";

self.onmessage = async ({ data }: MessageEvent<{ format: ExportFormat; data: ReportExport }>) => {
  try {
    const pdf = data.format === "pdf";
    const bytes = pdf ? await reportPdf(data.data) : reportSpreadsheet(data.data);
    const type = pdf ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    self.postMessage(new Blob([new Uint8Array(bytes)], { type }));
  } catch {
    self.postMessage(null);
  }
};
