import { createDrain, listenForMessages, pilotMessage } from "./wake.js";
import { pool } from "../../db/index.js";
import { completeWhatsappEvent, lockNextWhatsappEvent, retryWhatsappEvent } from "../../repositories/whatsapp-events.js";
import { processNextAttendanceNotice } from "../whatsapp-attendance/attendance-dispatch.js";
import { processWhatsappEvent } from "./process-event.js";
import { processNextStartReply, recoverInterruptedStartReplies } from "../whatsapp-start/start-dispatch.js";

export async function processNextWhatsappEvent(database = pool, logger = console, wakeReplies) {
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
    return true;
  }
  if (result.error) {
    logger.warn("[WhatsApp webhook] Event ignored", { eventId: event.id, reason: result.error });
    return true;
  }

  if (wakeReplies && Object.keys(result.counts.startActions || {}).length && pilotMessage(event.payload)) void wakeReplies();
  const unassociatedChanges = result.unassociatedChanges.length;
  const summary = JSON.stringify({ eventId: event.id, unassociatedChanges, ...result.counts });
  if (unassociatedChanges) {
    logger.warn("[WhatsApp webhook] Event processed with unassociated changes", summary);
  } else {
    logger.info?.("[WhatsApp webhook] Event processed", summary);
  }
  for (const field of result.alerts) {
    logger.warn("[WhatsApp webhook] Administrator alert", { eventId: event.id, field });
  }
  return true;
}

export function startWhatsappWebhookWorker() {
  let recover = true;
  const outgoing = createDrain(async () => {
    if (recover) {
      recover = false;
      await recoverInterruptedStartReplies();
    }
    for (let count = 0; count < 10; count += 1) {
      if (!await processNextStartReply()) break;
    }
  }, () => console.error("[WhatsApp START] Could not process the reply queue"));
  const notices = createDrain(async () => {
    for (let count = 0; count < 10; count += 1) {
      if (!await processNextAttendanceNotice()) break;
    }
  }, () => console.error("[WhatsApp] Could not process attendance notices"));
  const incoming = createDrain(async () => {
    for (let count = 0; count < 25; count += 1) {
      if (!await processNextWhatsappEvent(pool, console, outgoing)) break;
    }
  }, () => console.error("[WhatsApp webhook] Could not read the event queue"));
  function tick() {
    recover = true;
    void incoming();
    void outgoing();
    void notices();
  }
  listenForMessages(incoming);
  console.info("[WhatsApp webhook] Event worker started");
  tick();
  setInterval(tick, 2000).unref();
}
