import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryCode, DeliveryStatus, NotificationEvent } from "../../shared/notification-contract.js";
import { ATTENDANCE_PERMISSIONS } from "../../shared/whatsapp-attendance-contract.js";
import { templateFields } from "../../shared/whatsapp-templates-contract.js";
import {
  MAX_RECEIVED_MEDIA_BYTES, fetchWhatsappMedia, markWhatsappRead, sendWhatsappMedia, sendWhatsappText, uploadWhatsappMedia,
} from "../src/services/whatsapp-cloud-messages.js";
import { loadAttendanceMedia } from "../src/services/whatsapp-attendance/attendance-media.js";
import { dispatchNotification } from "../src/services/notifications/dispatch-notification.js";
import { clearServerCredentials } from "./fixtures/server-credentials.js";

clearServerCredentials();
process.env.WHATSAPP_TOKEN_TEST = "fake-whatsapp-token";

const RUNTIME = { provider: "cloud_api", accessToken: "test-token", phoneNumberId: "100000000000001" };
const CITIZEN = "5511999990000";
const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const MESSAGE = "22222222-2222-4222-8222-222222222222";

function recorder(answers) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options, body: typeof options.body === "string" ? JSON.parse(options.body) : options.body });
    const answer = answers.shift();
    return { ok: answer.ok !== false, status: answer.status || 200, json: async () => answer.json, arrayBuffer: async () => answer.bytes };
  };
  return { calls, fetchImpl };
}

test("free text goes to the citizen's WhatsApp id without link previews and answers Meta's message id", async () => {
  const { calls, fetchImpl } = recorder([{ json: { messages: [{ id: "wamid.text" }] } }]);
  assert.deepEqual(await sendWhatsappText(RUNTIME, CITIZEN, "Olá", { fetchImpl }), { status: DeliveryStatus.SENT, wamid: "wamid.text" });
  assert.equal(calls[0].url, "https://graph.facebook.com/v21.0/100000000000001/messages");
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-token");
  assert.deepEqual(calls[0].body, { messaging_product: "whatsapp", recipient_type: "individual", to: CITIZEN, type: "text", text: { body: "Olá", preview_url: false } });
});

test("a refusal outside the service window is told apart, and nothing goes without a valid recipient or configuration", async () => {
  const { fetchImpl } = recorder([{ ok: false, status: 400, json: { error: { code: 131047, message: "provider detail" } } }]);
  const refused = await sendWhatsappText(RUNTIME, CITIZEN, "Olá", { fetchImpl });
  assert.equal(refused.windowClosed, true);
  assert.equal(refused.code, DeliveryCode.PROVIDER_REJECTED);
  assert.equal(JSON.stringify(refused).includes("provider detail"), false);
  const unused = recorder([]);
  assert.equal((await sendWhatsappText(RUNTIME, "abc", "Olá", { fetchImpl: unused.fetchImpl })).code, DeliveryCode.INVALID_RECIPIENT);
  assert.equal((await sendWhatsappText({ ...RUNTIME, accessToken: "" }, CITIZEN, "Olá", { fetchImpl: unused.fetchImpl })).code, DeliveryCode.NOT_CONFIGURED);
  assert.equal(unused.calls.length, 0);
});

test("a file is uploaded to Meta and sent by its Meta id; a document keeps its name", async () => {
  const { calls, fetchImpl } = recorder([{ json: { id: "media-1" } }, { json: { messages: [{ id: "wamid.file" }] } }]);
  const uploaded = await uploadWhatsappMedia(RUNTIME, { buffer: Buffer.from("%PDF-1.7"), mimeType: "application/pdf", filename: "termo.pdf" }, { fetchImpl });
  assert.deepEqual(uploaded, { status: DeliveryStatus.SENT, mediaId: "media-1" });
  assert.equal(calls[0].url, "https://graph.facebook.com/v21.0/100000000000001/media");
  assert.equal(calls[0].body.get("type"), "application/pdf");
  assert.equal(calls[0].body.get("file").name, "termo.pdf");
  const sent = await sendWhatsappMedia(RUNTIME, CITIZEN, { kind: "document", mediaId: "media-1", filename: "termo.pdf", caption: "Segue" }, { fetchImpl });
  assert.deepEqual(sent, { status: DeliveryStatus.SENT, wamid: "wamid.file" });
  assert.deepEqual(calls[1].body.document, { id: "media-1", caption: "Segue", filename: "termo.pdf" });
});

test("the read mark goes to Meta with the message id", async () => {
  const { calls, fetchImpl } = recorder([{ json: { success: true } }]);
  assert.equal(await markWhatsappRead(RUNTIME, "wamid.in", { fetchImpl }), true);
  assert.deepEqual(calls[0].body, { messaging_product: "whatsapp", status: "read", message_id: "wamid.in" });
});

test("a received file is downloaded from the address Meta gives, within the size limit", async () => {
  const ok = recorder([{ json: { url: "https://lookaside.example/file", mime_type: "image/jpeg", file_size: 3 } }, { bytes: new Uint8Array([1, 2, 3]).buffer }]);
  const file = await fetchWhatsappMedia(RUNTIME, "media-9", { fetchImpl: ok.fetchImpl });
  assert.deepEqual({ ...file, buffer: [...file.buffer] }, { ok: true, buffer: [1, 2, 3], mimeType: "image/jpeg" });
  assert.equal(ok.calls[1].options.headers.Authorization, "Bearer test-token");
  const large = recorder([{ json: { url: "https://lookaside.example/file", file_size: MAX_RECEIVED_MEDIA_BYTES + 1 } }]);
  assert.deepEqual(await fetchWhatsappMedia(RUNTIME, "media-9", { fetchImpl: large.fetchImpl }), { ok: false, tooLarge: true });
  assert.equal(large.calls.length, 1);
  const insecure = recorder([{ json: { url: "http://lookaside.example/file" } }]);
  assert.equal((await fetchWhatsappMedia(RUNTIME, "media-9", { fetchImpl: insecure.fetchImpl })).ok, false);
  assert.equal(insecure.calls.length, 1);
});

function mediaDatabase({ visible = true, mimeType = "image/jpeg", filename = "foto.jpg" } = {}) {
  return {
    async query(sql, values) {
      if (sql.includes("FROM whatsapp_messages m")) {
        return { rows: values[0] === MESSAGE && values[1] === MUNICIPALITY ? [{ id: MESSAGE, phone: CITIZEN, media_id: "media-9", mime_type: mimeType, filename }] : [] };
      }
      if (sql.includes("FROM whatsapp_attendances a")) return { rows: visible ? [{ "?column?": 1 }] : [] };
      if (sql.includes("FROM config")) return { rows: [{ value: { tokenVariable: "WHATSAPP_TOKEN_TEST", phoneNumberId: "100000000000001" } }] };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
}

const actor = { userId: "33333333-3333-4333-8333-333333333333", municipalityId: MUNICIPALITY, permissions: new Set(ATTENDANCE_PERMISSIONS), sectorIds: [], sectors: [], assignees: [] };

test("a received file opens in the page only when it is a safe type; anything else is downloaded as plain bytes", async () => {
  const fetchMedia = async (runtime, mediaId) => {
    assert.equal(runtime.accessToken, "fake-whatsapp-token");
    assert.equal(mediaId, "media-9");
    return { ok: true, buffer: Buffer.from("x"), mimeType: "image/jpeg" };
  };
  const image = await loadAttendanceMedia(actor, MESSAGE, { database: mediaDatabase(), fetchMedia });
  assert.deepEqual([image.contentType, image.disposition], ["image/jpeg", 'inline; filename="foto.jpg"']);
  const page = await loadAttendanceMedia(actor, MESSAGE, {
    database: mediaDatabase({ mimeType: "text/html", filename: "<script>.html" }),
    fetchMedia: async () => ({ ok: true, buffer: Buffer.from("<script>"), mimeType: "text/html" }),
  });
  assert.deepEqual([page.contentType, page.disposition], ["application/octet-stream", 'attachment; filename="script.html"']);
});

test("a file is served only to who sees an attendance of the contact, in the municipality of the operation", async () => {
  const fetchMedia = async () => assert.fail("Meta must not be asked");
  await assert.rejects(loadAttendanceMedia(actor, MESSAGE, { database: mediaDatabase({ visible: false }), fetchMedia }), { status: 404 });
  await assert.rejects(loadAttendanceMedia({ ...actor, municipalityId: "44444444-4444-4444-8444-444444444444" }, MESSAGE, { database: mediaDatabase(), fetchMedia }), { status: 404 });
  await assert.rejects(loadAttendanceMedia(actor, "not-an-id", { database: mediaDatabase(), fetchMedia }), { status: 404 });
  await assert.rejects(loadAttendanceMedia(actor, MESSAGE, { database: mediaDatabase(), fetchMedia: async () => ({ ok: false, tooLarge: true }) }), { status: 413 });
});

function noticeFixture(recordWhatsappNotice) {
  const event = NotificationEvent.SCHEDULE_CONFIRMED;
  const request = {
    municipality_id: MUNICIPALITY, protocol: "000123/2026", tutor_name: "Maria", schedule_date: "2026-11-20", schedule_location_name: "Unidade",
    workflow_data: { scheduleTime: "09:00", followUp: { enabled: true, phone: "48999999999" } },
  };
  const dependencies = {
    loadWhatsappConfig: async () => ({ tokenVariable: "WHATSAPP_TOKEN_TEST", phoneNumberId: "number" }),
    resolveTemplate: async () => ({ ok: true, template: { name: "castracao_agendamento_confirmado", language: "pt_BR", fields: templateFields(event), bodyText: "Olá {{1}}, protocolo {{5}}." } }),
    markTemplateStatus: async () => {},
    consumeQuota: async () => ({ allowed: true }),
    sendWhatsapp: async () => ({ status: DeliveryStatus.SENT, wamid: "wamid.notice" }),
    resolveEmailTemplate: async () => ({ ok: false, code: DeliveryCode.CHANNEL_DISABLED }),
    sendSms: async () => ({ status: DeliveryStatus.SKIPPED, code: DeliveryCode.CHANNEL_DISABLED }),
    recordWhatsappNotice,
  };
  return { event, request, dependencies };
}

test("a sent WhatsApp notice keeps the text the citizen received for the desk history", async () => {
  const kept = [];
  const f = noticeFixture(async (notice) => { kept.push(notice); });
  const results = await dispatchNotification({ event: f.event, request: f.request }, f.dependencies);
  assert.deepEqual(results, [{ event: f.event, channel: "whatsapp", status: DeliveryStatus.SENT }]);
  assert.deepEqual(kept, [{ municipalityId: MUNICIPALITY, phone: "48999999999", wamid: "wamid.notice", text: "Olá Maria, protocolo 000123/2026." }]);
});

test("a failure keeping the copy of a notice never changes the result of the notice", async () => {
  const f = noticeFixture(async () => { throw new Error("database unavailable"); });
  const results = await dispatchNotification({ event: f.event, request: f.request }, f.dependencies);
  assert.deepEqual(results, [{ event: f.event, channel: "whatsapp", status: DeliveryStatus.SENT }]);
});
