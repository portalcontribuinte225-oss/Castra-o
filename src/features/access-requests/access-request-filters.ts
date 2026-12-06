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

export function filterAccessRequests(rows: AnyRecord[], filters: AccessFilters) {
  const groups = [
    { id: "status", field: "status", title: "Status", options: [
      { value: AccessRequestStatus.PENDING, label: "Pendente" }, { value: AccessRequestStatus.APPROVED, label: "Aprovado" },
      { value: AccessRequestStatus.REJECTED, label: "Indeferido" },
    ] },
    { id: "type", field: "requesterType", title: "Tipo", options: Object.entries(AccessRequesterDetails).map(([value, { label }]) => ({ value, label })) },
    { id: "sector", field: "assignedSector", title: "Setor", options: [...new Set([...rows.map((row) => row.assignedSector).filter(Boolean), ...filters.sector])]
      .sort((a, b) => a.localeCompare(b, "pt-BR")).map((value) => ({ value, label: value })) },
  ] as const;
  const result = groups.map((group) => ({ ...group, options: [...group.options], counts: {} as Record<string, number> }));
  const items = rows.filter((row) => {
    const excluded = result.filter(({ id, field }) => filters[id].length && !filters[id].includes(row[field]));
    for (const { id, field, counts } of result) {
      if (excluded.length && (excluded.length > 1 || excluded[0].id !== id)) continue;
      const value = row[field];
      if (value) counts[value] = (counts[value] || 0) + 1;
    }
    return excluded.length === 0;
  });
  return { items, groups: result };
}
