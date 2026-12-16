import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sendAdoptionInvitation } from "../src/services/adoption-invitations.js";
import { ADOPTION_VISIT_TEMPLATE_USE } from "../../shared/adoption-contract.js";
import { whatsappTestDatabase } from "./fixtures/whatsapp-postgres.js";
import { CITIZEN, PHONE_ID, messageChange } from "./fixtures/whatsapp-webhook.js";
import { processWhatsappEvent } from "../src/services/whatsapp-webhook/process-event.js";
import { processNextStartReply } from "../src/services/whatsapp-start/start-dispatch.js";
import { dispatchNotification } from "../src/services/notifications/dispatch-notification.js";
import { guardNotice, noticePreference, preferenceCommand } from "../src/services/whatsapp-chat/preferences.js";
import { currentProtectionStatus } from "../src/services/whatsapp-webhook/protection-alerts.js";
import { privatePayload } from "../src/services/whatsapp-webhook/privacy.js";
import { NotificationEvent as Event, DeliveryStatus, DeliveryCode } from "../../shared/notification-contract.js";
import { templateFields } from "../../shared/whatsapp-templates-contract.js";

const connection = process.env.WHATSAPP_WEBHOOK_TEST_DATABASE_URL;
const wabaId = "1128752859860519";
const config = { phoneNumberId: PHONE_ID, wabaId, tokenVariable: "WHATSAPP_TOKEN_LOCAL", start: {} };
const template = { name: "offline_test", language: "pt_BR" };
const short = CITIZEN.slice(0, 4) + CITIZEN.slice(5);
const packet = (changes, time, id = wabaId) => Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id, changes, time }] }));

test("FUNDAI understands explicit choices without matching names, questions or navigation", () => {
  for (const command of ["PARAR", " sair! ", "Stop", "cancelar notificações", "Não quero mais receber avisos."]) {
    assert.equal(preferenceCommand(command), false);
  }
  for (const command of ["MENU", "Cancelar", "Sim", "não", "Não quero parar de receber avisos"]) {
    assert.equal(preferenceCommand(command), null);
  }
  assert.equal(preferenceCommand("Receber avisos"), true);
});

async function setup(t) {
  const db = await whatsappTestDatabase(t, connection, "whatsapp_protection_test");
  const { rows: [pilot, other] } = await db.query("INSERT INTO municipalities(name,slug) VALUES ('Pilot','padrao'), ('Other','outro') RETURNING id");
  await db.query("INSERT INTO config(key,municipality_id,value) VALUES('whatsapp',$1,$2)", [pilot.id, JSON.stringify(config)]);
  const previous = process.env.WHATSAPP_TOKEN_LOCAL;
  process.env.WHATSAPP_TOKEN_LOCAL = "synthetic-local-token";
  t.after(() => {
    if (previous === undefined) delete process.env.WHATSAPP_TOKEN_LOCAL;
    else process.env.WHATSAPP_TOKEN_LOCAL = previous;
  });
  const input = { municipalityId: pilot.id, phone: CITIZEN, runtime: config, template, event: "test", identity: "first" };
  return { db, id: pilot.id, other: other.id, input };
}

test("PARAR blocks both schedule notices before quota, including aliases and stale opt-ins. MENU still works", { skip: !connection }, async t => {
  const { db, id, input } = await setup(t);
  let counter = 0;
  const now = Math.floor(Date.now() / 1000) - 100;
  async function command(body, offset, from = short, key = ++counter) {
    const msg = { from, id: "mock-" + key, timestamp: String(now + offset), type: "text", text: { body } };
    await processWhatsappEvent(db, packet([messageChange({ messages: [msg] })]));
    let reply;
    await processNextStartReply(db, { logger: { info() {}, warn() {} }, fetchImpl: async (_, options) => {
      reply = JSON.parse(options.body);
      return Response.json({ messages: [{ id: "wamid.out-" + key }] });
    } });
    return reply;
  }
  const request = { municipality_id: id, protocol: "000001/2026", schedule_date: "2026-12-22",
    schedule_location_name: "Test", workflow_data: { followUp: { enabled: true, phone: CITIZEN.slice(2) } } };
  let charged = 0;
  let sent = 0;
  const simulate = event => dispatchNotification({ event, request }, {
    database: db, loadWhatsappConfig: async () => config,
    resolveTemplate: async () => ({ ok: true, template: { ...template, fields: templateFields(event) } }),
    consumeQuota: async () => { charged++; return { allowed: true }; },
    sendWhatsapp: async () => { sent++; return { status: DeliveryStatus.SENT }; },
    sendSms: async () => ({ status: DeliveryStatus.SKIPPED, code: DeliveryCode.CHANNEL_DISABLED }),
  });
  assert.match((await command("PARAR", 1)).text.body, /cancelados/);
  assert.equal(await command("PARAR", 1, short, 1), undefined);
  assert.equal(await command("STOP", 2), undefined);
  assert.equal(await command("RECEBER AVISOS", 0, CITIZEN), undefined);
  assert.equal(await noticePreference(db, id, CITIZEN), false);
  for (const event of [Event.SCHEDULE_CONFIRMED, Event.SCHEDULE_REMINDER]) {
    assert.equal((await simulate(event))[0].code, DeliveryCode.WHATSAPP_OPT_OUT);
  }
  assert.equal((await guardNotice({ ...input, event: "adoption" }, db)).code, DeliveryCode.WHATSAPP_OPT_OUT);
  assert.deepEqual([charged, sent], [0, 0]);
  assert.ok((await command("MENU", 3)).interactive);
  assert.match((await command("RECEBER AVISOS", 4, CITIZEN)).text.body, /reativados/);
  assert.equal(await noticePreference(db, id, short), true);
  const attempts = await Promise.all(Array.from({ length: 6 }, () => simulate(Event.SCHEDULE_CONFIRMED)));
  assert.equal(attempts.filter(rows => rows[0].code === DeliveryCode.WHATSAPP_DUPLICATE).length, 5);
  assert.deepEqual([charged, sent], [1, 1]);
  request.workflow_data.followUp.enabled = false;
  assert.deepEqual(await simulate(Event.SCHEDULE_REMINDER), []);
  assert.match((await command("SAIR", 5)).text.body, /cancelados/);
});

test("a suppressed adoption invitation does not replace the previous valid link", { skip: !connection }, async t => {
  const { db, id, input } = await setup(t);
  const interest = randomUUID(), visitId = randomUUID();
  const { rows: [adoption] } = await db.query(
    "INSERT INTO adoptions(municipality_id,animal_name,selected_interest_id,interests) VALUES ($1,'Test',$2,$3) RETURNING id",
    [id, interest, JSON.stringify([{ id: interest, phone: CITIZEN.slice(2) }])],
  );
  await db.query(`INSERT INTO adoption_visits
    (id, municipality_id, adoption_id, interest_id, occurrence_key, visit_date, visit_time, visit_at, status, invitation_hash)
    VALUES ($1,$2,$3,$4,'example',CURRENT_DATE + 1,'10:00',NOW() + INTERVAL '1 day','pending','previous')`, [visitId, id, adoption.id, interest]);
  const { rows: [visit] } = await db.query("SELECT visit_date::text AS date FROM adoption_visits WHERE id=$1", [visitId]);
  await guardNotice({ ...input, event: ADOPTION_VISIT_TEMPLATE_USE, identity: [visitId, "Test", visit.date, "10:00", ""] }, db);
  await assert.rejects(sendAdoptionInvitation({ municipalityId: id, visitId, adoptionId: adoption.id }, db), /10 minutos/);
  assert.equal((await db.query("SELECT invitation_hash FROM adoption_visits WHERE id=$1", [visitId])).rows[0].invitation_hash, "previous");
});

test("FUNDAI limits bursts per number and leaves a different slug or account untouched", { skip: !connection }, async t => {
  const { db, input, other } = await setup(t);
  assert.equal((await guardNotice({ ...input, requireConsent: true }, db)).code, DeliveryCode.WHATSAPP_NO_CONSENT);
  for (let identity = 0; identity < 4; identity++) assert.equal(await guardNotice({ ...input, identity }, db), null);
  assert.equal((await guardNotice({ ...input, phone: short }, db)).code, DeliveryCode.RATE_LIMITED);
  assert.equal(await guardNotice({ ...input, municipalityId: other }, db), null);
  assert.equal(await guardNotice({ ...input, runtime: { wabaId: "other" } }, db), null);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_attendance_notices WHERE claimed_at IS NULL OR municipality_id=$1", [other])).rowCount, 0);
});

test("Meta holds are isolated by account, language, signal and time. Unrelated and stale signals cannot unlock", { skip: !connection }, async t => {
  const { db, id, input } = await setup(t);
  const now = Math.floor(Date.now() / 1000);
  const alert = (field, data, time = now, account) => processWhatsappEvent(db, packet([{ field, value: data }], time, account));
  const scope = { message_template_name: template.name, message_template_language: "pt-BR" };
  const status = "message_template_status_update";
  const rating = "message_template_quality_update";
  const account = "account_update";
  await alert(status, { ...scope, event: "PAUSED" }, now, "another");
  await alert(account, { event: "ACCOUNT_RESTRICTION", restriction_info: [{ restriction_type: "RESTRICTED_USER_INITIATED_CALLING" }] });
  assert.equal((await currentProtectionStatus(id, db)).lastSignalAt, null);
  await alert(status, { ...scope, event: "PAUSED" });
  await alert(status, { ...scope, event: "APPROVED" }, now - 10);
  await alert(rating, { ...scope, new_quality_score: "RED" });
  await alert(status, { ...scope, event: "APPROVED" }, now + 1);
  assert.equal((await guardNotice(input, db)).code, DeliveryCode.WHATSAPP_PAUSED);
  assert.equal(await guardNotice({ ...input, template: { ...template, language: "en" } }, db), null);
  await alert(rating, { ...scope, new_quality_score: "GREEN" }, now + 2);
  assert.deepEqual((await currentProtectionStatus(id, db)).pausedTemplates, []);
  await alert(status, { ...scope, event: "FLAGGED" }, now + 3);
  assert.equal((await currentProtectionStatus(id, db)).pausedTemplates.length, 1);
  await alert(status, { ...scope, event: "REINSTATED" }, now + 4);
  assert.deepEqual((await currentProtectionStatus(id, db)).pausedTemplates, []);
  const restrict = expiration => ({ event: "ACCOUNT_RESTRICTION", restriction_info: [{ restriction_type: "RESTRICTED_BIZ_INITIATED_MESSAGING", expiration }] });
  await alert(account, restrict(now + 600));
  assert.equal((await guardNotice(input, db)).code, DeliveryCode.WHATSAPP_PAUSED);
  assert.equal((await currentProtectionStatus(id, db)).repliesPaused, false);
  await alert(account, { event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "DISABLE" } });
  assert.equal((await currentProtectionStatus(id, db)).repliesPaused, true);
  await alert(account, { event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "REINSTATE" } }, now + 1);
  assert.equal((await currentProtectionStatus(id, db)).repliesPaused, false);
  assert.equal((await currentProtectionStatus(id, db)).noticesPaused, true);
});

test("privacy preserves routing and does not alter a second tenant's content", { skip: !connection }, async t => {
  const { db } = await setup(t);
  const msg = { from: CITIZEN, type: "text", text: { body: "CPF 000.000.000-00" } };
  const file = { from: CITIZEN, type: "document", document: { id: "synthetic", filename: "00000000000.pdf" } };
  const raw = packet([messageChange({ messages: [msg, file] }), messageChange({ messages: [msg] }, "other")]);
  const result = JSON.parse((await privatePayload(db, raw)).toString()).entry[0].changes;
  assert.equal(result[0].value.messages[0].from, CITIZEN);
  assert.equal(result[0].value.messages[0].text.body, "CPF [número ocultado]");
  assert.deepEqual(result[0].value.messages[1].document, { withheld: true });
  assert.deepEqual(result[1].value.messages[0], msg);
});
