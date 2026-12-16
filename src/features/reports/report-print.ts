import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { municipalPdfText } from "../municipal-documents/municipal-pdf";
import { columns, displayCell } from "./report-model";
import type { ReportExport } from "./report-export";

const ink = rgb(0.09, 0.19, 0.27), accent = rgb(0.03, 0.36, 0.36);
const tint = rgb(0.94, 0.97, 0.98), white = rgb(1, 1, 1);
const margin = 29, line = 11;
function wrap(value: string, space: number, font: PDFFont, size: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of municipalPdfText(value).split(/\s+/)) {
    const next = current ? current + " " + word : word;
    if (font.widthOfTextAtSize(next, size) <= space) { current = next; continue; }
    if (current) lines.push(current);
    current = "";
    for (const char of word) {
      if (font.widthOfTextAtSize(current + char, size) > space) { lines.push(current); current = ""; }
      current += char;
    }
  }
  return [...lines, current];
}

export async function reportPdf(data: ReportExport) {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [width, height] = data.fields.length > 5 ? [842, 595] : [595, 842];
  const inner = width - margin * 2;
  let page: PDFPage, y = 0;
  const sections = Math.ceil(data.fields.length / 9);
  let section = 0;
  function text(value: string, x: number, top: number, font = normal, size = 8, color = ink) {
    page.drawText(municipalPdfText(value), { x, y: height - top, font, size, color });
  }
  function newPage() {
    page = pdf.addPage([width, height]);
    text(data.title, margin, 35, bold, 15, accent);
    text(`${data.issued}   ·   Pág. ${pdf.getPageCount()}`, width - margin - 135, 34);
    y = 53;
    for (const name of wrap(data.municipality, inner, bold, 10)) { text(name, margin, y, bold, 10); y += 13; }
    if (sections > 1) { text(`Grupo de colunas ${section + 1} de ${sections} · Use o número da linha para cruzar os grupos.`, margin, y); y += 14; }
  }
  newPage();
  const totals = data.metrics.map(([title, value], i) => title + " " + displayCell(i === 5 ? "amount" : "procedureCount", value));
  for (const paragraph of [[`${data.rows.length} registros`, ...totals].join("    /    "), ...data.details]) {
    for (const part of wrap(paragraph, inner, normal, 9)) {
      if (y + line > height - margin) newPage();
      text(part, margin, y, normal, 9);
      y += line;
    }
    y += 3;
  }
  y += 5;
  for (; section < sections; section++) {
    if (section) newPage();
    const offset = section * 9;
    const fields = data.fields.slice(offset, offset + 9);
    const cellWidth = (inner - 34) / fields.length;
    const headers = fields.map((field) => wrap(columns[field], cellWidth - 9, bold, 8));
    const headHeight = 9 + line * Math.max(...headers.map((col) => col.length));
    function header() {
      page.drawRectangle({ x: margin, y: height - y - headHeight, width: inner, height: headHeight, color: accent });
      text("Nº", margin + 5, y + 12, bold, 8, white);
      headers.forEach((col, i) => col.forEach((part, j) => text(part, margin + 38 + i * cellWidth, y + 12 + line * j, bold, 8, white)));
      y += headHeight;
    }
    if (y + headHeight + 24 > height - margin) newPage();
    header();
    data.rows.forEach((row, rowIndex) => {
      const cells = fields.map((field, i) => wrap(displayCell(field, row[offset + i]), cellWidth - 9, normal, 8));
      const lines = Math.max(...cells.map((col) => col.length));
      let from = 0;
      while (from < lines) {
        let fit = Math.floor((height - margin - y - 8) / line);
        if (fit < 1 || (from === 0 && fit < lines && lines < 30)) {
          newPage();
          header();
          fit = Math.floor((height - margin - y - 8) / line);
        }
        const count = Math.min(lines - from, fit);
        const rowHeight = 8 + count * line;
        if (rowIndex % 2 === 0) page.drawRectangle({ x: margin, y: height - y - rowHeight, width: inner, height: rowHeight, color: tint });
        text(String(rowIndex + 1), margin + 5, y + 12);
        cells.forEach((col, i) => col.slice(from, from + count).forEach((part, j) => text(part, margin + 38 + i * cellWidth, y + 12 + line * j)));
        y += rowHeight;
        from += count;
      }
    });
  }
  return pdf.save();
}
