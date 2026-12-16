import assert from "node:assert/strict";
import test from "node:test";
import { DeliveryStatus, NotificationChannel } from "../../shared/notification-contract.js";
import { AttendanceCloseNoticeReason, AttendanceCloseNoticeStatus } from "../../shared/whatsapp-attendance-contract.js";
import { sendAttendanceCloseNotice } from "../src/services/whatsapp-attendance/attendance-close-notice.js";
import { useServerCredentials } from "./fixtures/server-credentials.js";

const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
const ATTENDANCE_ID = "22222222-2222-4222-8222-222222222222";
const CITIZEN = "5511999990000";
const NOW = new Date("2026-11-30T12:00:00.000Z");
const OPEN_WINDOW = new Date(NOW.getTime() - 60 * 60 * 1000).toISOString();
const CLOSED_WINDOW = new Date(NOW.getTime() - 25 * 60 * 60 * 1000).toISOString();

function messageDatabase() {
  const calls = [];
  const query = async (sql, values = []) => {
    calls.push({ sql, values });
    return sql.includes("RETURNING id") ? { rows: [{ id: ATTENDANCE_ID }] } : { rows: [] };
  };
  return { calls, query, connect: async () => ({ query, release() {} }) };
}

function request(lastInboundAt) {
  return {
    municipalityId: MUNICIPALITY_ID,
    lastInboundAt,
    attendance: { id: ATTENDANCE_ID, phone: CITIZEN, notice_consent: true, protocol: "000001/2026" },
  };
}

const loadConfig = async () => ({ tokenVariable: "WHATSAPP_TOKEN_TEST", phoneNumberId: "100000000000001" });

test("an explicit refusal suppresses notices and expired windows require permission before spending quota", async (t) => {
  useServerCredentials(t, { WHATSAPP_TOKEN_TEST: "fake-close-notice-token" });
  const database = messageDatabase();
  const blocked = request(OPEN_WINDOW);
  blocked.attendance.notice_consent = false;
  const result = await sendAttendanceCloseNotice(blocked, { database, loadConfig: assert.fail });
  assert.equal(result.reason, AttendanceCloseNoticeReason.DISABLED);
  const expired = request(CLOSED_WINDOW);
  expired.attendance.notice_consent = null;
  const noConsent = await sendAttendanceCloseNotice(expired, {
    database, now: NOW, loadConfig, resolveTemplate: async () => ({ ok: true }), consumeQuota: assert.fail, sendTemplate: assert.fail,
  });
  assert.equal(noConsent.reason, AttendanceCloseNoticeReason.DISABLED);
});

test("sends and stores the close notice as free text while the service window is open", async (t) => {
  useServerCredentials(t, { WHATSAPP_TOKEN_TEST: "fake-close-notice-token" });
  const database = messageDatabase();
  const sends = [];
  const result = await sendAttendanceCloseNotice(request(OPEN_WINDOW), {
    database, now: NOW, loadConfig,
    resolveTemplate: assert.fail,
    consumeQuota: assert.fail,
    sendText: async (runtime, phone, text) => {
      sends.push({ runtime, phone, text });
      return { status: DeliveryStatus.SENT, wamid: "wamid.close-text" };
    },
  });

  assert.deepEqual(result, { status: AttendanceCloseNoticeStatus.SENT });
  assert.equal(sends.length, 1);
  assert.deepEqual([sends[0].phone, sends[0].text], [CITIZEN, "Seu atendimento foi encerrado pela equipe. Se precisar de ajuda novamente, envie uma nova mensagem por aqui."]);
  const insert = database.calls.find(({ sql }) => sql.includes("INSERT INTO whatsapp_messages"));
  assert.deepEqual([insert.values[2], insert.values[3], insert.values[8]], ["notification", "text", ATTENDANCE_ID]);
  assert.ok(database.calls.some(({ sql }) => sql.includes("UPDATE whatsapp_messages SET wamid")));
  assert.ok(database.calls.some(({ sql }) => sql.includes("UPDATE whatsapp_attendances")));
});

test("sends an active approved template outside the service window and consumes quota", async (t) => {
  useServerCredentials(t, { WHATSAPP_TOKEN_TEST: "fake-close-notice-token" });
  const database = messageDatabase();
  const template = { name: "castracao_atendimento_encerrado", language: "pt_BR", fields: [], bodyText: "Seu atendimento foi encerrado." };
  const sends = [];
  const quotas = [];
  const result = await sendAttendanceCloseNotice(request(CLOSED_WINDOW), {
    database, now: NOW, loadConfig,
    resolveTemplate: async () => ({ ok: true, template }),
    consumeQuota: async (...args) => { quotas.push(args); return { allowed: true }; },
    sendTemplate: async (payload) => { sends.push(payload); return { status: DeliveryStatus.SENT, wamid: "wamid.close-template" }; },
  });

  assert.deepEqual(result, { status: AttendanceCloseNoticeStatus.SENT });
  assert.deepEqual(quotas[0].slice(0, 2), [NotificationChannel.WHATSAPP, MUNICIPALITY_ID]);
  assert.deepEqual([sends[0].template.name, sends[0].components], [template.name, []]);
  const insert = database.calls.find(({ sql }) => sql.includes("INSERT INTO whatsapp_messages"));
  assert.deepEqual([insert.values[2], insert.values[3], insert.values[4]], ["notification", "template", template.bodyText]);
});

test("does not send outside the service window without an active close template", async (t) => {
  useServerCredentials(t, { WHATSAPP_TOKEN_TEST: "fake-close-notice-token" });
  const database = messageDatabase();
  const result = await sendAttendanceCloseNotice(request(CLOSED_WINDOW), {
    database, now: NOW, loadConfig,
    resolveTemplate: async () => ({ ok: false }),
    consumeQuota: assert.fail,
    sendText: assert.fail,
    sendTemplate: assert.fail,
  });

  assert.deepEqual(result, {
    status: AttendanceCloseNoticeStatus.NOT_SENT,
    reason: AttendanceCloseNoticeReason.WINDOW_CLOSED_NO_TEMPLATE,
  });
  assert.equal(database.calls.some(({ sql }) => sql.includes("INSERT INTO whatsapp_messages")), false);
});
