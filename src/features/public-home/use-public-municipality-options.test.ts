import { useEffect, useState } from "react";
import type { SetStateAction } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { CONFIG_KEYS } from "../../domain";
import { usePublicMunicipalityOptions } from "./use-public-municipality-options";

vi.mock("react", () => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock("../../api", () => ({ api: { getSchedule: vi.fn(), getConfig: vi.fn() } }));

type Result = { municipalityId: string; options: ReturnType<typeof usePublicMunicipalityOptions> } | null;

beforeEach(() => {
  vi.resetAllMocks();
  let result: Result = null;
  vi.mocked(useState).mockImplementation(() => [result, (update: SetStateAction<Result>) => {
    result = typeof update === "function" ? update(result) : update;
  }]);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function runEffect() {
  return vi.mocked(useEffect).mock.lastCall![0]();
}

it("hides the previous municipality's options immediately and discards its delayed responses", async () => {
  const delayedSchedule = deferred<{ id: string }[]>();
  const delayedDocuments = deferred<{ id: string }[]>();
  const firstTypes = [{ id: "first-procedure" }];
  const secondTypes = [{ id: "second-procedure" }];
  const secondSchedule = [{ id: "second-date" }];
  const secondDocuments = [{ id: "second-document" }];
  vi.mocked(api.getSchedule).mockReturnValueOnce(delayedSchedule.promise).mockResolvedValueOnce(secondSchedule);
  vi.mocked(api.getConfig).mockImplementation((key, municipalityId) => {
    const first = municipalityId === "first";
    if (key === CONFIG_KEYS.documentTypes) return first ? delayedDocuments.promise : Promise.resolve(secondDocuments);
    if (key === CONFIG_KEYS.requestTypes) return Promise.resolve(first ? firstTypes : secondTypes);
    return Promise.resolve([]);
  });

  const empty = usePublicMunicipalityOptions("first");
  const cancelFirst = runEffect();
  await Promise.resolve();
  expect(usePublicMunicipalityOptions("first").requestTypes).toEqual(firstTypes);

  expect(usePublicMunicipalityOptions("second")).toEqual(empty);
  if (cancelFirst) cancelFirst();
  const cancelSecond = runEffect();
  const firstSignal = vi.mocked(api.getSchedule).mock.calls[0][1];
  expect(firstSignal?.aborted).toBe(true);
  expect(vi.mocked(api.getConfig).mock.calls.filter(([, id]) => id === "first")).toEqual(
    [CONFIG_KEYS.scheduleRules, CONFIG_KEYS.requestTypes, CONFIG_KEYS.documentTypes, CONFIG_KEYS.species, CONFIG_KEYS.sizes, CONFIG_KEYS.breeds]
      .map((key) => [key, "first", firstSignal]),
  );

  delayedSchedule.resolve([{ id: "first-date" }]);
  delayedDocuments.resolve([{ id: "first-document" }]);
  await Promise.all([delayedSchedule.promise, delayedDocuments.promise]);
  expect(usePublicMunicipalityOptions("second")).toMatchObject({
    scheduleDays: secondSchedule,
    requestTypes: secondTypes,
    documentTypes: secondDocuments,
  });
  expect(usePublicMunicipalityOptions("first")).toEqual(empty);
  if (cancelSecond) cancelSecond();
});

it("keeps successful options available when another setting fails and clears them on deselection", async () => {
  const schedule = [{ id: "date" }];
  const breeds = [{ id: "breed" }];
  vi.mocked(api.getSchedule).mockResolvedValue(schedule);
  vi.mocked(api.getConfig).mockImplementation((key) => {
    if (key === CONFIG_KEYS.requestTypes) return Promise.reject(new Error("Unavailable"));
    return Promise.resolve(key === CONFIG_KEYS.breeds ? breeds : null);
  });

  const empty = usePublicMunicipalityOptions("first");
  const cancel = runEffect();
  await Promise.resolve();
  expect(usePublicMunicipalityOptions("first")).toMatchObject({ scheduleDays: schedule, requestTypes: [], breeds });

  expect(usePublicMunicipalityOptions("")).toEqual(empty);
  if (cancel) cancel();
  runEffect();
  expect(api.getSchedule).toHaveBeenCalledTimes(1);
  expect(api.getConfig).toHaveBeenCalledTimes(6);
});
