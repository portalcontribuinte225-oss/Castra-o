import type { WaitAction } from "../../../shared/attendance-automation-contract.js";
import { AttendanceCloseNoticeReason, AttendanceCloseNoticeStatus } from "../../../shared/whatsapp-attendance-contract.js";

export interface AttendanceSector {
  id: string;
  name: string;
  color: string | null;
}

export interface AttendancePerson {
  id: string;
  name: string;
}

// What the person may do with one attendance, as the server answered it.
interface AttendanceAbilities {
  assign: boolean;
  transfer: boolean;
  close: boolean;
  reopen: boolean;
  tag: boolean;
  reply: boolean;
  sendTemplate: boolean;
  viewRequests: boolean;
}

export interface AttendancePreview {
  text: string;
  type: string;
  direction: string;
  origin: string;
}

export interface AttendanceCard {
  id: string;
  protocol: string;
  status: string;
  sector: AttendanceSector | null;
  assignee: AttendancePerson | null;
  contact: { name: string; phone: string };
  lastMessageAt: string | null;
  unreadCount: number;
  tags: string[];
  preview: AttendancePreview | null;
  can: AttendanceAbilities;
}

// The answer of an action on an attendance the person no longer sees (transferred to another sector, for example).
export interface HiddenAttendance {
  id: string;
  visible: false;
}

export interface AttendanceActionResult {
  card: AttendanceCard | HiddenAttendance;
  closeNotice?: {
    status: (typeof AttendanceCloseNoticeStatus)[keyof typeof AttendanceCloseNoticeStatus];
    reason?: (typeof AttendanceCloseNoticeReason)[keyof typeof AttendanceCloseNoticeReason];
  };
}

export interface DeskCounts {
  status: Record<string, number>;
  unread: number;
  assignee: { mine: number; none: number; people: Record<string, number> };
  tag: Record<string, number>;
}

export interface DeskPage {
  items: AttendanceCard[];
  nextCursor: string | null;
  counts: DeskCounts;
  assignees: AttendancePerson[];
  sectors: AttendanceSector[];
  transferAssignees: (AttendancePerson & { sectorIds: string[] })[];
  // The names of the current START options, offered by the tag filter.
  tagOptions: string[];
  whatsappReady: boolean;
}

export interface DeskFilters {
  statuses: string[];
  unread: boolean;
  assignees: string[];
  tags: string[];
  search: string;
}

interface ServiceWindow {
  expiresAt: string | null;
  open: boolean;
}

export interface AttendanceEvent {
  id: string;
  action: string;
  actor: string;
  fromSector: AttendanceSector | null;
  toSector: AttendanceSector | null;
  fromAssignee: string;
  toAssignee: string;
  reason: string;
  createdAt: string | null;
}

interface LinkedRequest {
  id: string;
  protocol: string;
  status: string;
  requestType: string;
  createdAt: string | null;
  animals: { name: string; species: string }[];
}

export interface AttendanceDetails extends AttendanceCard {
  window: ServiceWindow;
  wait?: { enabled: boolean; paused: boolean; allowPause: boolean; cycleId: string | null };
  openedAt: string | null;
  closedAt: string | null;
  otherOpenAttendance: boolean;
  resumeTemplateReady: boolean;
  // The names of the current START options, the tags the team may add.
  tagOptions: string[];
  events: AttendanceEvent[];
  requests: LinkedRequest[] | null;
}

export interface AttendanceMessage {
  id: string;
  direction: string;
  origin: string;
  type: string;
  text: string;
  mimeType: string;
  filename: string;
  hasMedia: boolean;
  status: string | null;
  error: string;
  retryable: boolean;
  occurredAt: string | null;
  sender: AttendancePerson | null;
  attendance: { id: string; protocol: string } | null;
  linkedToRequest: boolean;
}

export interface MessagePage {
  items: AttendanceMessage[];
  olderCursor: string | null;
  window: ServiceWindow;
}

// A file chosen in the composer, already read as a data URL.
export interface AttendanceAttachment {
  filename: string;
  mimeType: string;
  data: string;
}

export type WaitCommand = (typeof WaitAction)[keyof typeof WaitAction];
export type AttendanceAction = WaitCommand | "read" | "assign" | "transfer" | "close" | "reopen" | "tags";
