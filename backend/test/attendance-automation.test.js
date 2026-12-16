import { test } from "node:test";
import assert from "node:assert/strict";
import { AttendanceNotice as N, WaitAction } from "../../shared/attendance-automation-contract.js";
import { AttendanceStatus as S } from "../../shared/whatsapp-attendance-contract.js";
import { hoursError } from "../../shared/attendance-hours-contract.js";
import { absenceReason, elapsedMs, scheduleVariables } from "../src/services/attendance-settings/attendance-clock.js";
import { settingsOf } from "../src/services/attendance-settings/attendance-settings.js";
import { changeWait, checkWait, waitProgress } from "../src/services/whatsapp-attendance/attendance-wait.js";
import { isCurrentNotice } from "../src/services/whatsapp-attendance/attendance-dispatch.js";
import { openAttendance } from "../src/services/whatsapp-attendance/attendance-inbound.js";

const minute = 60_000;
const friday = new Date("2026-12-18T16:30:00-03:00");
const after = (time, minutes) => new Date(time.getTime() + minutes * minute);

function calendar() {
  const settings = settingsOf({ menu: [] });
  settings.hours.enabled = true;
  settings.inactivity.enabled = true;
  settings.hours.weekdays[5].breakStart = "12:00";
  settings.hours.weekdays[5].breakEnd = "13:00";
  settings.hours.holidays.push({ start: "2026-12-21", end: "2026-12-22" });
  return settings;
}

test("local shifts distinguish the break, the weekend and recess; return skips them", () => {
  const settings = calendar();
  const { hours } = settings;
  assert.equal(hoursError(hours), "");
  assert.equal(absenceReason(hours, after(friday, -270)), N.BREAK);
  assert.equal(absenceReason(hours, after(friday, -210)), null);
  assert.equal(absenceReason(hours, after(friday, 30)), N.CLOSED_HOURS);
  assert.equal(absenceReason(hours, after(friday, 3 * 1440)), N.HOLIDAY);
  assert.equal(scheduleVariables(hours, after(friday, 30)).retorno, "23/12/2026 às 08:00");
  const end = new Date("2026-12-23T11:30:00-03:00");
  assert.equal(elapsedMs(friday, end, settings), 240 * minute);
  assert.equal(elapsedMs(after(friday, -330), friday, settings), 270 * minute);
  settings.inactivity.skipHolidays = false;
  assert.equal(elapsedMs(friday, end, settings), (4 + 18) * 60 * minute);
  hours.enabled = false;
  assert.equal(elapsedMs(friday, end, settings), end - friday);
  hours.weekdays[5].breakEnd = "11:00";
  assert.match(hoursError(hours), /intervalo/);
});

test("an opted-in queue can still open after hours, without sending a second confirmation", async () => {
  const settings = calendar();
  settings.messages[N.CLOSED_HOURS].enabled = true;
  settings.messages[N.PROTOCOL].enabled = true;
  const kinds = [];
  const client = { async query(sql, values) {
    if (sql.includes("SELECT value FROM config")) return { rows: [{ value: settings }] };
    if (sql.includes("document_counters")) return { rows: [{ seq: 1 }] };
    if (sql.includes("INSERT INTO whatsapp_attendance_notices")) kinds.push(values[3]);
    return { rows: [{ id: "ticket" }] };
  } };
  const inbound = { municipalityId: "city", phone: "contact", messageId: "42" };
  assert.deepEqual(await openAttendance(client, inbound, { now: after(friday, 30) }), { attendanceId: "ticket", confirm: false });
  assert.deepEqual(kinds, [N.PROTOCOL, N.CLOSED_HOURS]);
});

test("a blocked queue schedules only the applicable notice and never creates a protocol", async () => {
  const settings = calendar();
  settings.hours.allowQueueOutsideHours = false;
  settings.messages[N.CLOSED_HOURS].enabled = true;
  const notices = [];
  const client = { async query(sql, values) {
    if (sql.includes("SELECT value FROM config")) return { rows: [{ value: settings }] };
    assert.match(sql, /INSERT INTO whatsapp_attendance_notices/);
    notices.push(values);
  } };
  const inbound = { municipalityId: "city", phone: "contact", messageId: "42" };
  const result = await openAttendance(client, inbound, { now: after(friday, 30) });
  assert.deepEqual(result, { attendanceId: null, confirm: false });
  assert.deepEqual(notices[0].slice(0, 4), ["city", "contact", null, N.CLOSED_HOURS]);
});

function waitFixture() {
  const settings = calendar();
  settings.hours.enabled = false;
  const row = { id: "id", municipality_id: "city", phone: "phone", status: S.IN_PROGRESS, assignee_id: "agent" };
  const notices = [];
  const client = { async query(sql, values) {
    if (sql.includes("SELECT value FROM config")) return { rows: [{ value: settings }] };
    if (sql.includes("FROM whatsapp_conversations")) return { rows: [{}] };
    if (sql.includes("SELECT * FROM whatsapp_attendances")) return { rows: [row] };
    if (sql.includes("INSERT INTO whatsapp_attendance_notices")) notices.push(values[3]);
    else if (sql.includes("INSERT INTO whatsapp_attendance_events")) return { rows: [{ id: "event" }] };
    else if (sql.includes("wait_cycle = $4")) {
      [row.status, row.wait_cycle, row.next_wait_check] = values.slice(2);
      row.wait_cycle = JSON.parse(JSON.stringify(row.wait_cycle));
    } else if (sql.includes("closed_at = $7")) row.status = values[2];
    else assert.fail(sql);
    return { rows: [] };
  } };
  const action = (kind, minutes, reply = true) => changeWait(client, row, { reply }, kind, row.wait_cycle?.id, after(friday, minutes));
  const check = (minutes) => checkWait(client, row, after(friday, minutes));
  return { row, settings, action, check, notices };
}

test("only the assignee starts a cycle, pauses preserve time, a restart cannot repeat the warning", async () => {
  const { row, settings, action, check, notices } = waitFixture();
  await assert.rejects(action(WaitAction.START, 0, false), { status: 403 });
  await action(WaitAction.START, 0);
  await action(WaitAction.PAUSE, 60);
  await check(300);
  assert.equal(waitProgress(row.wait_cycle, settings, after(friday, 300)).elapsed, 60 * minute);
  await action(WaitAction.RESUME, 300);
  await check(450);
  await check(451);
  assert.deepEqual(notices, [N.WARNING]);
  const job = { kind: N.WARNING, occurrence: row.wait_cycle.id };
  assert.equal(isCurrentNotice(job, row, settings, after(friday, 451)), true);
  await check(480);
  await check(490);
  assert.equal(row.status, S.CLOSED);
  assert.deepEqual(notices, [N.WARNING, N.AUTO_CLOSE]);
  assert.equal(isCurrentNotice(job, row, settings, after(friday, 490)), false);
});

test("turning off the timeout cancels a due cycle without closing the attendance", async () => {
  const { action, row, check, settings, notices } = waitFixture();
  await action(WaitAction.START, 0);
  settings.inactivity.enabled = false;
  await check(240);
  assert.equal(row.status, S.IN_PROGRESS);
  assert.equal(row.wait_cycle, null);
  assert.deepEqual(notices, []);
});

test("a citizen reply that wins the lock invalidates a queued warning and a stale close candidate", async () => {
  const { row, settings, action, check, notices } = waitFixture();
  await action(WaitAction.START, 0);
  await check(210);
  const job = { kind: N.WARNING, occurrence: row.wait_cycle.id };
  Object.assign(row, { status: S.IN_PROGRESS, wait_cycle: null, next_wait_check: null });
  await check(240);
  assert.deepEqual(notices, [N.WARNING]);
  assert.equal(isCurrentNotice(job, row, settings, after(friday, 215)), false);
  await action(WaitAction.START, 245);
  assert.equal(isCurrentNotice(job, row, settings, after(friday, 455)), false);
});
