import { isOpenProcedure, ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { filterItems } from "./report-filters";
import { dates, displayDate, free, money, outcomeLabels, ReportMode, type ReportItem, type ReportQuery, type ReportRow,
  type Column, type ReportValue } from "./report-model";

function parseCents(input: string) {
  const amount = input.replace(/^.*:\s*/, "").replace(/^R\$\s*/i, "").trim();
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(amount) && !/^\d+\.\d{1,2}$/.test(amount)) return null;
  const decimal = /^\d+\.\d{1,2}$/.test(amount) ? amount : amount.replace(/\./g, "").replace(",", ".");
  const [whole, fraction = ""] = decimal.split(".");
  const cents = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

// An indivisible charge only belongs to a group if the entire billed unit was selected.
export function feesFor(items: ReportItem[]) {
  const billed = new Map<string, { item: ReportItem; count: number }>();
  for (const item of items) {
    const entry = billed.get(item.chargeKey);
    if (entry) entry.count++;
    else billed.set(item.chargeKey, { item, count: 1 });
  }
  let cents = 0, known = 0, unknown = 0;
  for (const { item, count } of billed.values()) {
    if (item.values.fee === free) { known++; continue; }
    if (count !== item.itemCount) { unknown++; continue; }
    for (const part of item.feeText.split(";")) {
      const value = parseCents(part.trim());
      if (value === null) unknown++;
      else { known++; cents += value; }
    }
  }
  const value = cents / 100;
  const amount = !known ? "Indisponível" : unknown ? `Parcial · ${money.format(value)}` : value;
  return { amount, unknown };
}

export function groupItems(items: ReportItem[], mode: ReportMode) {
  const groups = new Map<string, ReportItem[]>();
  for (const item of items) {
    const key = item[mode];
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function uniqueCount(items: ReportItem[], mode: ReportMode) {
  return new Set(items.map((item) => item[mode]).filter(Boolean)).size;
}
export function reportRow(key: string, items: ReportItem[], visible: Column[]): ReportRow {
  const cells: ReportRow["cells"] = {};
  for (const field of visible) {
    if (field === "requestCount") cells[field] = uniqueCount(items, ReportMode.Request);
    else if (field === "animalCount") cells[field] = uniqueCount(items, ReportMode.Animal);
    else if (field === "procedureCount") cells[field] = uniqueCount(items, ReportMode.Procedure);
    else if (field === "amount") cells[field] = feesFor(items).amount;
    else {
      const values = [...new Set(items.map((item) => item.values[field]).filter(Boolean))];
      cells[field] = values.length > 1 && field in dates ? values.sort().map(displayDate).join(", ") : values.join(", ");
    }
  }
  return { key, items, cells };
}

export function summarize(items: ReportItem[]) {
  const procedures = groupItems(items, ReportMode.Procedure);
  const outcomes = new Map<string, number>();
  let done = 0, pending = 0;
  for (const [item] of procedures.values()) {
    if (item.status === ProcedureStatus.DONE) done++;
    if (isOpenProcedure(item)) pending++;
    outcomes.set(item.status, (outcomes.get(item.status) || 0) + 1);
  }
  const fees = feesFor(items);
  const metrics: [string, ReportValue][] = [
    ["Solicitações", uniqueCount(items, ReportMode.Request)], ["Animais distintos", uniqueCount(items, ReportMode.Animal)],
    ["Procedimentos", procedures.size], ["Realizados", done], ["Pendentes", pending], ["Taxas previstas", fees.amount],
  ];
  const detail = [...outcomes].map(([key, value]) => `${outcomeLabels[key]} · ${value}`).join(" / ");
  return { metrics, detail, unknown: fees.unknown };
}

export interface ReportSort { field: Column; descending: boolean }
const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });
export function buildOperationalReport(source: ReportItem[], q: ReportQuery, mode: ReportMode, visible: Column[], sort?: ReportSort) {
  const { matches, missing } = filterItems(source, q);
  const items = matches.filter((item) => item[mode]);
  const rows = Array.from(groupItems(items, mode), ([key, entries]) => reportRow(key, entries, visible));
  if (sort && visible.includes(sort.field)) {
    rows.sort((a, b) => {
      const x = a.cells[sort.field], y = b.cells[sort.field];
      const difference = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
      return sort.descending ? -difference : difference;
    });
  }
  const { metrics, detail, unknown } = summarize(items);
  if (mode === ReportMode.Animal) [metrics[0], metrics[1]] = [metrics[1], metrics[0]];
  const notes: string[] = [];
  if (unknown) notes.push(`Taxas sem valor atribuível: ${unknown}.${metrics[5][1] === "Indisponível" ? "" : " Total parcial."}`);
  if (missing) notes.push(`Protocolos sem a data de referência: ${missing}.`);
  if (items.some((item) => item.estimated.some((field) => field === q.reference || visible.includes(field)))) {
    notes.push("Há datas estimadas pela agenda ou pelo histórico de encerramento.");
  }
  if (items.some((item) => item.unidentifiedAnimal)) notes.push("Animais sem identificador foram contados por protocolo.");
  return { mode, visible, rows, metrics, detail, notes };
}
export type OperationalReport = ReturnType<typeof buildOperationalReport>;
