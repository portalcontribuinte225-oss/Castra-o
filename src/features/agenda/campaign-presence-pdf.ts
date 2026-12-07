import { uint8ArrayToDataUrl } from "../../utils";
import type { AnyRecord } from "../../types";
import { createMunicipalPdfContext, importPdfLib } from "../municipal-documents/municipal-pdf";
import { drawDocumentTitle, drawParagraph, drawSectionHeading, startMunicipalPdfFlow } from "../municipal-documents/municipal-pdf-blocks";
import { downloadProcessFile } from "../process-modal/process-document-preview";
import type { CampaignDayRow } from "./campaign-day-data";

export async function downloadCampaignPresence(rows: CampaignDayRow[], stop: { date: string; locationName?: string; locationAddress?: string }, municipality?: AnyRecord) {
  const pdf = await (await importPdfLib()).PDFDocument.create();
  const ctx = await createMunicipalPdfContext(pdf, municipality || null);
  const flow = startMunicipalPdfFlow(ctx, [{ label: "DATA", value: stop.date }, { label: "BAIRRO", value: stop.locationName || "" }]);
  drawDocumentTitle(flow, "LISTA DE PRESENÇA DO BUSCÃO");
  if (stop.locationAddress) drawParagraph(flow, stop.locationAddress);
  let currentSlot = "";
  for (const row of rows) {
    if (currentSlot !== row.label) {
      currentSlot = row.label;
      drawSectionHeading(flow, "", row.label);
    }
    const { protocol, tutor, phone, tutor_phone: phoneColumn } = row.request;
    drawParagraph(flow, [protocol && `#${protocol}`, tutor, phone || phoneColumn, row.animal, row.procedures].filter(Boolean).join(" · "), { font: ctx.bold, size: 9 });
    drawParagraph(flow, `Documentos ${row.documentStatus} · ${row.status} · Peso ${row.weight || "_____"} kg · Presença ${row.arrived ? "registrada" : "______________"}`, { size: 9, after: 8 });
  }
  if (!rows.length) drawParagraph(flow, "Nenhum animal inscrito nesta parada.");
  downloadProcessFile(uint8ArrayToDataUrl(await pdf.save(), "application/pdf"), `Lista de presença - Buscão ${stop.date.replaceAll("/", "-")}.pdf`);
}
