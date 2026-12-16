import { escapeHtml } from "../../utils";
import { columns, dates, type ReportValue, type Column } from "./report-model";
import type { ReportExport } from "./report-export";
import { packWorkbook } from "./report-zip";

const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const office = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const styles = `<styleSheet xmlns="${ns}">
  <numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;R$&quot; #,##0.00"/></numFmts>
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF105D60"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
function address(index: number): string {
  return (index >= 26 ? address(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + index % 26);
}

function cell(ref: string, value: ReportValue, field?: Column, header = false) {
  if (typeof value === "number") return `<c r="${ref}" s="${field === "amount" ? 3 : 0}"><v>${value}</v></c>`;
  if (field && field in dates && /^\d{4}-\d\d-\d\d$/.test(value)) {
    return `<c r="${ref}" s="2"><v>${Date.parse(value) / 86400000 + 25569}</v></c>`;
  }
  // Explicit inline strings protect identifiers, leading zeros and values beginning with formula operators.
  const literal = value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, "").replace(/_x([\da-f]{4})_/gi, "_x005F_x$1_");
  if (literal.length > 32767) throw new Error("Excel cell limit exceeded");
  return `<c r="${ref}" s="${header ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${escapeHtml(literal)}</t></is></c>`;
}
function sheet(labels: string[], body: string, count: number, summary = false) {
  const widths = labels.map((label, index) => {
    const width = summary ? index ? 90 : 25 : Math.max(23, label.length + 5);
    return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
  }).join("");
  const heading = labels.map((title, i) => cell(address(i) + "1", title, undefined, true)).join("");
  return `<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols>${widths}</cols><sheetData><row r="1" ht="22" customHeight="1">${heading}</row>${body}</sheetData>
    ${summary ? "" : `<autoFilter ref="A1:${address(labels.length - 1)}${count + 1}"/>`}</worksheet>`;
}
function relationships(entries: [string, string][]) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries.map(([kind, path], i) =>
    `<Relationship Id="rId${i + 1}" Type="${rel}/${kind}" Target="${path}"/>`).join("")}</Relationships>`;
}
export function reportSpreadsheet(data: ReportExport) {
  if (data.rows.length >= 1048576) throw new Error("Excel row limit exceeded");
  const body = data.rows.map((row, i) =>
    `<row r="${i + 2}">${row.map((v, j) => cell(address(j) + (i + 2), v, data.fields[j])).join("")}</row>`).join("");
  const meta: [string, ReportValue][] = [["Município", data.municipality], ["Emitido em", data.issued], ["Registros", data.rows.length],
    ...data.metrics, ...data.details.map((v): [string, string] => ["Consulta", v])];
  const summary = meta.map(([key, value], i) =>
    `<row r="${i + 2}">${cell("A" + (i + 2), key)}${cell("B" + (i + 2), value, key === columns.amount ? "amount" : undefined)}</row>`).join("");
  return packWorkbook({
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${office}.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${office}.worksheet+xml"/>
      <Override PartName="/xl/worksheets/sheet2.xml" ContentType="${office}.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${office}.styles+xml"/></Types>`,
    "_rels/.rels": relationships([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>
      <sheet name="Dados" sheetId="1" r:id="rId1"/><sheet name="Resumo" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relationships([["worksheet", "worksheets/sheet1.xml"], ["worksheet", "worksheets/sheet2.xml"], ["styles", "styles.xml"]]),
    "xl/styles.xml": styles,
    "xl/worksheets/sheet1.xml": sheet(data.fields.map((key) => columns[key]), body, data.rows.length),
    "xl/worksheets/sheet2.xml": sheet(["Relatório", data.title], summary, meta.length, true),
  });
}
