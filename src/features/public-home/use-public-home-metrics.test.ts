import { useEffect, useState } from "react";
import { expect, it, vi } from "vitest";
import { api } from "../../api";
import type { PublicHomeMetrics } from "../../api";
import { usePublicHomeMetrics } from "./use-public-home-metrics";

vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { getPublicHomeMetrics: vi.fn() } }));

it("discards an old municipality's response and only returns counts for the current municipality", async () => {
  const setResult = vi.fn();
  vi.mocked(useState).mockReturnValue([null, setResult]);
  let respondFirst!: (metrics: PublicHomeMetrics) => void;
  const firstResponse = new Promise<PublicHomeMetrics>((resolve) => { respondFirst = resolve; });
  const secondMetrics = { adoptedCount: 2, completedProcedureCount: 0 };
  const getMetrics = vi.mocked(api.getPublicHomeMetrics);
  getMetrics.mockReturnValueOnce(firstResponse).mockResolvedValueOnce(secondMetrics);

  expect(usePublicHomeMetrics("first")).toBeNull();
  const dismissFirst = vi.mocked(useEffect).mock.calls[0][0]();
  if (dismissFirst) dismissFirst();
  expect(getMetrics.mock.calls[0][1].aborted).toBe(true);

  expect(usePublicHomeMetrics("second")).toBeNull();
  const dismissSecond = vi.mocked(useEffect).mock.calls[1][0]();
  respondFirst({ adoptedCount: 99, completedProcedureCount: 98 });
  await firstResponse;

  expect(setResult.mock.calls.filter(([result]) => result)).toEqual([
    [{ municipalityId: "second", metrics: secondMetrics }],
  ]);
  vi.mocked(useState).mockReturnValue([{ municipalityId: "second", metrics: secondMetrics }, setResult]);
  expect(usePublicHomeMetrics("second")).toEqual(secondMetrics);
  expect(usePublicHomeMetrics("third")).toBeNull();
  if (dismissSecond) dismissSecond();
});
