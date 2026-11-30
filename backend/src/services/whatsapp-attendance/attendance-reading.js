import { pool } from "../../db/index.js";
import { findLastInboundWamid } from "../../repositories/whatsapp-messages.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { markWhatsappRead } from "../whatsapp-cloud-messages.js";

// Tells Meta the last message of the attendance was read. It runs after the action answered and never fails it: the read mark
// is a courtesy to the citizen.
export async function confirmReading({ municipalityId, attendanceId }, { database = pool, markRead = markWhatsappRead } = {}) {
  try {
    const wamid = await findLastInboundWamid(database, { attendanceId, municipalityId });
    if (!wamid) return false;
    const runtime = getRuntimeConfig(await getMunicipalityWhatsappConfig(municipalityId, database));
    return isWhatsappReady(runtime) ? await markRead(runtime, wamid) : false;
  } catch {
    return false;
  }
}
