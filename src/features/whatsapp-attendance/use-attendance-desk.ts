import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { AttendanceCard, DeskFilters, DeskPage, HiddenAttendance } from "./attendance-types";

const LIST_REFRESH_MS = 10_000;
const SEARCH_DELAY_MS = 300;

export const EMPTY_DESK_FILTERS: DeskFilters = { statuses: [], unread: false, assignees: [], tags: [], search: "" };

export function deskQuery(filters: DeskFilters, cursor = ""): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.statuses.length) query.status = filters.statuses.join(",");
  if (filters.assignees.length) query.assignee = filters.assignees.join(",");
  // A tag is a free name and may hold a comma, so the list goes as JSON.
  if (filters.tags.length) query.tags = JSON.stringify(filters.tags);
  if (filters.unread) query.unread = "1";
  if (filters.search.trim()) query.q = filters.search.trim();
  if (cursor) query.cursor = cursor;
  return query;
}

const newerFirst = (first: AttendanceCard, second: AttendanceCard) =>
  (second.lastMessageAt || "").localeCompare(first.lastMessageAt || "") || second.id.localeCompare(first.id);

// The queue after a refresh of its first page. When the first page is the whole queue it replaces everything; otherwise the cards
// already loaded beyond it stay, and a card that should be on the first page but is not any more (it no longer matches) leaves.
export function mergeCards(fresh: AttendanceCard[], freshComplete: boolean, loaded: AttendanceCard[]) {
  if (freshComplete || !fresh.length) return fresh;
  const boundary = fresh[fresh.length - 1];
  const known = new Set(fresh.map(({ id }) => id));
  return [...fresh, ...loaded.filter((card) => !known.has(card.id) && newerFirst(boundary, card) < 0)];
}

type DeskMeta = Omit<DeskPage, "items" | "nextCursor">;

// The queue of the desk: filters that stay while the person works, pages loaded as they scroll, and a quiet refresh while the
// screen is visible. Actions update a card in place, so the queue never jumps.
export function useAttendanceDesk(municipalityId: string) {
  const [filters, setFilters] = useState<DeskFilters>(EMPTY_DESK_FILTERS);
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<AttendanceCard[]>([]);
  const [meta, setMeta] = useState<DeskMeta | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const latest = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(filters.search), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  const activeFilters = useMemo(() => ({ ...filters, search }), [filters.statuses, filters.unread, filters.assignees, filters.tags, search]);

  const load = useCallback(async (replace: boolean) => {
    const requestId = ++latest.current;
    try {
      const page = await api.listWhatsappAttendances(municipalityId, deskQuery(activeFilters));
      if (requestId !== latest.current) return;
      const { items: fresh, nextCursor: cursor, ...rest } = page;
      setItems((current) => (replace ? fresh : mergeCards(fresh, !cursor, current)));
      setNextCursor((current) => (replace || !cursor ? cursor : current ?? cursor));
      setMeta(rest);
      setError("");
    } catch {
      if (requestId === latest.current) setError("Não foi possível carregar os atendimentos.");
    } finally {
      if (requestId === latest.current) setLoading(false);
    }
  }, [municipalityId, activeFilters]);

  useEffect(() => {
    setLoading(true);
    void load(true);
  }, [load]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void load(false); };
    const interval = window.setInterval(refresh, LIST_REFRESH_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    const requestId = latest.current;
    try {
      const page = await api.listWhatsappAttendances(municipalityId, deskQuery(activeFilters, nextCursor));
      if (requestId !== latest.current) return;
      setItems((current) => {
        const known = new Set(current.map(({ id }) => id));
        return [...current, ...page.items.filter(({ id }) => !known.has(id))];
      });
      setNextCursor(page.nextCursor);
    } catch {
      setError("Não foi possível carregar mais atendimentos.");
    } finally {
      setLoadingMore(false);
    }
  }

  // The answer of an action: the card changes where it is; one the person no longer sees leaves the queue.
  const applyCard = useCallback((card: AttendanceCard | HiddenAttendance) => {
    setItems((current) => ("visible" in card
      ? current.filter(({ id }) => id !== card.id)
      : current.map((item) => (item.id === card.id ? card : item))));
  }, []);

  return {
    filters, setFilters, items, meta, loading, loadingMore, error, hasMore: Boolean(nextCursor),
    loadMore, applyCard, refresh: () => load(false),
  };
}
