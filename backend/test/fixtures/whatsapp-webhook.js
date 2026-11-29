import { once } from "node:events";
import { createHmac } from "node:crypto";
import express from "express";
import { createWhatsappWebhookRouter } from "../../src/routes/whatsapp-webhook.js";

export const PHONE_ID = "100000000000001";
export const CITIZEN = "5511999990000";
export const VERIFY_TOKEN = "test-verification-token-not-for-deployment";
export const APP_SECRET = "test-app-secret-not-for-deployment";

export async function serveWebhook(t, database, logger) {
  const app = express();
  app.use("/api/whatsapp/webhook", createWhatsappWebhookRouter({
    database, logger, env: { WHATSAPP_APP_SECRET: APP_SECRET, WHATSAPP_WEBHOOK_VERIFY_TOKEN: VERIFY_TOKEN },
  }));
  app.use(express.json());
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}/api/whatsapp/webhook`;
}

export function postWebhook(url, body, signedBody = body) {
  const signature = createHmac("sha256", APP_SECRET).update(signedBody).digest("hex");
  return fetch(url, {
    method: "POST", body,
    headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${signature}` },
  });
}

// Synthetic IDs and content using Meta's messages webhook payload structures:
// https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/
export function messageChange(value, phoneId = PHONE_ID) {
  return { field: "messages", value: {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "551140000000", phone_number_id: phoneId },
    ...value,
  } };
}

export function webhookBody(changes, extraEntries = []) {
  return Buffer.from(JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "100000000000002", changes }, ...extraEntries],
  }, null, 2));
}

export function message(id, timestamp, type, fields = {}, from = CITIZEN) {
  return { from, id: `wamid.${id}`, timestamp: String(timestamp), type, ...fields };
}

export function receipt(id, status, timestamp, fields = {}) {
  return { id: `wamid.${id}`, status, timestamp: String(timestamp), recipient_id: CITIZEN, ...fields };
}
