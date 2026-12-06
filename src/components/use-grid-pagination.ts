import { useState } from "react";
import { DEFAULT_LIST_PAGE_SIZE, LIST_PAGE_SIZES } from "../../shared/list-page-contract.js";

export function useGridPagination(view: string, resetKey: string) {
  const storageKey = `castragestao:grid-page-size:${view}`;
  const [pageSize, setSize] = useState(() => {
    try {
      const stored = Number(localStorage.getItem(storageKey));
      if (LIST_PAGE_SIZES.includes(stored)) return stored;
    } catch { /* Storage is optional. */ }
    return DEFAULT_LIST_PAGE_SIZE;
  });
  const [selection, setSelection] = useState({ key: resetKey, page: 1 });
  if (selection.key !== resetKey) setSelection({ key: resetKey, page: 1 });
  const page = selection.key === resetKey ? selection.page : 1;
  function setPage(next: number) {
    setSelection({ key: resetKey, page: next });
  }
  function setPageSize(next: number) {
    if (!LIST_PAGE_SIZES.includes(next)) return;
    setSize(next);
    setPage(1);
    try { localStorage.setItem(storageKey, String(next)); } catch { /* Storage is optional. */ }
  }
  return { page, pageSize, setPage, setPageSize };
}

export function lastGridPage(total: number, pageSize: number) {
  return Math.max(1, Math.ceil(total / pageSize));
}

export function localGridPage<T>(items: T[], page: number, pageSize: number) {
  return items.slice((page - 1) * pageSize, page * pageSize);
}
