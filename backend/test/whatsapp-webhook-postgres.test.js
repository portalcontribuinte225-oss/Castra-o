import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import pg from "pg";
import { runMigrations } from "../src/db/migrations.js";
import { enqueueWhatsappEvent } from "../src/repositories/whatsapp-events.js";
import { processNextWhatsappEvent } from "../src/services/whatsapp-webhook/worker.js";
import { CITIZEN, message, messageChange, PHONE_ID, postWebhook, receipt, serveWebhook, webhookBody } from "./fixtures/whatsapp-webhook.js";

const connectionString = process.env.WHATSAPP_WEBHOOK_TEST_DATABASE_URL;
const SECOND_PHONE_ID = "100000000000003";
const UNKNOWN_PHONE_ID = "100000000000004";
const TIME = 1749416383;
const FLOW_TOKEN = "test-session";

async function fixture(t) {
  const url = new URL(connectionString);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a local PostgreSQL test database");
  const schema = `whatsapp_webhook_test_${randomBytes(8).toString("hex")}`;
  const admin = new pg.Pool({ connectionString });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = new pg.Pool({ connectionString, options: `-c search_path=${schema}` });
  t.after(async () => {
    await db.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  });
  await runMigrations(db);
  const { rows: [first, second] } = await db.query("INSERT INTO municipalities (name) VALUES ('First'), ('Second') RETURNING id");
  await db.query(`INSERT INTO config (key, municipality_id, value)
    VALUES ('whatsapp', $1, jsonb_build_object('phoneNumberId', $3::text)),
           ('whatsapp', $2, jsonb_build_object('phoneNumberId', $4::text))`,
  [first.id, second.id, PHONE_ID, SECOND_PHONE_ID]);
  return { db, first: first.id, second: second.id };
}

test("PostgreSQL persists and processes Meta payloads once per message and per status", { skip: !connectionString }, async (t) => {
  const { db, first, second } = await fixture(t);
  // The data endpoint can be deployed separately. Its public contract supplies this token hash and request ID.
  await db.query("CREATE TABLE whatsapp_flow_sessions (token_hash TEXT PRIMARY KEY, municipality_id UUID, phone TEXT, request_id UUID)");
  const { rows: [request] } = await db.query("INSERT INTO requests (municipality_id, protocol) VALUES ($1, '2026-1') RETURNING id", [first]);
  await db.query("INSERT INTO whatsapp_flow_sessions VALUES ($1, $2, $3, $4)",
    [createHash("sha256").update(FLOW_TOKEN).digest("hex"), first, CITIZEN.slice(2), request.id]);

  const text = message("text", TIME, "text", { text: { body: "Minha solicitação" } });
  const image = message("image", TIME + 1, "image", { image: { id: "123", mime_type: "image/jpeg", sha256: "test" } });
  const document = message("document", TIME + 2, "document", { document: { id: "456", mime_type: "application/pdf", filename: "comprovante.pdf" } });
  const responseJson = JSON.stringify({ flow_token: FLOW_TOKEN, protocolo: "2026-1" });
  const interactive = { type: "nfm_reply", nfm_reply: { response_json: responseJson, body: "Sent", name: "flow" } };
  const flow = message("flow", TIME + 3, "interactive", { interactive });
  const location = message("location", TIME + 2, "location", { location: { latitude: -23.5, longitude: -46.6 } });
  const errors = [{ code: 131051, title: "Unsupported message type" }];
  const unsupported = message("unsupported", TIME, "unsupported", { errors });
  const failed = receipt("failed-send", "failed", TIME + 1, { errors: [{ code: 131026, title: "Message undeliverable" }] });
  const delivered = receipt("delivered-send", "delivered", TIME + 2);
  await db.query(`INSERT INTO whatsapp_conversations (municipality_id, phone) VALUES ($1, $2)`, [first, CITIZEN]);
  await db.query(`INSERT INTO whatsapp_messages (wamid, municipality_id, phone, direction, status, text_body)
    VALUES ($1, $2, $3, 'outbound', 'sent', 'Mensagem original')`, [delivered.id, first, CITIZEN]);

  const raw = webhookBody([
    messageChange({ contacts: [{ wa_id: "5511999990001", profile: { name: "Outra pessoa" } },
      { wa_id: CITIZEN, profile: { name: "Ana" } }], messages: [text, image, document, flow, location, unsupported], errors,
    statuses: [delivered, failed] }),
    messageChange({ messages: [message("unassociated", TIME + 99, "text")] }, UNKNOWN_PHONE_ID),
    { field: "account_update", value: { event: "ACCOUNT_RESTRICTION" } },
    { field: "phone_number_quality_update", value: { event: "FLAGGED" } },
    { field: "message_template_status_update", value: { event: "REJECTED" } },
  ], [{ id: "100000000000005", changes: [messageChange({
    messages: [message("other-municipality", TIME + 4, "interactive", { interactive })],
  }, SECOND_PHONE_ID)] }]);

  const warnings = [];
  const logger = { warn: (...args) => warnings.push(args), error: assert.fail };
  const url = await serveWebhook(t, db, logger);
  assert.equal((await postWebhook(url, raw)).status, 200);
  assert.equal((await postWebhook(url, raw)).status, 200);
  const waiting = await db.query("SELECT payload, processed_at FROM whatsapp_events");
  assert.equal(waiting.rows.length, 2);
  for (const event of waiting.rows) {
    assert.deepEqual(event.payload, raw);
    assert.equal(event.processed_at, null);
  }
  assert.deepEqual(await Promise.all([processNextWhatsappEvent(db, logger), processNextWhatsappEvent(db, logger)]), [true, true]);
  assert.equal(await processNextWhatsappEvent(db, logger), false);

  const events = await db.query("SELECT unassociated_changes, processed_at, error FROM whatsapp_events");
  assert.ok(events.rows.every((row) => row.processed_at && !row.error));
  assert.deepEqual(events.rows[0].unassociated_changes, [{ entryIndex: 0, changeIndex: 1 }]);
  assert.deepEqual([...new Set(warnings.map(([, alert]) => alert.field))].sort(), [
    "account_update", "message_template_status_update", "phone_number_quality_update",
  ]);
  const { rows } = await db.query("SELECT * FROM whatsapp_messages");
  const byId = Object.fromEntries(rows.map((row) => [row.wamid, row]));
  assert.equal(rows.length, 9);
  assert.equal(byId[text.id].text_body, text.text.body);
  assert.equal(byId[text.id].profile_name, "Ana");
  assert.equal(byId[text.id].phone, CITIZEN);
  assert.equal(byId[text.id].occurred_at.getTime(), TIME * 1000);
  assert.equal(byId[image.id].media_id, "123");
  assert.equal(byId[image.id].mime_type, "image/jpeg");
  assert.equal(byId[document.id].filename, "comprovante.pdf");
  assert.deepEqual(byId[location.id].content, location);
  assert.deepEqual(byId[unsupported.id].content.errors, errors);
  assert.equal(byId[flow.id].content.interactive.nfm_reply.response_json, responseJson);
  assert.equal(byId[flow.id].request_id, request.id);
  assert.equal(byId["wamid.other-municipality"].request_id, null);
  assert.equal(byId["wamid.other-municipality"].municipality_id, second);
  assert.equal(byId[delivered.id].status, "delivered");
  assert.equal(byId[delivered.id].text_body, "Mensagem original");
  assert.equal(byId[failed.id].status, "failed");
  const statuses = await db.query("SELECT status, content FROM whatsapp_message_statuses ORDER BY status");
  assert.deepEqual(statuses.rows, [{ status: "delivered", content: delivered }, { status: "failed", content: failed }]);

  await enqueueWhatsappEvent(db, webhookBody([messageChange({
    contacts: [{ wa_id: CITIZEN, profile: { name: "Nome antigo" } }],
    messages: [message("late", TIME - 20, "text")], statuses: [receipt("delivered-send", "sent", TIME - 30)],
  })]));
  assert.equal(await processNextWhatsappEvent(db, logger), true);
  const { rows: [conversation] } = await db.query("SELECT * FROM whatsapp_conversations WHERE municipality_id = $1", [first]);
  assert.equal(conversation.last_inbound_at.getTime(), (TIME + 3) * 1000);
  assert.equal(conversation.profile_name, "Ana");
  const { rows: [afterLateStatus] } = await db.query("SELECT status FROM whatsapp_messages WHERE wamid = $1", [delivered.id]);
  assert.equal(afterLateStatus.status, "delivered");
});

test("PostgreSQL rolls back partial processing and retries while preserving the raw event", { skip: !connectionString }, async (t) => {
  const { db } = await fixture(t);
  await db.query("ALTER TABLE whatsapp_messages ADD CONSTRAINT simulate_processing_failure CHECK (message_type <> 'unsupported')");
  const body = webhookBody([messageChange({ messages: [message("first", TIME, "text"), message("second", TIME, "unsupported")] })]);
  const errors = [];
  const logger = { error: (...args) => errors.push(args) };
  await enqueueWhatsappEvent(db, body);
  assert.equal(await processNextWhatsappEvent(db, logger), true);
  assert.equal(await processNextWhatsappEvent(db, logger), false);
  assert.equal(errors.length, 1);
  const { rows: [pending] } = await db.query("SELECT payload, error, processed_at FROM whatsapp_events");
  assert.deepEqual(pending.payload, body);
  assert.equal(pending.error, "23514");
  assert.equal(pending.processed_at, null);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_messages")).rowCount, 0);

  await db.query("ALTER TABLE whatsapp_messages DROP CONSTRAINT simulate_processing_failure");
  await db.query("UPDATE whatsapp_events SET next_attempt_at = NOW()");
  assert.equal(await processNextWhatsappEvent(db, logger), true);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_messages")).rowCount, 2);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_events WHERE processed_at IS NOT NULL AND error IS NULL")).rowCount, 1);
});
