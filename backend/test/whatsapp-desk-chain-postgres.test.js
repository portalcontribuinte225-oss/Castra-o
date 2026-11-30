import assert from "node:assert/strict";
import test from "node:test";
import { AttendanceStatus } from "../../shared/whatsapp-attendance-contract.js";
import { assignAttendance } from "../src/services/whatsapp-attendance/attendance-actions.js";
import { loadAttendanceActor } from "../src/services/whatsapp-attendance/attendance-access.js";
import { sendAttendanceText } from "../src/services/whatsapp-attendance/attendance-messages.js";
import { listAttendanceMessages, listDesk } from "../src/services/whatsapp-attendance/attendance-queries.js";
import { sendWhatsappText } from "../src/services/whatsapp-cloud-messages.js";
import { processNextWhatsappEvent } from "../src/services/whatsapp-webhook/worker.js";
import { whatsappTestDatabase } from "./fixtures/whatsapp-postgres.js";
import { clearServerCredentials } from "./fixtures/server-credentials.js";
import { CITIZEN, PHONE_ID, message, messageChange, postWebhook, receipt, serveWebhook, webhookBody } from "./fixtures/whatsapp-webhook.js";

clearServerCredentials();
const TOKEN = "fake-desk-chain-token";
process.env.WHATSAPP_TOKEN_DESK_CHAIN = TOKEN;

const connectionString = process.env.WHATSAPP_WEBHOOK_TEST_DATABASE_URL;
const MANAGER = "77777777-7777-4777-8777-777777777777";
const now = () => Math.floor(Date.now() / 1000);

// The whole path of the service desk, as in production without START: Meta's signed webhook over HTTP, the worker, the triage
// queue of the manager, the reply of the team through the Cloud API (the Meta answers here) and the delivery receipt.
test("a signed 'oi' reaches the manager's triage queue, the team's reply goes through the Cloud API and its delivery comes back",
  { skip: !connectionString }, async (t) => {
    const db = await whatsappTestDatabase(t, connectionString, "whatsapp_desk_chain_test");
    const { rows: [city] } = await db.query("INSERT INTO municipalities (name, slug) VALUES ('Cidade', 'cidade') RETURNING id");
    await db.query("INSERT INTO users (id, name, email, password, role, municipality_id) VALUES ($1, 'Gestora', 'manager@example.test', 'x', 'admin_municipal', $2)",
      [MANAGER, city.id]);
    await db.query("INSERT INTO config (key, municipality_id, value) VALUES ('whatsapp', $1, $2)", [city.id, JSON.stringify({
      phoneNumberId: PHONE_ID, wabaId: "100000000000002", tokenVariable: "WHATSAPP_TOKEN_DESK_CHAIN",
    })]);
    const logs = [];
    const logger = { info: (...args) => logs.push(args), warn: (...args) => logs.push(args), error: assert.fail };
    const url = await serveWebhook(t, db, logger);
    const deliver = async (value) => {
      assert.equal((await postWebhook(url, webhookBody([messageChange(value)]))).status, 200);
      while (await processNextWhatsappEvent(db, logger));
    };

    await deliver({ contacts: [{ wa_id: CITIZEN, profile: { name: "Ana" } }], messages: [message("oi", now(), "text", { text: { body: "oi" } })] });
    const actor = await loadAttendanceActor({ id: MANAGER, role: "admin_municipal", municipalityId: city.id }, city.id, { database: db });
    const desk = await listDesk(actor, {}, { database: db });
    assert.equal(desk.items.length, 1);
    const [card] = desk.items;
    assert.equal(card.status, AttendanceStatus.WAITING);
    assert.ok(card.protocol);

    await assignAttendance(actor, card.id, { database: db, confirm: async () => false });
    const requests = [];
    const fetchImpl = async (target, request) => {
      requests.push({ target, authorization: request.headers.Authorization, body: JSON.parse(request.body) });
      return Response.json({ messages: [{ id: "wamid.team-reply" }] });
    };
    const reply = await sendAttendanceText(actor, card.id, { text: "Olá, Ana! Como podemos ajudar?" }, {
      database: db, send: (runtime, phone, text) => sendWhatsappText(runtime, phone, text, { fetchImpl }),
    });
    assert.equal(reply.status, "sent");
    assert.equal(requests.length, 1);
    assert.ok(requests[0].target.endsWith(`/${PHONE_ID}/messages`));
    assert.equal(requests[0].authorization, `Bearer ${TOKEN}`);
    assert.deepEqual([requests[0].body.to, requests[0].body.text.body], [CITIZEN, "Olá, Ana! Como podemos ajudar?"]);

    await deliver({ statuses: [receipt("team-reply", "delivered", now())] });
    const { items } = await listAttendanceMessages(actor, card.id, {}, { database: db });
    assert.deepEqual(items.map(({ origin, text, status }) => [origin, text, status]), [
      ["citizen", "oi", null], ["agent", "Olá, Ana! Como podemos ajudar?", "delivered"],
    ]);
    for (const value of [CITIZEN, TOKEN, "Olá, Ana"]) assert.equal(JSON.stringify(logs).includes(value), false, "logs keep no personal data");
  });
