import { useEffect, useState } from "react";
import { expect, it, vi } from "vitest";
import { api } from "../../api";
import type { DashboardAdoption } from "./dashboard-adoption-data";
import { useDashboardAdoption } from "./use-dashboard-adoption";

vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { getDashboardAdoption: vi.fn() } }));

it("waits for the selected municipality and period and discards a superseded response", async () => {
  const setState = vi.fn();
  vi.mocked(useState).mockReturnValue([undefined, setState]);
  let respondFirst!: (data: DashboardAdoption) => void;
  const first = new Promise<DashboardAdoption>((resolve) => { respondFirst = resolve; });
  const data = { available: 2, inProgress: 0, upcomingVisits: 0, interests: 0, adoptions: [], visits: [], reservations: [] };
  const load = vi.mocked(api.getDashboardAdoption).mockReturnValueOnce(first).mockResolvedValueOnce(data);
  const firstQuery = { municipalityId: "first", from: "2026-11-01", to: "2026-11-20", reservationsThrough: "2026-12-31" };
  const secondQuery = { municipalityId: "second", reservationsFrom: "2026-11-12", reservationsThrough: "2026-12-31" };

  expect(useDashboardAdoption(firstQuery)).toEqual({ loading: true });
  const stopFirst = vi.mocked(useEffect).mock.calls[0][0]();
  if (stopFirst) stopFirst();
  expect(load.mock.calls[0][1].aborted).toBe(true);

  expect(useDashboardAdoption(secondQuery)).toEqual({ loading: true });
  const stopSecond = vi.mocked(useEffect).mock.calls[1][0]();
  expect(load.mock.calls[1][0]).toEqual(secondQuery);
  respondFirst({ ...data, available: 99 });
  await first;

  const stored = setState.mock.calls.map(([value]) => value).filter(Boolean);
  expect(stored).toEqual([expect.objectContaining({ state: { loading: false, data } })]);
  vi.mocked(useState).mockReturnValue([stored[0], setState]);
  expect(useDashboardAdoption(secondQuery)).toEqual({ loading: false, data });
  expect(useDashboardAdoption(null)).toEqual({ loading: true });
  expect(useDashboardAdoption({ ...secondQuery, to: "2026-11-21" })).toEqual({ loading: true });
  if (stopSecond) stopSecond();
});
