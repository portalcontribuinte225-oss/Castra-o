// The field of a permission group that lists what the person may do in the WhatsApp service desk.
export const ATTENDANCE_PERMISSION_FIELD = "allowedAttendanceItems";

export const AttendancePermission = Object.freeze({
  ACCESS: "attendance_access",
  VIEW_ALL_SECTORS: "attendance_view_all_sectors",
  VIEW_OTHERS: "attendance_view_others",
  ASSIGN: "attendance_assign",
  TRANSFER: "attendance_transfer",
  CLOSE_REOPEN: "attendance_close_reopen",
  MANAGE_OTHERS: "attendance_manage_others",
  SEND_TEMPLATE: "attendance_send_template",
  VIEW_REQUESTS: "attendance_view_requests",
});

export const attendancePermissionLabels = Object.freeze({
  [AttendancePermission.ACCESS]: "Acessar a central",
  [AttendancePermission.VIEW_ALL_SECTORS]: "Ver todos os setores",
  [AttendancePermission.VIEW_OTHERS]: "Ver atendimentos de outras pessoas",
  [AttendancePermission.ASSIGN]: "Assumir atendimentos",
  [AttendancePermission.TRANSFER]: "Transferir atendimentos",
  [AttendancePermission.CLOSE_REOPEN]: "Encerrar e reabrir atendimentos",
  [AttendancePermission.MANAGE_OTHERS]: "Gerenciar atendimentos de outras pessoas",
  [AttendancePermission.SEND_TEMPLATE]: "Enviar modelo fora da janela",
  [AttendancePermission.VIEW_REQUESTS]: "Ver protocolos e animais",
});

export const ATTENDANCE_PERMISSIONS = Object.freeze(Object.values(AttendancePermission));

// Every permission needs the access to the desk, and managing other people's attendances needs seeing them.
const REQUIREMENTS = Object.freeze(Object.fromEntries(ATTENDANCE_PERMISSIONS.map((permission) => {
  if (permission === AttendancePermission.ACCESS) return [permission, []];
  if (permission === AttendancePermission.MANAGE_OTHERS) return [permission, [AttendancePermission.ACCESS, AttendancePermission.VIEW_OTHERS]];
  return [permission, [AttendancePermission.ACCESS]];
})));

export function isAttendancePermission(value) {
  return ATTENDANCE_PERMISSIONS.includes(value);
}

// The permissions a stored list really grants: a permission whose requirement is missing grants nothing.
export function effectiveAttendancePermissions(items) {
  const selected = new Set(Array.isArray(items) ? items.filter(isAttendancePermission) : []);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of selected) {
      if (REQUIREMENTS[item].some((required) => !selected.has(required))) {
        selected.delete(item);
        changed = true;
      }
    }
  }
  return ATTENDANCE_PERMISSIONS.filter((item) => selected.has(item));
}

// Turning a permission on also turns on what it needs; turning it off also turns off what needs it. The result keeps the catalog
// order and drops unknown values.
export function toggleAttendancePermission(items, permission) {
  if (!isAttendancePermission(permission)) return ATTENDANCE_PERMISSIONS.filter((item) => items.includes(item));
  const selected = new Set(items.filter(isAttendancePermission));
  if (selected.has(permission)) {
    const removed = new Set([permission]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const item of selected) {
        if (!removed.has(item) && REQUIREMENTS[item].some((required) => removed.has(required))) {
          removed.add(item);
          grew = true;
        }
      }
    }
    for (const item of removed) selected.delete(item);
  } else {
    selected.add(permission);
    for (const required of REQUIREMENTS[permission]) selected.add(required);
  }
  return ATTENDANCE_PERMISSIONS.filter((item) => selected.has(item));
}

export const AttendanceStatus = Object.freeze({ WAITING: "waiting", IN_PROGRESS: "in_progress", AWAITING: "awaiting_citizen", CLOSED: "closed" });

export const ATTENDANCE_STATUSES = Object.freeze(Object.values(AttendanceStatus));

// What the administrative history of an attendance records.
export const AttendanceEventAction = Object.freeze({
  OPENED: "opened",
  ASSIGNED: "assigned",
  TRANSFERRED: "transferred",
  CLOSED: "closed",
  REOPENED: "reopened",
});

// These events neither renew the service window nor end a wait for the citizen.
export const PASSIVE_MESSAGE_TYPES = Object.freeze(["reaction", "system"]);

// Who a message came from: the citizen, a person of the team, an automatic notice, or the system (sends kept without their text).
export const MessageOrigin = Object.freeze({ CITIZEN: "citizen", AGENT: "agent", NOTIFICATION: "notification", SYSTEM: "system" });

// The delivery of a sent message, never mixed with the situation of the attendance. Pending and failed before Meta accepted the
// message are the system's own; the rest come from Meta.
export const MessageDeliveryStatus = Object.freeze({ PENDING: "pending", SENT: "sent", DELIVERED: "delivered", READ: "read", FAILED: "failed" });

// The options of the "Responsável" filter besides the people of the team.
export const AttendanceAssigneeFilter = Object.freeze({ MINE: "mine", NONE: "none" });

// Meta's customer service window: free text only within this time of the citizen's last message.
export const SERVICE_WINDOW_HOURS = 24;
export const ATTENDANCE_PAGE_SIZE = 30;
export const ATTENDANCE_MESSAGE_PAGE_SIZE = 40;
export const ATTENDANCE_SEARCH_MAX_LENGTH = 80;
export const ATTENDANCE_TEXT_MAX_LENGTH = 4096;
export const ATTENDANCE_TRANSFER_REASON_MAX_LENGTH = 500;
export const ATTENDANCE_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
// The files a person of the team may send, with the kind of WhatsApp message each one becomes.
export const ATTENDANCE_ATTACHMENT_TYPES = Object.freeze({ "image/jpeg": "image", "image/png": "image", "application/pdf": "document" });
// The use of the templates screen that resumes a conversation after the service window closed.
export const ATTENDANCE_RESUME_TEMPLATE_USE = "attendance_resume";
// The approved utility template used to tell a citizen their attendance was closed outside the service window.
export const ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE = "attendance_close_notice";

export const AttendanceCloseNoticeStatus = Object.freeze({ SENT: "sent", NOT_SENT: "not_sent", FAILED: "failed" });
export const AttendanceCloseNoticeReason = Object.freeze({
  DISABLED: "disabled",
  WHATSAPP_UNAVAILABLE: "whatsapp_unavailable",
  WINDOW_CLOSED_NO_TEMPLATE: "window_closed_no_template",
  QUOTA_UNAVAILABLE: "quota_unavailable",
});
