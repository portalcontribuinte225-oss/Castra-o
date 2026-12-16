import { useEffect, useState, type ReactElement, type SetStateAction } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { AttendanceNotice, defaultInactivity, readMessages } from "../../../shared/attendance-automation-contract.js";
import { defaultHours } from "../../../shared/attendance-hours-contract.js";
import { SettingsScreen } from "../../../shared/config-permission-contract.js";
import { AttendanceSettingsView } from "./attendance-settings-view";
import { AttendanceMenuSettings } from "./attendance-menu-settings";
import { NoticeSettings } from "./notice-settings";
import { useAttendanceDraft } from "./use-attendance-draft";
import { useAttendanceSettings } from "./use-attendance-settings";
import type { AttendanceSettings } from "./attendance-settings-types";

vi.mock("./use-attendance-settings", () => ({ useAttendanceSettings: vi.fn() }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(), useState: vi.fn(), useEffect: vi.fn(),
}));

const settings: AttendanceSettings = {
  hours: defaultHours(), inactivity: { ...defaultInactivity }, messages: readMessages({}) as AttendanceSettings["messages"],
  templates: [], menu: [], sectors: [],
};
const onLockChange = vi.fn();
const onOpenMessages = vi.fn();
let index: number;

beforeEach(() => {
  vi.resetAllMocks();
  const slots: unknown[] = [];
  index = 0;
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (update: SetStateAction<unknown>) => void] => {
    const slot = index++;
    if (!(slot in slots)) slots[slot] = typeof initial === "function" ? initial() : initial;
    return [slots[slot], (update) => { slots[slot] = typeof update === "function" ? update(slots[slot]) : update; }];
  });
  vi.mocked(useEffect).mockImplementation((effect) => { effect(); });
  vi.mocked(useAttendanceSettings).mockReturnValue({
    settings, busy: false, error: "", status: "", load: vi.fn(), clear: vi.fn(), save: vi.fn(), saveMenu: vi.fn(),
  });
});

function view(screen: string) {
  index = 0;
  return AttendanceSettingsView({ municipalityId: "city", screen, onOpenMessages, onLockChange });
}

it("opens the welcome editor through the sidebar destination and locks changes until cancellation", () => {
  const menu = view(SettingsScreen.ATTENDANCE_MENU);
  const panel = menu.props.children.find((child: ReactElement) => child.type === AttendanceMenuSettings);
  expect(renderToStaticMarkup(menu)).toContain("Personalizar boas-vindas");
  panel.props.editWelcome();
  expect(onOpenMessages).toHaveBeenCalledOnce();
  const messages = view(SettingsScreen.ATTENDANCE_MESSAGES);
  const editor = messages.props.children.find((child: ReactElement) => child.type === NoticeSettings);
  expect(editor.props.editing).toBe(AttendanceNotice.WELCOME);
  expect(onLockChange).toHaveBeenLastCalledWith(expect.stringContaining("Salve ou cancele"));
  editor.props.onEdit(null);
  const list = renderToStaticMarkup(view(SettingsScreen.ATTENDANCE_MESSAGES));
  expect(list).toContain("Mensagens automáticas");
  expect(list).not.toContain("Menu do WhatsApp");
  expect(onLockChange).toHaveBeenLastCalledWith("");
});

it("protects an open menu row and a pending save", () => {
  const menu = view(SettingsScreen.ATTENDANCE_MENU);
  const panel = menu.props.children.find((child: ReactElement) => child.type === AttendanceMenuSettings);
  panel.props.settings.startNew();
  view(SettingsScreen.ATTENDANCE_MENU);
  expect(onLockChange).toHaveBeenLastCalledWith(expect.stringContaining("Salve ou cancele"));
  vi.mocked(useAttendanceSettings).mockReturnValueOnce({ ...useAttendanceSettings("city"), busy: true });
  view(SettingsScreen.ATTENDANCE_MENU);
  expect(onLockChange).toHaveBeenLastCalledWith(expect.stringContaining("salvamento"));
});

it("keeps load failures recoverable on the selected screen", () => {
  const data = useAttendanceSettings("city");
  vi.mocked(useAttendanceSettings).mockReturnValue({ ...data, settings: null, error: "Falha ao carregar" });
  const html = renderToStaticMarkup(view(SettingsScreen.ATTENDANCE_HOURS));
  expect(html).toMatch(/Falha ao carregar.*Tentar de novo/);
  expect(data.clear).not.toHaveBeenCalled();
});

it("keeps unsaved changes after a failed save and releases them on cancel, revert or success", async () => {
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const onDirtyChange = vi.fn();
  function renderDraft() {
    index = 0;
    return useAttendanceDraft(settings.hours, { settings, busy: false, save, onDirtyChange });
  }
  const data = { ...settings.hours, enabled: !settings.hours.enabled };
  renderDraft().update(data);
  expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  await renderDraft().submit({ section: "hours", data });
  expect(renderDraft().value).toEqual(data);
  expect(renderDraft().dirty).toBe(true);
  renderDraft().cancel();
  expect(renderDraft().value).toEqual(settings.hours);
  renderDraft().update(data);
  renderDraft().update({ ...settings.hours });
  expect(renderDraft().dirty).toBe(false);
  renderDraft().update(data);
  await renderDraft().submit({ section: "hours", data });
  expect(onDirtyChange).toHaveBeenLastCalledWith(false);
});
