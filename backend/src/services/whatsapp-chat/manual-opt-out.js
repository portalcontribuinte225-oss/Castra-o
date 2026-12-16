import { isMobilePhone, onlyPhoneDigits } from "../../../../shared/phone-contract.js";
import { pool, withTransaction } from "../../db/index.js";
import { ensureConversation } from "../../repositories/whatsapp-messages.js";
import { getStartSender } from "../../repositories/whatsapp-start-replies.js";
import { lockPreference, savePreference } from "../../repositories/whatsapp-protection.js";
import { AUDIT_ACTIONS, logAudit } from "../audit.js";
import { httpError } from "../http-error.js";
import { isFundai } from "./pilot.js";
import { noticePhones } from "./preferences.js";

// Staff can record a request received in person or by email. Only the citizen
// can opt back in. Do not send a confirmation to an unsubscribed phone.
export function recordOptOut(municipalityId, input, { database = pool, audit } = {}) {
  return withTransaction(async client => {
    const sender = await getStartSender(client, municipalityId);
    if (!sender?.active || !isFundai(sender.slug, sender.value?.wabaId)) {
      throw httpError(403, "Opção indisponível neste ambiente.");
    }
    const digits = onlyPhoneDigits(input);
    const local = digits.length === 13 && digits.startsWith("55") ? digits.slice(2) : digits;
    if (typeof input !== "string" || !/^[+() \d-]{11,22}$/.test(input) || !isMobilePhone(local)) {
      throw httpError(400, "Informe o celular com DDD e o nono dígito.");
    }
    const phone = "55" + local;
    const phones = noticePhones(phone);
    await lockPreference(client, municipalityId, phones);
    await ensureConversation(client, municipalityId, phone);
    await savePreference(client, municipalityId, phones, new Date(), false);
    if (audit) await logAudit(client, {
      ...audit, municipalityId, action: AUDIT_ACTIONS.WHATSAPP_NOTICE_OPT_OUT,
      entityType: "whatsapp_conversation", changes: { lastFour: local.slice(-4) },
    });
    return { cancelled: true };
  }, database);
}
