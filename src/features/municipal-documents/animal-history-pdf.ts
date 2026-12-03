import { uint8ArrayToDataUrl } from "../../utils";
import { statusLabels } from "../../domain";
import type { AnyRecord } from "../../types";
import { animalHistoryTitle, animalScheduleLabel, clinicalVisitLines } from "../animal-services/animal-history";
import type { AnimalHistory } from "../animal-services/animal-service-types";
import { completeAnimalHistory } from "../animal-services/use-animal-history";
import { maskFollowUpEmail, maskFollowUpPhone } from "../request-follow-up/follow-up";
import { createMunicipalPdfContext, documentFileName, importPdfLib, municipalDocumentDate } from "./municipal-pdf";
import { drawDocumentTitle, drawFieldSections, drawParagraph, drawSectionHeading, startMunicipalPdfFlow } from "./municipal-pdf-blocks";

export async function createAnimalHistoryPdf({ record, municipality = null, clinical = false }: {
  record: AnimalHistory;
  municipality?: AnyRecord | null;
  clinical?: boolean;
}) {
  const { animal, tutor, history } = record;
  const { PDFDocument } = await importPdfLib();
  const pdf = await PDFDocument.create();
  const flow = startMunicipalPdfFlow(await createMunicipalPdfContext(pdf, municipality), [
    { label: "ANIMAL", value: animal.name || "Sem nome" },
    { label: "MICROCHIP", value: animal.microchip || "Não informado" },
    { label: "DATA DE EMISSÃO", value: municipalDocumentDate(new Date().toISOString()) },
  ]);
  drawDocumentTitle(flow, clinical ? "PRONTUÁRIO DO ANIMAL" : "HISTÓRICO DO ANIMAL");
  drawFieldSections(flow, [
    { title: "ANIMAL", rows: [[
      { label: "NOME", value: animal.name }, { label: "ESPÉCIE / SEXO / PORTE", value: [animal.species, animal.sex, animal.size].filter(Boolean).join(" · ") },
      { label: "MICROCHIP", value: animal.microchip }, { label: "SITUAÇÃO", value: animal.status },
    ]] },
    { title: "TUTOR ATUAL", rows: [[
      { label: "NOME", value: tutor?.name }, { label: "CPF", value: tutor?.cpfEnding ? "***.***.***-" + tutor.cpfEnding : "" },
      { label: "CONTATO", value: (clinical ? [tutor?.phone, tutor?.email]
        : [maskFollowUpPhone(tutor?.phone || ""), maskFollowUpEmail(tutor?.email || "")]).filter(Boolean).join(" · ") },
    ]] },
    { title: "RESUMO", rows: [[
      { label: "PRÓXIMA AGENDA", value: animalScheduleLabel(record.nextSchedule) || "Sem agenda" },
      { label: "ÚLTIMO PROCEDIMENTO", value: record.latestProcedure?.name || "Não informado" },
    ]] },
  ]);
  drawSectionHeading(flow, "04", "HISTÓRICO DO ANIMAL");
  if (!history.length) drawParagraph(flow, "Nenhum evento registrado.");
  for (const event of [...history].reverse()) {
    drawParagraph(flow, [municipalDocumentDate(event.occurred_at), animalHistoryTitle(event)].filter(Boolean).join(" · "), { font: flow.ctx.bold });
    const details = [event.protocol && "Protocolo: " + event.protocol, event.status && "Situação: " + (statusLabels[event.status] || event.status), event.author, event.notes];
    if (clinical && event.clinical) details.push(...clinicalVisitLines(event.clinical));
    for (const item of details.filter(Boolean)) drawParagraph(flow, item, { indent: 10 });
  }
  if (clinical && record.formerTutors.length) {
    drawSectionHeading(flow, "05", "TUTORES ANTERIORES");
    for (const past of record.formerTutors) drawParagraph(flow, past.name || "Tutor sem identificação");
  }
  if (clinical && record.receipts.length) {
    drawSectionHeading(flow, "06", "RECEITAS");
    for (const receipt of record.receipts) {
      drawParagraph(flow, [receipt.number, municipalDocumentDate(receipt.issuedAt), receipt.professionalName, receipt.professionalRegistry].filter(Boolean).join(" · "), { font: flow.ctx.bold });
      drawParagraph(flow, receipt.text || "", { indent: 10 });
    }
  }
  return {
    fileName: documentFileName([clinical ? "Prontuário" : "Histórico", animal.name].filter(Boolean).join(" "), animal.microchip || ""),
    dataUrl: uint8ArrayToDataUrl(await pdf.save(), "application/pdf"),
  };
}

export async function downloadAnimalHistoryPdf(record: AnimalHistory, municipality: AnyRecord | null, municipalityId = "", clinical = false) {
  const complete = await completeAnimalHistory(record, municipalityId);
  const { dataUrl, fileName } = await createAnimalHistoryPdf({ record: complete, municipality, clinical });
  const anchor = window.document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = fileName;
  anchor.click();
}
