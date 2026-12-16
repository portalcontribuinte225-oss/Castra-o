import { pool } from "../../db/index.js";
import { findOpenAttendanceId, lockConversation, registerAttendanceMessage } from "../../repositories/whatsapp-attendances.js";
import { ensureConversation, recordSentNotice } from "../../repositories/whatsapp-messages.js";
import { toE164Brazil } from "../whatsapp.js";

// An automatic notice that Meta accepted is kept with the text the citizen received, so the desk shows it in the history. It joins
// the open attendance of the contact, if there is one, and never opens one.
export async function recordWhatsappNotice({ municipalityId, phone, wamid, text }, { database = pool } = {}) {
  const contact = toE164Brazil(phone);
  if (!municipalityId || !contact || !wamid) return;
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    await ensureConversation(client, municipalityId, contact);
    await lockConversation(client, municipalityId, contact);
    const attendanceId = await findOpenAttendanceId(client, municipalityId, contact);
    await recordSentNotice(client, { municipalityId, phone: contact, wamid, text, attendanceId });
    if (attendanceId) await registerAttendanceMessage(client, { municipalityId, attendanceId, occurredAt: null, unread: false });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
