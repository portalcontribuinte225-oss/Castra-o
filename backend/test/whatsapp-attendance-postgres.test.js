import assert from "node:assert/strict";
import test from "node:test";
import { DeliveryCode, DeliveryStatus } from "../../shared/notification-contract.js";
import { DocumentSequence } from "../../shared/document-number-contract.js";
import { AttendanceCloseNoticeStatus, AttendancePermission as P, AttendanceStatus } from "../../shared/whatsapp-attendance-contract.js";
import { WaitAction, defaultInactivity } from "../../shared/attendance-automation-contract.js";
import { waitAttendance } from "../src/services/whatsapp-attendance/attendance-actions.js";
import { runMigrations } from "../src/db/migrations.js";
import { grantDefaultGroupAttendancePermissions } from "../src/db/default-group-attendance-permissions.js";
import { nextDocumentNumber } from "../src/repositories/document-numbers.js";
import { enqueueWhatsappEvent } from "../src/repositories/whatsapp-events.js";
import { saveWhatsappStatus } from "../src/repositories/whatsapp-messages.js";
import { processNextWhatsappEvent } from "../src/services/whatsapp-webhook/worker.js";
import { loadAttendanceActor } from "../src/services/whatsapp-attendance/attendance-access.js";
import { assignAttendance, closeAttendance, reopenAttendance, transferAttendance } from "../src/services/whatsapp-attendance/attendance-actions.js";
import { getAttendanceCard, getAttendanceDetails, listAttendanceMessages, listDesk } from "../src/services/whatsapp-attendance/attendance-queries.js";
import { retryAttendanceMessage, sendAttendanceText } from "../src/services/whatsapp-attendance/attendance-messages.js";
import { recordWhatsappNotice } from "../src/services/whatsapp-attendance/attendance-notices.js";
import { CITIZEN, PHONE_ID, message, messageChange, webhookBody } from "./fixtures/whatsapp-webhook.js";
import { whatsappTestDatabase } from "./fixtures/whatsapp-postgres.js";
import { clearServerCredentials } from "./fixtures/server-credentials.js";

clearServerCredentials();
process.env.WHATSAPP_TOKEN_TEST = "fake-whatsapp-token";

const connectionString = process.env.WHATSAPP_WEBHOOK_TEST_DATABASE_URL;
const SECOND_PHONE_ID = "100000000000003";
const ME = "33333333-3333-4333-8333-333333333333";
const COLLEAGUE = "44444444-4444-4444-8444-444444444444";
const NEIGHBOR = "55555555-5555-4555-8555-555555555555";
const AGENT_ITEMS = [P.ACCESS, P.ASSIGN, P.TRANSFER, P.CLOSE_REOPEN];
const logger = { error: assert.fail, warn: () => {} };
const now = () => Math.floor(Date.now() / 1000);

async function fixture(t) {
  const db = await whatsappTestDatabase(t, connectionString, "whatsapp_attendance_test");
  const { rows: [first, second] } = await db.query("INSERT INTO municipalities (name) VALUES ('First'), ('Second') RETURNING id");
  await db.query(`INSERT INTO users (id, name, email, password, role, municipality_id) VALUES
    ($1, 'Eu', 'me@example.test', 'x', 'analista', $4), ($2, 'Colega', 'colleague@example.test', 'x', 'analista', $4),
    ($3, 'Vizinho', 'neighbor@example.test', 'x', 'analista', $5)`, [ME, COLLEAGUE, NEIGHBOR, first.id, second.id]);
  const teams = (users) => ({ sectors: [{ id: "desk", name: "Balcão", color: "#1F7A5C" }], users });
  const groups = [{ id: "agents", name: "Agentes", active: true, allowedMenuItems: [], allowedConfigItems: [], allowedAttendanceItems: AGENT_ITEMS }];
  const insertConfig = (key, municipalityId, value) => db.query("INSERT INTO config (key, municipality_id, value) VALUES ($1, $2, $3)", [key, municipalityId, JSON.stringify(value)]);
  await insertConfig("whatsapp", first.id, { phoneNumberId: PHONE_ID, tokenVariable: "WHATSAPP_TOKEN_TEST" });
  await insertConfig("whatsapp", second.id, { phoneNumberId: SECOND_PHONE_ID });
  await insertConfig("castragestao:teams", first.id, teams([
    { id: ME, name: "Eu", sectorIds: ["desk"], permissionGroupId: "agents" }, { id: COLLEAGUE, name: "Colega", sectorIds: ["desk"], permissionGroupId: "agents" },
  ]));
  await insertConfig("permission_groups", first.id, groups);
  await insertConfig("castragestao:teams", second.id, teams([{ id: NEIGHBOR, name: "Vizinho", sectorIds: ["desk"], permissionGroupId: "agents" }]));
  await insertConfig("permission_groups", second.id, groups);
  const actor = (id, municipalityId = first.id) => loadAttendanceActor({ id, role: "analista", municipalityId }, municipalityId, { database: db });
  async function receive(messages, phoneId = PHONE_ID) {
    await enqueueWhatsappEvent(db, webhookBody([messageChange({ contacts: [{ wa_id: CITIZEN, profile: { name: "Ana" } }], messages }, phoneId)]));
    while (await processNextWhatsappEvent(db, logger));
  }
  const attendances = async () => (await db.query("SELECT * FROM whatsapp_attendances ORDER BY opened_at, protocol")).rows;
  // The read mark to Meta is replaced: no test reaches the network.
  const quiet = { database: db, confirm: async () => false };
  return { db, first: first.id, second: second.id, actor, receive, attendances, quiet };
}

test("a received message opens one attendance per contact in the triage queue, numbered in the municipality's single protocol sequence",
  { skip: !connectionString }, async (t) => {
    const { db, first, receive, attendances } = await fixture(t);
    const before = await nextDocumentNumber(db, { municipalityId: first, sequence: DocumentSequence.PROTOCOL });
    const time = now();
    const batch = [message("one", time, "text", { text: { body: "Oi" } }), message("two", time + 1, "text", { text: { body: "Preciso de ajuda" } })];
    await receive(batch);
    await receive(batch);
    const [opened] = await attendances();
    assert.equal((await attendances()).length, 1);
    assert.deepEqual([opened.status, opened.sector_id, opened.assignee_id, opened.unread_count], [AttendanceStatus.WAITING, null, null, 2]);
    const after = await nextDocumentNumber(db, { municipalityId: first, sequence: DocumentSequence.PROTOCOL });
    assert.deepEqual([parseInt(before, 10) + 1, parseInt(opened.protocol, 10) + 1], [parseInt(opened.protocol, 10), parseInt(after, 10)]);
    const { rows: linked } = await db.query("SELECT attendance_id, origin FROM whatsapp_messages ORDER BY occurred_at");
    assert.deepEqual(linked.map(({ attendance_id: id, origin }) => [id, origin]), [[opened.id, "citizen"], [opened.id, "citizen"]]);
    const { rows: events } = await db.query("SELECT action FROM whatsapp_attendance_events");
    assert.deepEqual(events, [{ action: "opened" }]);

    const interactive = { type: "nfm_reply", nfm_reply: { response_json: "{}", body: "Sent", name: "flow" } };
    await db.query("UPDATE whatsapp_attendances SET status = 'closed'");
    await receive([message("flow", time + 2, "interactive", { interactive }), message("like", time + 3, "reaction", { reaction: { emoji: "👍" } })]);
    assert.equal((await attendances()).length, 1, "a Flow answer or a reaction never opens an attendance");
  });

test("closing keeps the attendance; the next message opens a new one, and an old one reopens only with no other open",
  { skip: !connectionString }, async (t) => {
    const { db, actor, receive, attendances, quiet } = await fixture(t);
    const me = await actor(ME);
    await receive([message("first", now(), "text", { text: { body: "Oi" } })]);
    const [old] = await attendances();
    await assignAttendance(me, old.id, quiet);
    await closeAttendance(me, old.id, { database: db, notify: async () => ({ status: AttendanceCloseNoticeStatus.NOT_SENT }) });
    await receive([message("again", now() + 1, "text", { text: { body: "Voltei" } })]);
    const [closed, fresh] = await attendances();
    assert.deepEqual([closed.id, closed.status, closed.assignee_id], [old.id, AttendanceStatus.CLOSED, ME]);
    assert.notEqual(fresh.protocol, closed.protocol);
    assert.deepEqual([fresh.status, fresh.unread_count], [AttendanceStatus.WAITING, 1]);
    await assert.rejects(reopenAttendance(me, old.id, { database: db }), { status: 409 });
    await assignAttendance(me, fresh.id, quiet);
    await closeAttendance(me, fresh.id, { database: db, notify: async () => ({ status: AttendanceCloseNoticeStatus.NOT_SENT }) });
    await reopenAttendance(me, old.id, { database: db });
    const reopened = (await attendances()).find(({ id }) => id === old.id);
    assert.deepEqual([reopened.status, reopened.assignee_id, reopened.closed_at], [AttendanceStatus.WAITING, null, null]);
    const { rows: events } = await db.query("SELECT action FROM whatsapp_attendance_events WHERE attendance_id = $1 ORDER BY id", [old.id]);
    assert.deepEqual(events.map(({ action }) => action), ["opened", "assigned", "closed", "reopened"]);
    const history = await listAttendanceMessages(me, old.id, {}, { database: db });
    assert.deepEqual(history.items.map(({ text, attendance }) => [text, attendance.protocol]), [["Oi", old.protocol], ["Voltei", fresh.protocol]]);
  });

test("an inbound reply atomically ends only its own wait cycle and keeps the protocol", { skip: !connectionString }, async (t) => {
  const { db, first, actor, receive, attendances, quiet } = await fixture(t);
  await db.query("INSERT INTO config (key, municipality_id, value) VALUES ('attendance_settings', $1, $2)",
    [first, { inactivity: { ...defaultInactivity, enabled: true } }]);
  await receive([message("begin", now(), "text", { text: { body: "Oi" } })]);
  const [ticket] = await attendances();
  const me = await actor(ME);
  await assignAttendance(me, ticket.id, quiet);
  await waitAttendance(me, ticket.id, WaitAction.START, null, quiet);
  const [waiting] = await attendances();
  assert.equal(waiting.status, AttendanceStatus.AWAITING);
  await waitAttendance(me, ticket.id, WaitAction.PAUSE, waiting.wait_cycle.id, quiet);
  await receive([message("reply", now(), "text", { text: { body: "Voltei" } })]);
  const [current] = await attendances();
  assert.equal(current.status, AttendanceStatus.IN_PROGRESS);
  assert.equal(current.wait_cycle, null);
  assert.equal(current.assignee_id, ME);
  assert.equal(current.protocol, ticket.protocol);
  await assert.rejects(waitAttendance(me, ticket.id, WaitAction.RESUME, waiting.wait_cycle.id, quiet), { status: 409 });
});

test("two people taking the same attendance at once: one takes it, the other is told somebody else did", { skip: !connectionString }, async (t) => {
  const { db, actor, receive, attendances, quiet } = await fixture(t);
  await receive([message("race", now(), "text", { text: { body: "Oi" } })]);
  const [waiting] = await attendances();
  const agents = await Promise.all([actor(ME), actor(COLLEAGUE)]);
  for (const agent of agents) agent.permissions.add(P.VIEW_OTHERS);
  const results = await Promise.allSettled(agents.map((agent) => assignAttendance(agent, waiting.id, quiet)));
  assert.deepEqual(results.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
  assert.equal(results.find(({ status }) => status === "rejected").reason.status, 409);
  const { rows } = await db.query("SELECT COUNT(*)::int AS total FROM whatsapp_attendance_events WHERE action = 'assigned'");
  assert.equal(rows[0].total, 1);
});

test("taking an attendance from triage brings it to the first active sector of who took it; with none it has no sector, and a sector is kept",
  { skip: !connectionString }, async (t) => {
    const { db, first, actor, receive, attendances, quiet } = await fixture(t);
    const MANAGER = "66666666-6666-4666-8666-666666666666";
    const [SECOND, THIRD] = ["5511999990001", "5511999990002"];
    await db.query("INSERT INTO users (id, name, email, password, role, municipality_id) VALUES ($1, 'Gestora', 'manager@example.test', 'x', 'admin_municipal', $2)",
      [MANAGER, first]);
    await db.query("UPDATE config SET value = $2 WHERE key = 'castragestao:teams' AND municipality_id = $1", [first, JSON.stringify({
      sectors: [{ id: "desk", name: "Balcão", color: "#1F7A5C" }, { id: "old", name: "Antigo", color: null, active: false }],
      users: [
        { id: ME, name: "Eu", sectorIds: ["desk"], permissionGroupId: "agents" },
        { id: COLLEAGUE, name: "Colega", sectorIds: ["old", "desk"], permissionGroupId: "agents" },
      ],
    })]);
    const time = now();
    await receive([message("one", time, "text", { text: { body: "Oi" } }), message("two", time, "text", { text: { body: "Oi" } }, SECOND),
      message("three", time, "text", { text: { body: "Oi" } }, THIRD)]);
    const byPhone = Object.fromEntries((await attendances()).map((row) => [row.phone, row.id]));
    const colleague = await actor(COLLEAGUE);
    const manager = await loadAttendanceActor({ id: MANAGER, role: "admin_municipal", municipalityId: first }, first, { database: db });
    await assignAttendance(colleague, byPhone[CITIZEN], quiet);
    await assignAttendance(manager, byPhone[SECOND], quiet);
    await transferAttendance(colleague, byPhone[THIRD], { sectorId: "desk", assigneeId: null }, { database: db });
    await assignAttendance(manager, byPhone[THIRD], quiet);

    const places = Object.fromEntries((await attendances()).map((row) => [row.phone, [row.sector_id, row.assignee_id, row.status]]));
    assert.deepEqual(places, {
      [CITIZEN]: ["desk", COLLEAGUE, AttendanceStatus.IN_PROGRESS],
      [SECOND]: [null, MANAGER, AttendanceStatus.IN_PROGRESS],
      [THIRD]: ["desk", MANAGER, AttendanceStatus.IN_PROGRESS],
    }, "the inactive sector is skipped, nobody's sector stays empty, and a sector is kept");
    const { rows } = await db.query(`SELECT a.phone, e.from_sector_id, e.to_sector_id FROM whatsapp_attendance_events e
      JOIN whatsapp_attendances a ON a.id = e.attendance_id WHERE e.action = 'assigned' ORDER BY e.id`);
    assert.deepEqual(rows.map((row) => [row.phone, row.from_sector_id, row.to_sector_id]), [
      [CITIZEN, null, "desk"], [SECOND, null, null], [THIRD, "desk", "desk"],
    ]);
    const details = await getAttendanceDetails(colleague, byPhone[CITIZEN], { database: db });
    const assigned = details.events.find(({ action }) => action === "assigned");
    assert.deepEqual([assigned.fromSector, assigned.toSector?.name, details.sector?.name], [null, "Balcão", "Balcão"]);
  });

test("a transfer changes sector, person and situation, keeps who, when and why, and the attendance leaves the view of who lost it",
  { skip: !connectionString }, async (t) => {
    const { db, actor, receive, attendances, quiet } = await fixture(t);
    const me = await actor(ME);
    await receive([message("move", now(), "text", { text: { body: "Oi" } })]);
    const [attendance] = await attendances();
    await assignAttendance(me, attendance.id, quiet);
    await transferAttendance(me, attendance.id, { sectorId: "desk", assigneeId: COLLEAGUE, reason: "Agenda" }, { database: db });
    const [moved] = await attendances();
    assert.deepEqual([moved.status, moved.sector_id, moved.assignee_id], [AttendanceStatus.IN_PROGRESS, "desk", COLLEAGUE]);
    await assert.rejects(getAttendanceCard(me, attendance.id, { database: db }), { status: 404 });
    const colleague = await actor(COLLEAGUE);
    const details = await getAttendanceDetails(colleague, attendance.id, { database: db });
    assert.deepEqual(details.sector, { id: "desk", name: "Balcão", color: "#1F7A5C" });
    const transfer = details.events.find(({ action }) => action === "transferred");
    assert.deepEqual([transfer.actor, transfer.toAssignee, transfer.reason, transfer.toSector.name], ["Eu", "Colega", "Agenda", "Balcão"]);
    await assert.rejects(transferAttendance(colleague, attendance.id, { sectorId: "desk", assigneeId: NEIGHBOR }, { database: db }), { status: 400 });
    await transferAttendance(colleague, attendance.id, { sectorId: null, assigneeId: null }, { database: db });
    const [queued] = await attendances();
    assert.deepEqual([queued.status, queued.sector_id, queued.assignee_id], [AttendanceStatus.WAITING, null, null]);
  });

test("the queue, the details and the files stay in the municipality of the operation", { skip: !connectionString }, async (t) => {
  const { db, second, actor, receive, attendances, quiet } = await fixture(t);
  await receive([message("local", now(), "text", { text: { body: "Oi" } })]);
  const [attendance] = await attendances();
  const neighbor = await actor(NEIGHBOR, second);
  assert.deepEqual((await listDesk(neighbor, {}, { database: db })).items, []);
  await assert.rejects(getAttendanceDetails(neighbor, attendance.id, { database: db }), { status: 404 });
  await assert.rejects(assignAttendance(neighbor, attendance.id, quiet), { status: 404 });
  const desk = await listDesk(await actor(ME), { q: "ana" }, { database: db });
  assert.deepEqual(desk.items.map(({ id, contact, can }) => [id, contact.name, can.assign]), [[attendance.id, "Ana", true]]);
  assert.deepEqual(desk.counts.status, { waiting: 1, in_progress: 0, awaiting_citizen: 0, closed: 0 });
  assert.equal(desk.whatsappReady, true);
});

test("a message from the desk waits pending, keeps Meta's id and merges a status that arrived first; a failure may go again",
  { skip: !connectionString }, async (t) => {
    const { db, first, actor, receive, attendances, quiet } = await fixture(t);
    const me = await actor(ME);
    await receive([message("ask", now(), "text", { text: { body: "Oi" } })]);
    const [attendance] = await attendances();
    await assert.rejects(sendAttendanceText(me, attendance.id, { text: "Olá" }, { database: db }), { status: 409 });
    await assignAttendance(me, attendance.id, quiet);
    await saveWhatsappStatus(db, { wamid: "wamid.early", municipalityId: first, phone: CITIZEN, status: "delivered", occurredAt: new Date(), content: {} });
    const sent = await sendAttendanceText(me, attendance.id, { text: "  Olá, Ana  " }, {
      database: db, send: async (_runtime, phone, text) => { assert.deepEqual([phone, text], [CITIZEN, "Olá, Ana"]); return { status: DeliveryStatus.SENT, wamid: "wamid.early" }; },
    });
    assert.deepEqual([sent.text, sent.status, sent.sender.name, sent.origin], ["Olá, Ana", "delivered", "Eu", "agent"]);
    const { rows } = await db.query("SELECT COUNT(*)::int AS total FROM whatsapp_messages WHERE wamid = 'wamid.early'");
    assert.equal(rows[0].total, 1);

    const failed = await sendAttendanceText(me, attendance.id, { text: "Segunda" }, {
      database: db, send: async () => ({ status: DeliveryStatus.FAILED, code: DeliveryCode.TIMEOUT }),
    });
    assert.deepEqual([failed.status, failed.retryable], ["failed", true]);
    const retried = await retryAttendanceMessage(me, attendance.id, failed.id, { database: db, send: async () => ({ status: DeliveryStatus.SENT, wamid: "wamid.retry" }) });
    assert.deepEqual([retried.id, retried.status], [failed.id, "sent"]);
    await assert.rejects(retryAttendanceMessage(me, attendance.id, failed.id, { database: db }), { status: 409 });

    await recordWhatsappNotice({ municipalityId: first, phone: CITIZEN.slice(2), wamid: "wamid.notice", text: "Seu agendamento foi confirmado." }, { database: db });
    const { rows: [notice] } = await db.query("SELECT origin, text_body, attendance_id FROM whatsapp_messages WHERE wamid = 'wamid.notice'");
    assert.deepEqual(notice, { origin: "notification", text_body: "Seu agendamento foi confirmado.", attendance_id: attendance.id });

    await db.query("UPDATE whatsapp_conversations SET last_inbound_at = NOW() - INTERVAL '25 hours'");
    await assert.rejects(sendAttendanceText(me, attendance.id, { text: "Fora da janela" }, { database: db, send: assert.fail }), { status: 409, message: /janela/ });
  });

test("the boot is repeatable, the message id is the key, and the default group gains the desk permissions only once",
  { skip: !connectionString }, async (t) => {
    const { db, first } = await fixture(t);
    await db.query("UPDATE config SET value = $2 WHERE key = 'permission_groups' AND municipality_id = $1",
      [first, JSON.stringify([{ id: "grupo_acesso_total", name: "Acesso total" }, { id: "agents", name: "Agentes", allowedAttendanceItems: [] }])]);
    await runMigrations(db);
    const read = async () => (await db.query("SELECT value FROM config WHERE key = 'permission_groups' AND municipality_id = $1", [first])).rows[0].value;
    const [full, agents] = await read();
    assert.equal(full.allowedAttendanceItems.length, Object.keys(P).length);
    assert.deepEqual(agents.allowedAttendanceItems, []);
    await db.query("UPDATE config SET value = jsonb_set(value, '{0,allowedAttendanceItems}', '[]') WHERE key = 'permission_groups' AND municipality_id = $1", [first]);
    await grantDefaultGroupAttendancePermissions(db);
    assert.deepEqual((await read())[0].allowedAttendanceItems, []);
    const { rows: [key] } = await db.query(`SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
      WHERE i.indrelid = 'whatsapp_messages'::regclass AND i.indisprimary`);
    assert.equal(key.attname, "id");
    const { rows: columns } = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'whatsapp_conversations' AND table_schema = current_schema()");
    assert.equal(columns.some(({ column_name: name }) => name === "attendance_status"), false);
  });
