import { AccessRequestStatus, AccessRequesterDetails } from "../../../shared/access-request-contract.js";
import type { AnyRecord } from "../../types";
import { normalizeText } from "../../utils";

export type AccessFilters = { status: string[]; type: string[]; sector: string[] };

export function matchesAccessRequestSearch(item: AnyRecord, search: string) {
  const term = normalizeText(search.trim().replace(/^#/, ""));
  if (!term) return true;
  const cpf = /^[\d.\s-]+$/.test(term) ? term.replace(/\D/g, "") : "";
  return [item.protocol, item.responsibleName, item.organizationName, item.email].some((value) => normalizeText(value || "").includes(term))
    || Boolean(cpf && String(item.responsibleCpf || "").replace(/\D/g, "").includes(cpf));
}

export type AccessFilterCount = { dimension: keyof AccessFilters; value: string; count: number };

export function accessFilterGroups(counts: AccessFilterCount[], filters: AccessFilters) {
  const groups = [
    { id: "status", title: "Status", options: [
      { value: AccessRequestStatus.PENDING, label: "Pendente" }, { value: AccessRequestStatus.APPROVED, label: "Aprovado" },
      { value: AccessRequestStatus.REJECTED, label: "Indeferido" },
    ] },
    { id: "type", title: "Tipo", options: Object.entries(AccessRequesterDetails).map(([value, { label }]) => ({ value, label })) },
    { id: "sector", title: "Setor", options: [...new Set([...counts.filter((row) => row.dimension === "sector").map((row) => row.value), ...filters.sector])]
      .sort((a, b) => a.localeCompare(b, "pt-BR")).map((value) => ({ value, label: value })) },
  ] as const;
  return groups.map((group) => ({ ...group, options: [...group.options],
    counts: Object.fromEntries(counts.filter((item) => item.dimension === group.id).map(({ value, count }) => [value, count])) }));
}
