import { useEffect, useRef, useState } from "react";
import { expect, it, vi } from "vitest";
import { api } from "../../api";
import { defaultHours } from "../../../shared/attendance-hours-contract.js";
import { defaultInactivity, readMessages } from "../../../shared/attendance-automation-contract.js";
import { useAttendanceSettings } from "./use-attendance-settings";
import type { AttendanceSettings } from "./attendance-settings-types";

vi.mock("react", () => ({
  useEffect: vi.fn(), useRef: vi.fn(), useState: vi.fn(), useCallback: <T>(fn: T) => fn,
}));
vi.mock("../../api", () => ({ api: { getAttendanceSettings: vi.fn(), saveAttendanceSection: vi.fn() } }));

it("ignores late loads and saves after the municipality changes", async () => {
  const settings: AttendanceSettings = {
    hours: defaultHours(), inactivity: { ...defaultInactivity }, messages: readMessages({}) as AttendanceSettings["messages"],
    templates: [], menu: [], sectors: [],
  };
  const setState = vi.fn();
  vi.mocked(useState).mockReturnValue([undefined, setState]);
  vi.mocked(useRef).mockImplementation(() => ({ current: 0 }));
  const previous = Promise.resolve(settings);
  const current = Promise.resolve({ ...settings, sectors: [{ id: "b", name: "Cidade B", color: null, attendants: 1 }] });
  vi.mocked(api.getAttendanceSettings).mockReturnValueOnce(previous).mockReturnValueOnce(current);
  vi.mocked(api.saveAttendanceSection).mockResolvedValue(settings);

  const first = useAttendanceSettings("a");
  const stop = vi.mocked(useEffect).mock.lastCall![0]();
  const saving = first.save({ section: "hours", data: settings.hours });
  if (stop) stop();
  setState.mockClear();
  useAttendanceSettings("b");
  vi.mocked(useEffect).mock.lastCall![0]();
  await current;
  expect(await saving).toBe(false);
  expect(api.getAttendanceSettings).toHaveBeenLastCalledWith("b");
  expect(setState.mock.calls.flat().filter(Boolean)).toEqual([await current]);
});
