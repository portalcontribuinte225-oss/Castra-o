import { useEffect, useState } from "react";
import type { SetStateAction } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { usePublicMunicipality } from "./use-public-municipality";

vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { getMunicipalities: vi.fn() } }));

const storageKey = "castragestao:municipalityId";
const municipalities = [
  { id: "nearby", name: "Içara", state: "SC", slug: "icara" },
  { id: "chosen", name: "Criciúma", state: "SC", slug: "criciuma" },
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getMunicipalities).mockResolvedValue(municipalities);
  vi.stubGlobal("navigator", {});
});

afterEach(() => vi.unstubAllGlobals());

function setup(savedId?: string) {
  const items = new Map<string, string>();
  if (savedId) items.set(storageKey, savedId);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });

  const states: unknown[] = [];
  let stateIndex = 0;
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (update: SetStateAction<unknown>) => void] => {
    const index = stateIndex++;
    if (index === states.length) states.push(initial);
    return [states[index], (update) => { states[index] = typeof update === "function" ? update(states[index]) : update; }];
  });
  return {
    items,
    render(accessSlug = "", hasSharedAdoption = false) {
      stateIndex = 0;
      vi.mocked(useEffect).mockClear();
      return usePublicMunicipality(true, accessSlug, hasSharedAdoption);
    },
  };
}

function runEffect(index: number) {
  return vi.mocked(useEffect).mock.calls[index][0]();
}

it("retains a saved municipality while the active list loads", async () => {
  const { render, items } = setup("chosen");
  const fetchLocation = vi.fn();
  vi.stubGlobal("fetch", fetchLocation);
  expect(render().selectedMunicipalityId).toBe("");
  runEffect(0);
  runEffect(1);
  runEffect(2);
  expect(items.get(storageKey)).toBe("chosen");

  await Promise.resolve();
  expect(render().selectedMunicipalityId).toBe("chosen");
  runEffect(1);
  runEffect(2);
  expect(fetchLocation).not.toHaveBeenCalled();
  expect(items.get(storageKey)).toBe("chosen");
});

it("uses the municipality in a tracking link ahead of a saved preference", async () => {
  const { render, items } = setup("chosen");
  render("icara");
  runEffect(0);
  await Promise.resolve();
  expect(render("icara").selectedMunicipalityId).toBe("nearby");
  runEffect(1);
  expect(items.get(storageKey)).toBe("nearby");
});

it("keeps the manual selection even when location finishes before effect cleanup", async () => {
  const { render, items } = setup();
  let resolveLocation!: (response: Response) => void;
  const location = new Promise<Response>((resolve) => { resolveLocation = resolve; });
  const fetchLocation = vi.fn(() => location);
  vi.stubGlobal("fetch", fetchLocation);
  render();
  runEffect(0);
  await Promise.resolve();

  render();
  const stopLookup = runEffect(2);
  await vi.waitFor(() => expect(fetchLocation).toHaveBeenCalledTimes(1));
  render().selectMunicipality("chosen");
  resolveLocation(new Response(JSON.stringify({ city: "Içara", region_code: "SC" })));
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(render().selectedMunicipalityId).toBe("chosen");
  runEffect(1);
  if (stopLookup) stopLookup();
  expect(items.get(storageKey)).toBe("chosen");
});
