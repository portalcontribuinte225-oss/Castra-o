import { pool } from "../../db/index.js";
import { completeWhatsappEvent, lockNextWhatsappEvent, retryWhatsappEvent } from "../../repositories/whatsapp-events.js";
import { processWhatsappEvent } from "./process-event.js";

export async function processNextWhatsappEvent(database = pool, logger = console) {
  const client = await database.connect();
  let event;
  let result;
  let failure;
  try {
    await client.query("BEGIN");
    event = await lockNextWhatsappEvent(client);
    if (event) {
      await client.query("SAVEPOINT whatsapp_event_processing");
      try {
        result = await processWhatsappEvent(client, event.payload);
        await completeWhatsappEvent(client, event.id, result);
      } catch (error) {
        failure = /^[A-Z0-9]{5}$/.test(error?.code ?? "") ? error.code : "processing_failed";
        await client.query("ROLLBACK TO SAVEPOINT whatsapp_event_processing");
        await retryWhatsappEvent(client, event.id, failure);
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  if (!event) return false;
  if (failure) {
    logger.error("[WhatsApp webhook] Event processing will retry", { eventId: event.id, error: failure });
  } else {
    for (const field of result.alerts ?? []) {
      logger.warn("[WhatsApp webhook] Administrator alert", { eventId: event.id, field });
    }
  }
  return true;
}

export function startWhatsappWebhookWorker() {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      for (let count = 0; count < 25; count += 1) {
        if (!await processNextWhatsappEvent()) break;
      }
    } catch {
      console.error("[WhatsApp webhook] Could not read the event queue");
    } finally {
      running = false;
    }
  }
  void tick();
  setInterval(tick, 2000).unref();
}
