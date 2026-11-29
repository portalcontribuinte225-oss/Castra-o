import { useEffect, useState } from "react";
import type { SetStateAction } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { usePublicAdoptions } from "./use-public-adoptions";

vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { getAdoptions: vi.fn() } }));

beforeEach(() => {
  vi.resetAllMocks();
  let state: unknown = null;
  vi.mocked(useState).mockImplementation(() => [state, (update: SetStateAction<unknown>) => {
    state = typeof update === "function" ? update(state) : update;
  }]);
});

function runEffect() {
  return vi.mocked(useEffect).mock.lastCall![0]();
}

it("hides the old catalog immediately and discards a response from a previous municipality", async () => {
  const getAdoptions = vi.mocked(api.getAdoptions);
  const previous = { id: "animal-a", animal_name: "A" };
  const latest = { id: "animal-c", animal_name: "C" };
  let resolveDelayed!: (items: { id: string }[]) => void;
  const delayed = new Promise<{ id: string }[]>((resolve) => { resolveDelayed = resolve; });
  getAdoptions.mockResolvedValueOnce([previous]).mockReturnValueOnce(delayed).mockResolvedValueOnce([latest]);

  expect(usePublicAdoptions("").animals).toEqual([]);
  runEffect();
  expect(getAdoptions).not.toHaveBeenCalled();

  usePublicAdoptions("first");
  const cancelFirst = runEffect();
  await Promise.resolve();
  expect(usePublicAdoptions("first").animals).toMatchObject([previous]);

  expect(usePublicAdoptions("second")).toMatchObject({ animals: [], loading: true });
  if (cancelFirst) cancelFirst();
  const cancelSecond = runEffect();

  expect(usePublicAdoptions("third")).toMatchObject({ animals: [], loading: true });
  if (cancelSecond) cancelSecond();
  runEffect();
  await Promise.resolve();
  expect(getAdoptions.mock.calls.map(([id]) => id)).toEqual(["first", "second", "third"]);
  expect(getAdoptions.mock.calls[1][1]?.aborted).toBe(true);

  resolveDelayed([{ id: "animal-b" }]);
  await delayed;
  expect(usePublicAdoptions("third")).toMatchObject({ animals: [latest], loading: false, failed: false });
});
