import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import express, { Router } from "express";
import { pool } from "../db/index.js";
import { enqueueWhatsappEvent } from "../repositories/whatsapp-events.js";
import { readServerCredential } from "../services/server-credentials.js";

const ACK_DEADLINE_MS = 750;
const hash = (value) => createHash("sha256").update(value).digest();

function validSignature(body, header, secret) {
  const signature = /^sha256=([a-f0-9]{64})$/i.exec(header ?? "");
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature[1], "hex"));
}

export function createWhatsappWebhookRouter({ database = pool, env = process.env, logger = console } = {}) {
  const router = Router();

  router.get("/", (req, res) => {
    const { "hub.mode": mode, "hub.verify_token": token, "hub.challenge": challenge } = req.query;
    const expected = readServerCredential("WHATSAPP_WEBHOOK_VERIFY_TOKEN", () => true, env).value;
    res.set("Cache-Control", "no-store");
    if (mode !== "subscribe" || typeof challenge !== "string" || typeof token !== "string"
      || !expected || !timingSafeEqual(hash(token), hash(expected))) {
      return res.status(403).end();
    }
    return res.status(200).type("text/plain").send(challenge);
  });

  router.post("/", express.raw({ type: () => true, limit: "3mb", inflate: false }), async (req, res) => {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const secret = readServerCredential("WHATSAPP_APP_SECRET", () => true, env).value;
    if (!validSignature(body, req.get("X-Hub-Signature-256"), secret)) {
      logger.warn("[WhatsApp webhook] Invalid signature");
      return res.status(401).end();
    }

    let timeout;
    try {
      const deadline = new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Webhook acknowledgement deadline exceeded")), ACK_DEADLINE_MS).unref();
      });
      await Promise.race([enqueueWhatsappEvent(database, body), deadline]);
      return res.status(200).end();
    } catch {
      logger.error("[WhatsApp webhook] Could not acknowledge event storage");
      return res.status(503).end();
    } finally {
      clearTimeout(timeout);
    }
  });

  router.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = [400, 413, 415].includes(error.status) ? error.status : 500;
    return res.status(status).end();
  });

  return router;
}
