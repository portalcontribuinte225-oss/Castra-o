import { useEffect, useState } from "react";
import type { SetStateAction } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { usePublicAdoptions } from "./use-public-adoptions";

vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { getPublicAdoptions: vi.fn() } }));

let state: unknown[];
let index: number;

beforeEach(() => {
  vi.resetAllMocks();
  state = [];
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (update: SetStateAction<unknown>) => void] => {
    const slot = index++;
    if (!(slot in state)) state[slot] = initial;
    return [state[slot], (update: SetStateAction<unknown>) => {
      state[slot] = typeof update === "function" ? update(state[slot]) : update;
    }];
  });
});

function render(municipalityId: string, species = "") {
  index = 0;
  return usePublicAdoptions(municipalityId, species);
}

const pageOf = (items: { id: string }[], page = 1, total = items.length, pageSize = 30) => ({ items, page, total, pageSize });

function runEffect() {
  return vi.mocked(useEffect).mock.lastCall![0]();
}

it("hides the old catalog immediately and discards a response from a previous municipality", async () => {
  const getAdoptions = vi.mocked(api.getPublicAdoptions);
  const previous = { id: "animal-a", animal_name: "A" };
  const latest = { id: "animal-c", animal_name: "C" };
  let resolveDelayed!: (response: ReturnType<typeof pageOf>) => void;
  const delayed = new Promise<ReturnType<typeof pageOf>>((resolve) => { resolveDelayed = resolve; });
  getAdoptions.mockResolvedValueOnce(pageOf([previous])).mockReturnValueOnce(delayed).mockResolvedValueOnce(pageOf([latest]));

  expect(render("").animals).toEqual([]);
  runEffect();
  expect(getAdoptions).not.toHaveBeenCalled();

  render("first");
  const cancelFirst = runEffect();
  await Promise.resolve();
  expect(render("first").animals).toMatchObject([previous]);

  expect(render("second")).toMatchObject({ animals: [], loading: true });
  if (cancelFirst) cancelFirst();
  const cancelSecond = runEffect();

  expect(render("third")).toMatchObject({ animals: [], loading: true });
  if (cancelSecond) cancelSecond();
  runEffect();
  await Promise.resolve();
  expect(getAdoptions.mock.calls.map(([params]) => params.municipalityId)).toEqual(["first", "second", "third"]);
  expect(getAdoptions.mock.calls[1][1]?.aborted).toBe(true);

  resolveDelayed(pageOf([{ id: "animal-b" }]));
  await delayed;
  expect(render("third")).toMatchObject({ animals: [latest], loading: false, failed: false });
});

it("loads the next page, avoids duplicate cards, and starts from page one for a new filter", async () => {
  const apiMock = vi.mocked(api.getPublicAdoptions);
  apiMock.mockResolvedValueOnce(pageOf([{ id: "a" }], 1, 2, 1))
    .mockResolvedValueOnce(pageOf([{ id: "a" }, { id: "b" }], 2, 2, 1))
    .mockResolvedValueOnce(pageOf([{ id: "b" }]));
  render("city", "canino");
  runEffect();
  await Promise.resolve();
  const first = render("city", "canino");
  expect(first.hasMore).toBe(true);
  first.loadMore();
  render("city", "canino");
  runEffect();
  await Promise.resolve();
  expect(render("city", "canino")).toMatchObject({ animals: [{ id: "a" }, { id: "b" }], hasMore: false });
  expect(render("city", "felino").animals).toEqual([]);
  runEffect();
  await Promise.resolve();
  expect(apiMock.mock.calls.map(([params]) => [params.species, params.page])).toEqual([["canino", 1], ["canino", 2], ["felino", 1]]);
  expect(render("city", "felino").animals).toMatchObject([{ id: "b" }]);
});

it("keeps the published facts when an interest response updates the count", async () => {
  const adoption = { id: "a", breed: "Poodle", vaccinated: false, dewormed: true, interestCount: 0 };
  vi.mocked(api.getPublicAdoptions).mockResolvedValueOnce(pageOf([adoption]));
  render("city");
  runEffect();
  await Promise.resolve();

  render("city").updateAnimal({ id: "a", interestCount: 1 });

  expect(render("city").animals).toMatchObject([{ ...adoption, interestCount: 1 }]);
});

it("discards a pending page from the previous species and retries the selected catalog", async () => {
  const getAdoptions = vi.mocked(api.getPublicAdoptions);
  let resolveDogs!: (response: ReturnType<typeof pageOf>) => void;
  const pendingDogs = new Promise<ReturnType<typeof pageOf>>((resolve) => { resolveDogs = resolve; });
  getAdoptions.mockReturnValueOnce(pendingDogs)
    .mockRejectedValueOnce(new Error("Catalog temporarily unavailable"))
    .mockResolvedValueOnce(pageOf([{ id: "cat" }]));

  render("city", "canino");
  const cancelDogs = runEffect();
  expect(render("city", "felino")).toMatchObject({ animals: [], loading: true });
  if (cancelDogs) cancelDogs();
  runEffect();
  expect(getAdoptions.mock.calls[0][1]?.aborted).toBe(true);
  await vi.waitFor(() => expect(render("city", "felino").failed).toBe(true));
  render("city", "felino").loadMore();
  render("city", "felino");
  runEffect();
  await Promise.resolve();
  resolveDogs(pageOf([{ id: "dog" }]));
  await pendingDogs;

  expect(getAdoptions.mock.calls.map(([params]) => [params.species, params.page])).toEqual([["canino", 1], ["felino", 1], ["felino", 1]]);
  expect(render("city", "felino")).toMatchObject({ animals: [{ id: "cat" }], failed: false });
});
