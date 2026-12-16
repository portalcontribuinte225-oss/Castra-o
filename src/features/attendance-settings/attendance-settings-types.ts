import type { AttendanceNotice } from "../../../shared/attendance-automation-contract.js";

export type NoticeKey = (typeof AttendanceNotice)[keyof typeof AttendanceNotice];
export interface NoticeValue { enabled: boolean; text: string; template: string }
export interface DayHours { open: boolean; start: string; end: string; breakStart: string; breakEnd: string }
export interface Hours {
  enabled: boolean;
  timeZone: string;
  allowQueueOutsideHours: boolean;
  weekdays: DayHours[];
  holidays: { start: string; end: string }[];
}
export interface Inactivity {
  enabled: boolean;
  minutes: number;
  warningMinutes: number;
  businessOnly: boolean;
  skipHolidays: boolean;
  allowPause: boolean;
}
export interface AutomationSettings {
  hours: Hours;
  inactivity: Inactivity;
  messages: Record<NoticeKey, NoticeValue>;
}
export type SectionChange =
  | { section: "hours"; data: Hours }
  | { section: "inactivity"; data: Inactivity & { warn: boolean; notify: boolean } }
  | { section: "messages"; data: NoticeValue & { key: NoticeKey } };

export interface SectionProps {
  settings: AttendanceSettings;
  busy: boolean;
  save: (change: SectionChange) => Promise<boolean>;
}

// One option of the START menu. A new option has no id until the server saves it; null sector is the triage queue.
export interface AttendanceMenuOption {
  id: string;
  name: string;
  sectorId: string | null;
  active?: boolean;
  procedureId?: string;
  adoptionGallery?: boolean;
}

// An active sector an option may go to, with how many people may take attendances in it.
export interface AttendanceSettingsSector {
  id: string;
  name: string;
  color: string | null;
  attendants: number;
}

export interface MenuProcedure {
  id: string;
  charged?: boolean;
  name: string;
}

export interface AttendanceMenuData {
  procedures?: MenuProcedure[];
  protection?: { noticesPaused: boolean; repliesPaused: boolean; pausedTemplates: string[]; warnings?: string[]; lastSignalAt: number | null };
  menu: AttendanceMenuOption[];
  sectors: AttendanceSettingsSector[];
}
export interface AttendanceSettings extends AutomationSettings, AttendanceMenuData {
  templates: { use: string; name: string; language: string }[];
}
