import { importPdfLib, wrapMunicipalPdfText } from "../municipal-documents/municipal-pdf";
import { attendanceFlowRule, attendanceFlowStages, attendanceFlowTitle } from "./attendance-flow-content";

export async function createAttendanceFlowPdf() {
  const { PDFDocument, StandardFonts, rgb } = await importPdfLib();
  const pdf = await PDFDocument.create();
  pdf.setTitle(attendanceFlowTitle);
  pdf.setLanguage("pt-BR");
  const page = pdf.addPage([841.89, 595.28]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.18, 0.25);
  const green = rgb(0.02, 0.40, 0.29);
  const muted = rgb(0.29, 0.35, 0.43);
  const border = rgb(0.82, 0.88, 0.90);
  const pale = rgb(0.95, 0.98, 0.97);
  const margin = 34;
  const gap = 22;
  const width = (page.getWidth() - 2 * margin - 2 * gap) / attendanceFlowStages.length;
  let bottom = page.getHeight();

  page.drawText(attendanceFlowTitle, { x: margin, y: page.getHeight() - 56, font: bold, size: 23, color: ink });
  for (const [index, stage] of attendanceFlowStages.entries()) {
    const x = margin + index * (width + gap);
    let y = page.getHeight() - 101;
    page.drawText(stage.period, { x, y, font: normal, size: 10, color: muted });
    y -= 21;
    page.drawText(`${index + 1}. ${stage.title}`, { x, y, font: bold, size: 16, color: green });
    y -= 15;
    for (const [stepIndex, step] of stage.steps.entries()) {
      const label = wrapMunicipalPdfText(step.label, bold, 11, width - 24);
      const branch = step.branch ? wrapMunicipalPdfText(step.branch, normal, 10, width - 24) : [];
      const height = 24 + 15 * label.length + (branch.length ? 5 + 14 * branch.length : 0);
      page.drawRectangle({ x, y: y - height, width, height, color: pale, borderColor: border, borderWidth: 1 });
      label.forEach((line, j) => page.drawText(line, { x: x + 12, y: y - 17 - j * 15, font: bold, size: 11, color: ink }));
      branch.forEach((line, j) => page.drawText(line, { x: x + 12, y: y - 22 - label.length * 15 - j * 14, font: normal, size: 10, color: muted }));
      y -= height;
      if (stepIndex < stage.steps.length - 1) {
        const center = x + width / 2;
        page.drawLine({ start: { x: center, y }, end: { x: center, y: y - 13 }, color: green });
        page.drawLine({ start: { x: center - 4, y: y - 9 }, end: { x: center, y: y - 13 }, color: green });
        page.drawLine({ start: { x: center + 4, y: y - 9 }, end: { x: center, y: y - 13 }, color: green });
        y -= 18;
      }
    }
    bottom = Math.min(bottom, y);
  }
  const rule = wrapMunicipalPdfText(attendanceFlowRule, bold, 11, page.getWidth() - 2 * margin);
  rule.forEach((line, index) => page.drawText(line, { x: margin, y: bottom - 31 - index * 15, font: bold, size: 11, color: green }));
  return pdf.save();
}
