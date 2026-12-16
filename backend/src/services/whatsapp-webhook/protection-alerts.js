import { ATTENDANCE_SETTINGS_CONFIG_KEY } from "../../../../shared/attendance-settings-contract.js";
import { FUNDAI_SLUG } from "../../../../shared/adoption-contract.js";
import { pool } from "../../db/index.js";
import { readConfigValue, updateConfigValue, updateConfigValueInTransaction } from "../../repositories/config-values.js";
import { protectionAccount } from "../../repositories/whatsapp-protection.js";
import { isFundaiAccount } from "../whatsapp-chat/pilot.js";
import { advisory, advisoryText, flowSignals } from "./protection-advisories.js";

const unsafeStatus = new Set(["PAUSED", "FLAGGED", "DISABLED", "REJECTED", "DELETED", "ARCHIVED", "PENDING_DELETION", "IN_APPEAL", "PENDING", "LIMIT_EXCEEDED"]);
const templateKey = (name, language) => name + "/" + String(language).replaceAll("-", "_").toLowerCase();
const active = (flag, now) => Boolean(flag?.blocked && (!flag.until || flag.until > now));

// The status, quality, ban and messaging restrictions have independent lifecycles.
// Never let an old webhook, a quality change or a calling restriction clear a different hold.
function signals(field, value, at) {
  if (!value || typeof value !== "object") return [];
  const event = value.event;
  if (field === "flows") return flowSignals(value);
  const notice = advisory(field, value);
  if (notice) return [notice];
  if (field === "account_update") {
    if (event === "DISABLED_UPDATE") {
      const state = value.ban_info?.waba_ban_state;
      if (["DISABLE", "SCHEDULE_FOR_DISABLE", "REINSTATE"].includes(state)) {
        return [["account", state, state !== "REINSTATE"]];
      }
    }
    if (event === "ACCOUNT_VIOLATION") return [["violation", event, true, at + 86_400_000]];
    if (event === "ACCOUNT_RESTRICTION" && Array.isArray(value.restriction_info)) {
      const holds = [];
      for (const [scope, type] of [["notices", "RESTRICTED_BIZ_INITIATED_MESSAGING"], ["replies", "RESTRICTED_CUSTOMER_INITIATED_MESSAGING"]]) {
        const limits = value.restriction_info.filter(item => item?.restriction_type === type);
        if (!limits.length) continue;
        const expires = limits.map(item => Number(item.expiration) * 1000);
        holds.push([scope, type, true, expires.every(n => n > 0 && Number.isSafeInteger(n)) ? Math.max(...expires) : null]);
      }
      return holds;
    }
  }
  const { message_template_name: name, message_template_language: lang, new_quality_score: score } = value ?? {};
  if (!/^[a-z0-9_]{1,512}$/.test(name || "") || !/^[a-zA-Z_-]{2,24}$/.test(lang || "")) return [];
  const key = templateKey(name, lang);
  if (["template_category_update", "template_correct_category_detection"].includes(field)) {
    // correct_category is a warning about a future change. new_category can
    // still be the OLD category, so never unblock on this field alone.
    const category = value.correct_category || value.new_category;
    if (!["MARKETING", "UTILITY", "AUTHENTICATION"].includes(category)) return [];
    return [["category/" + key, category, true]];
  }
  if (field === "message_template_status_update" && (unsafeStatus.has(event) || ["APPROVED", "REINSTATED"].includes(event))) {
    return [["status/" + key, event, unsafeStatus.has(event)]];
  }
  if (field === "message_template_quality_update" && ["RED", "YELLOW", "GREEN"].includes(score)) {
    return [["quality/" + key, score, score === "RED"]];
  }
  return [];
}

export async function processProtectionAlert(client, entry, change) {
  if (!isFundaiAccount(entry.id)) return;
  const at = Number(entry.time) * 1000;
  if (!Number.isSafeInteger(at) || at <= 0) return;
  const updates = signals(change.field, change.value, at);
  if (!updates.length) return;
  const account = await protectionAccount(client, FUNDAI_SLUG, entry.id);
  if (!account) return;
  const phoneId = change.value?.phone_number_id || change.value?.metadata?.phone_number_id;
  if (phoneId && String(phoneId) !== account.phone_id) return;
  await updateConfigValueInTransaction(client, ATTENDANCE_SETTINGS_CONFIG_KEY, account.id, current => {
    const flags = { ...current?.whatsappProtection };
    let changed = false;
    for (const [key, code, blocked, until] of updates) {
      const old = flags[key];
      if (old?.at > at || (old?.at === at && (old.blocked || !blocked))) continue;
      flags[key] = { at, code, blocked, until };
      changed = true;
    }
    if (changed) return { ...current, whatsappProtection: flags };
  });
  return true;
}

export function protectionStatus(flags = {}, now = Date.now()) {
  const held = key => active(flags[key], now);
  const disabled = flags.account?.code === "DISABLE";
  const templates = new Set();
  const warnings = new Set();
  let latest = 0;
  for (const [key, flag] of Object.entries(flags)) {
    if (key.includes("/") && held(key)) templates.add(key.slice(key.indexOf("/") + 1));
    const warning = advisoryText(key, flag, held(key));
    if (warning) warnings.add(warning);
    latest = Math.max(latest, flag.at);
  }
  return {
    noticesPaused: held("account") || held("notices") || held("violation"),
    repliesPaused: disabled || held("replies"),
    pausedTemplates: [...templates].sort(),
    lastSignalAt: latest || null,
    ...(warnings.size && { warnings: [...warnings] }),
  };
}

export async function currentProtectionStatus(municipalityId, database = pool) {
  const settings = await readConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, database);
  return protectionStatus(settings?.whatsappProtection);
}

export function paused(flags, template, reply = false) {
  const status = protectionStatus(flags);
  if (reply) return status.repliesPaused;
  return status.noticesPaused || Boolean(template && status.pausedTemplates.includes(templateKey(template.name, template.language)));
}

// Only a later catalog sync confirming the expected transactional category
// can clear a reclassification hold. This never clears status or quality holds.
export async function reconcileCategories(municipalityId, templates, started, database = pool) {
  await updateConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, current => {
    const flags = { ...current?.whatsappProtection };
    let changed = false;
    for (const template of templates) {
      const key = "category/" + templateKey(template.name, template.language);
      const flag = flags[key];
      if (!flag?.blocked || flag.at >= started || template.status !== "APPROVED" ||
          !["UTILITY", "AUTHENTICATION"].includes(template.category) || flag.code !== template.category) continue;
      flags[key] = { at: started, blocked: false, code: template.category };
      changed = true;
    }
    if (changed) return { ...current, whatsappProtection: flags };
  }, { database });
}
