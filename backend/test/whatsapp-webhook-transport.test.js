import assert from "node:assert/strict";
import test from "node:test";
import { postWebhook, serveWebhook, VERIFY_TOKEN } from "./fixtures/whatsapp-webhook.js";

test("GET returns the exact challenge as plain text only for the configured token", async (t) => {
  const url = await serveWebhook(t, {});
  const challenge = "000123+<&>";
  const params = new URLSearchParams({ "hub.mode": "subscribe", "hub.challenge": challenge, "hub.verify_token": VERIFY_TOKEN });
  const valid = await fetch(`${url}?${params}`);
  assert.equal(valid.status, 200);
  assert.match(valid.headers.get("content-type"), /^text\/plain\b/);
  assert.equal(await valid.text(), challenge);

  params.set("hub.verify_token", "incorrect");
  assert.equal((await fetch(`${url}?${params}`)).status, 403);
  params.set("hub.verify_token", VERIFY_TOKEN);
  params.set("hub.mode", "unsubscribe");
  assert.equal((await fetch(`${url}?${params}`)).status, 403);
});

test("POST checks the signature on the original bytes and persists before acknowledgement", async (t) => {
  const payload = Buffer.from('{\r\n  "text": "Olá!"\r\n}\n');
  const stored = [];
  const warnings = [];
  const info = [];
  const database = { async query(sql, params) {
    assert.match(sql, /^INSERT INTO whatsapp_events\b/);
    stored.push(params[0]);
    return { rows: [{ id: "12" }] };
  } };
  const url = await serveWebhook(t, database, { warn: (...args) => warnings.push(args), info: (...args) => info.push(args) });

  assert.equal((await postWebhook(url, payload, Buffer.from('{"text":"Olá!"}'))).status, 401);
  assert.equal((await fetch(url, { method: "POST", body: payload })).status, 401);
  assert.equal(stored.length, 0);
  assert.equal(warnings.length, 2);
  assert.deepEqual(warnings.map(([, entry]) => entry.reason), ["invalid_signature", "missing_signature"]);
  assert.doesNotMatch(JSON.stringify(warnings), /Olá/);

  assert.equal((await postWebhook(url, payload)).status, 200);
  assert.deepEqual(stored, [payload]);
  assert.deepEqual(info, [["[WhatsApp webhook] Event queued", { eventId: "12" }]]);
});

test("POST returns a retryable error when storage fails or misses the acknowledgement deadline", async (t) => {
  const payload = Buffer.from("{}");
  const errors = [];
  const logger = { error: (...args) => errors.push(args) };
  let fail = true;
  const database = { async query() {
    if (fail) throw new Error("database unavailable");
    return new Promise(() => {});
  } };
  const url = await serveWebhook(t, database, logger);
  assert.equal((await postWebhook(url, payload)).status, 503);
  fail = false;
  assert.equal((await postWebhook(url, payload)).status, 503);
  assert.deepEqual(errors.map(([, entry]) => entry.reason), ["storage_failed", "storage_timeout"]);
});
