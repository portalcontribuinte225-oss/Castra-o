import { isClosedRequest } from "../shared/request-procedure-contract.js";
import { requestStatusOf } from "../shared/request-contract.js";
import { findRequestClosure } from "../shared/request-history-contract.js";
import type { AnyRecord } from "./types";
import { requestTypeLabel, storedRequestTypeNames } from "./domain";

export function sumValues(items: AnyRecord[] = []) {
  return items.reduce((total, item) => total + Number(item.value || 0), 0);
}

export function countBy(items: AnyRecord[] = [], getKey: (item: AnyRecord) => string) {
  const totals = new Map<string, number>();
  items.forEach((item) => {
    const key = getKey(item) || "Não informado";
    totals.set(key, (totals.get(key) || 0) + 1);
  });
  return Array.from(totals, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

// Like countBy, for items that have several keys: each item counts once under every one of its keys.
export function countByMany(items: AnyRecord[] = [], getKeys: (item: AnyRecord) => string[]) {
  const totals = new Map<string, number>();
  items.forEach((item) => {
    const keys = getKeys(item);
    (keys.length ? keys : ["Não informado"]).forEach((key) => totals.set(key, (totals.get(key) || 0) + 1));
  });
  return Array.from(totals, ([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

export function getRequestTypeName(request: AnyRecord = {}, requestTypes: AnyRecord[] = []) {
  const byId = requestTypes.find((type) => type.id && type.id === request.requestTypeId);
  const rawType = request.type || request.request_type || byId?.name || request.requestTypeId || "";
  return rawType ? requestTypeLabel({ type: rawType }) : "Não informado";
}

// The procedures of a request, each by its own name, for the reports that count and filter by procedure.
export function getRequestTypeNames(request: AnyRecord = {}, requestTypes: AnyRecord[] = []) {
  const names = storedRequestTypeNames(request);
  return names.length ? names : [getRequestTypeName(request, requestTypes)];
}

export function getRequestClosingActor(request: AnyRecord): string {
  const rawHistory = Array.isArray(request.rawHistory) ? request.rawHistory : [];
  const closingEntry = findRequestClosure(rawHistory, requestStatusOf(request)) || [...rawHistory].reverse().find((item) => {
    if (!item || typeof item === "string" || item.notification) return false;
    const status = String(item.status || "");
    const notes = String(item.notes || "");
    return isClosedRequest({ status }) || /comparec|cancel|indefer/i.test(notes);
  });
  const byFromEntry = String(closingEntry?.by || "").trim();
  if (byFromEntry) return byFromEntry;

  const legacy = rawHistory.length ? rawHistory.filter((item) => typeof item === "string") : request.history;
  const historyText = Array.isArray(legacy) ? [...legacy].reverse().join(" | ") : "";
  const byMatch = historyText.match(/\bpor\s+([^-|]+)/i);
  return byMatch?.[1].trim() || "";
}

export function parseAnyDate(value: any) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value);
  const br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]));
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function getRequestDate(request: AnyRecord = {}) {
  return parseAnyDate(request.createdAt || request.created_at || request.preferredSchedule || request.appointment);
}

export function isInPeriod(date: Date | null, start: string, end: string) {
  if (!date) return true;
  if (start && date < new Date(`${start}T00:00:00`)) return false;
  if (end && date > new Date(`${end}T23:59:59`)) return false;
  return true;
}

export function topItems<T>(items: T[] = [], limit = 6) {
  return items.slice(0, limit);
}
