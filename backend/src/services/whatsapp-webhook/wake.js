import { isFundaiAccount } from "../whatsapp-chat/scope.js";

// Hints are local to the process. Postgres remains the queue and the periodic
// sweep picks up restarts, other instances, failed jobs and missed hints.
let wakeIncoming;
export function listenForMessages(wake) { wakeIncoming = wake; }

export function pilotMessage(raw) {
  try {
    const body = JSON.parse(raw.toString("utf8"));
    return body.entry.some(entry => isFundaiAccount(entry.id) &&
      entry.changes.some(change => change.field === "messages" && change.value?.messages?.length));
  } catch {
    return false;
  }
}

export function messageStored(raw) {
  if (wakeIncoming) setImmediate(() => {
    if (pilotMessage(raw)) wakeIncoming();
  });
}

// One drain per direction. A signal received during the last empty SELECT
// must cause one more pass, including when the SELECT was already in flight.
export function createDrain(run, onError) {
  let busy = false;
  let requested = false;
  return async function wake() {
    requested = true;
    if (busy) return;
    busy = true;
    try {
      do {
        requested = false;
        try { await run(); } catch (error) { onError(error); }
      } while (requested);
    } finally {
      busy = false;
    }
  };
}
