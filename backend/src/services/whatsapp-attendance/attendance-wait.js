import { randomUUID } from "node:crypto";
import { AttendanceNotice as N, WaitAction } from "../../../../shared/attendance-automation-contract.js";
import { AttendanceStatus } from "../../../../shared/whatsapp-attendance-contract.js";
import { pool, withTransaction } from "../../db/index.js";
import { dueWaits, enqueueNotice, saveWait } from "../../repositories/attendance-automation.js";
import { findAttendance, lockConversation } from "../../repositories/whatsapp-attendances.js";
import { elapsedMs } from "../attendance-settings/attendance-clock.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { httpError } from "../http-error.js";
import { finishAttendance } from "./attendance-finish.js";

const CHECK_INTERVAL = 5 * 60_000;
const BATCH_SIZE = 100;

export function waitProgress(cycle, settings, now) {
  const { inactivity, messages } = settings;
  const elapsed = cycle.elapsed + (cycle.paused ? 0 : elapsedMs(new Date(cycle.checked), now, settings));
  const left = inactivity.minutes * 60_000 - elapsed;
  return {
    elapsed, left, expired: left <= 0,
    warn: !cycle.warned && messages[N.WARNING].enabled && left > 0 && left <= inactivity.warningMinutes * 60_000,
  };
}

function nextCheck(cycle, settings, now) {
  if (cycle.paused) return null;
  const { left } = waitProgress(cycle, settings, now);
  const lead = !cycle.warned && settings.messages[N.WARNING].enabled ? settings.inactivity.warningMinutes * 60_000 : 0;
  // An all-day closure may extend a wait. Advance in bounded steps even for very long configured periods.
  return new Date(now.getTime() + Math.min(86_400_000, Math.max(0, left - lead)));
}

export async function changeWait(client, row, can, action, cycleId, now = new Date()) {
  if (!can.reply) throw httpError(403, "Somente a pessoa responsável pode alterar a espera.");
  const settings = await loadSettings(row.municipality_id, client);
  const current = row.wait_cycle;
  if (action === WaitAction.START && row.status === AttendanceStatus.IN_PROGRESS && !current) {
    if (!settings.inactivity.enabled) throw httpError(409, "O encerramento automático está desligado.");
    const cycle = { id: randomUUID(), started: now, checked: now, elapsed: 0, paused: false, warned: false };
    return saveWait(client, row, cycle, nextCheck(cycle, settings, now));
  }
  if (!current || current.id !== cycleId || row.status !== AttendanceStatus.AWAITING) throw httpError(409, "O atendimento mudou. Atualize a conversa.");
  if (action === WaitAction.CANCEL) return saveWait(client, row, null, null);
  const pause = action === WaitAction.PAUSE;
  if ((pause && !settings.inactivity.allowPause) || (action !== WaitAction.RESUME && !pause) || current.paused === pause) {
    throw httpError(409, "Não é possível alterar a pausa agora.");
  }
  const { elapsed } = waitProgress(current, settings, now);
  const cycle = { ...current, paused: pause, checked: now, elapsed };
  return saveWait(client, row, cycle, nextCheck(cycle, settings, now));
}

// The inbound router takes the same two locks in the same order. A reply clears the cycle atomically.
export async function checkWait(client, candidate, now) {
  const { municipality_id: municipalityId, phone, id } = candidate;
  await lockConversation(client, municipalityId, phone);
  const row = await findAttendance(client, { municipalityId, id, forUpdate: true });
  const cycle = row?.wait_cycle;
  if (!cycle || cycle.paused || row.status !== AttendanceStatus.AWAITING || !row.next_wait_check || row.next_wait_check > now) return;
  const settings = await loadSettings(municipalityId, client);
  if (!settings.inactivity.enabled || !row.assignee_id || new Date(settings.inactivity.enabledSince) > new Date(cycle.started)) {
    return saveWait(client, row, null, null);
  }
  const { expired, warn, elapsed } = waitProgress(cycle, settings, now);
  const notice = (kind) => enqueueNotice(client, { municipalityId, phone, attendanceId: id, kind, occurrence: cycle.id });
  if (expired) {
    await finishAttendance(client, row, { now, reason: "Sem resposta do cidadão" });
    if (settings.messages[N.AUTO_CLOSE].enabled) await notice(N.AUTO_CLOSE);
    return;
  }
  if (warn) await notice(N.WARNING);
  const updated = { ...cycle, checked: now, elapsed, warned: cycle.warned || warn };
  await saveWait(client, row, updated, nextCheck(updated, settings, now));
}

export function startWaitWorker(database = pool) {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const candidates = await dueWaits(database, new Date(), BATCH_SIZE);
      for (const candidate of candidates) {
        try {
          await withTransaction((client) => checkWait(client, candidate, new Date()), database);
        } catch {
          console.error("[Attendance] Could not check a pending wait");
        }
      }
    } catch {
      console.error("[Attendance] Could not load pending waits");
    } finally {
      busy = false;
    }
  }
  void tick();
  setInterval(tick, CHECK_INTERVAL).unref();
}
