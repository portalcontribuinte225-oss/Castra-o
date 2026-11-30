import test from "node:test";
import assert from "node:assert/strict";
import { ATTENDANCE_PERMISSIONS, AttendancePermission, attendancePermissionLabels, isAttendancePermission, toggleAttendancePermission } from "../../shared/whatsapp-attendance-contract.js";
import { readSectorColor } from "../../shared/sector-color-contract.js";

const { ACCESS, VIEW_OTHERS, MANAGE_OTHERS, ASSIGN, TRANSFER } = AttendancePermission;

test("every service desk permission has a label and is recognized; other values are not", () => {
  for (const permission of ATTENDANCE_PERMISSIONS) {
    assert.ok(attendancePermissionLabels[permission], permission);
    assert.equal(isAttendancePermission(permission), true);
  }
  for (const value of ["", "admin", "attendance", null, undefined]) assert.equal(isAttendancePermission(value), false);
});

test("turning a permission on also turns on the access to the desk, and managing others also turns on seeing them", () => {
  assert.deepEqual(toggleAttendancePermission([], ASSIGN), [ACCESS, ASSIGN]);
  assert.deepEqual(toggleAttendancePermission([], MANAGE_OTHERS), [ACCESS, VIEW_OTHERS, MANAGE_OTHERS]);
  assert.deepEqual(toggleAttendancePermission([], ACCESS), [ACCESS]);
});

test("turning a permission off also turns off what needs it, and keeps the rest in the catalog order", () => {
  const all = [...ATTENDANCE_PERMISSIONS];
  assert.deepEqual(toggleAttendancePermission(all, ACCESS), []);
  assert.deepEqual(toggleAttendancePermission([TRANSFER, MANAGE_OTHERS, ACCESS, VIEW_OTHERS], VIEW_OTHERS), [ACCESS, TRANSFER]);
  assert.deepEqual(toggleAttendancePermission([ACCESS, ASSIGN, TRANSFER], ASSIGN), [ACCESS, TRANSFER]);
});

test("unknown values never survive a toggle", () => {
  assert.deepEqual(toggleAttendancePermission(["menu_item", ACCESS], ASSIGN), [ACCESS, ASSIGN]);
  assert.deepEqual(toggleAttendancePermission(["menu_item", ACCESS], "menu_item"), [ACCESS]);
});

test("a sector color is six hexadecimal digits kept in uppercase, or empty for the neutral default", () => {
  assert.deepEqual(readSectorColor("#1f7a5c"), { valid: true, color: "#1F7A5C" });
  assert.deepEqual(readSectorColor(" #ABCDEF "), { valid: true, color: "#ABCDEF" });
  for (const empty of [undefined, null, ""]) assert.deepEqual(readSectorColor(empty), { valid: true, color: null });
  for (const invalid of ["#FFF", "1F7A5C", "#1F7A5CFF", "red", "rgb(0,0,0)", "#GGGGGG", "url(x)", 123, {}]) {
    assert.deepEqual(readSectorColor(invalid), { valid: false, color: null }, String(invalid));
  }
});
