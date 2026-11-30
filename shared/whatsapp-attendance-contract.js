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
