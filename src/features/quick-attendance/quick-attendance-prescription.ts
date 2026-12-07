import { resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { displayText, normalizeRequest } from "../../domain";
import type { AnyRecord } from "../../types";
import { animalWeightLabel, requestTutorName } from "../municipal-documents/document-fields";
import { createMunicipalPdfContext, documentFileName, importPdfLib } from "../municipal-documents/municipal-pdf";
import { drawDocumentTitle, drawFieldRow, drawLabelHeading, drawParagraph, startMunicipalPdfFlow } from "../municipal-documents/municipal-pdf-blocks";
import type { QuickOptions, QuickRow, QuickVisit } from "./quick-attendance-model";

type PrintedMedication = { name: string; quantity: string; unit: string };

export type SavedAttendanceVisit = {
  animalId: string;
  requestId: string;
  requestTypeIds: string[];
  weight: string;
  medications: PrintedMedication[];
};

export type AttendancePrescription = {
  request: AnyRecord;
  animal: AnyRecord;
  weight: string;
  medications: PrintedMedication[];
};

export function draftAttendancePrescription(row: QuickRow, visit: QuickVisit, options: QuickOptions): AttendancePrescription {
  const medications = visit.medications.flatMap(({ medicationId, quantity, unit }) => {
    const medication = options.medications.find(({ id }) => id === medicationId);
    return medication ? [{ name: medication.name, quantity, unit }] : [];
  });
  return { request: row.request, animal: row.animal, weight: visit.weight, medications };
}

export function savedAttendancePrescriptions(requests: AnyRecord[], requestTypes: AnyRecord[], visits: SavedAttendanceVisit[]): AttendancePrescription[] {
  const byRequest = new Map(requests.map((request) => [request.id, request]));
  const byAnimal = new Map<string, AttendancePrescription>();
  for (const visit of visits) {
    const key = JSON.stringify([visit.requestId, visit.animalId]);
    const current = byAnimal.get(key);
    if (current) {
      current.weight = visit.weight;
      current.medications.push(...visit.medications);
      continue;
    }
    const request = byRequest.get(visit.requestId);
    if (!request) continue;
    const animal = resolveRequestProcedures(request, requestTypes).find((item, index) =>
      (item.id || (index === 0 ? request.animal_id : "")) === visit.animalId);
    if (animal) byAnimal.set(key, { request, animal, weight: visit.weight, medications: [...visit.medications] });
  }
  return [...byAnimal.values()];
}

export async function createAttendancePrescriptionPdf(prescriptions: AttendancePrescription[], municipality: AnyRecord | null, confirmed: boolean) {
  const { PDFDocument } = await importPdfLib();
  const pdf = await PDFDocument.create();
  const context = await createMunicipalPdfContext(pdf, municipality);
  for (const { request, animal, weight, medications } of prescriptions) {
    const normalized = normalizeRequest(request);
    const flow = startMunicipalPdfFlow(context, [{ label: "PROTOCOLO", value: normalized.protocol }]);
    drawDocumentTitle(flow, "RECEITA DE TESTE");
    drawFieldRow(flow, [
      { label: "TUTOR(A)", value: requestTutorName(normalized) },
      { label: "ANIMAL", value: displayText(animal.name) },
    ], { tinted: true });
    drawFieldRow(flow, [
      { label: "ESPÉCIE", value: displayText(animal.species) },
      { label: "SEXO", value: displayText(animal.sex) },
      { label: "PESO", value: animalWeightLabel(weight) },
    ], { tinted: true });
    flow.y -= 16;
    drawLabelHeading(flow, confirmed ? "MEDICAMENTOS REGISTRADOS" : "MEDICAMENTOS INFORMADOS");
    for (const { name, quantity, unit } of medications) {
      drawParagraph(flow, `${name} · ${String(quantity).replace(".", ",")} ${unit}`);
    }
    if (!medications.length) drawParagraph(flow, "Nenhum medicamento informado.");
  }
  return {
    dataUrl: await pdf.saveAsBase64({ dataUri: true }),
    fileName: documentFileName(prescriptions.length === 1 ? "Receita de teste" : "Receitas de teste",
      prescriptions.length === 1 ? normalizeRequest(prescriptions[0].request).protocol : ""),
  };
}
