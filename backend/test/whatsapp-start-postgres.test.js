import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { AttendanceMenuFixedOption as Option, DEFAULT_ATTENDANCE_MENU } from "../../shared/attendance-settings-contract.js";
import { AttendanceStatus } from "../../shared/whatsapp-attendance-contract.js";
import { START_MENU_REPLY, WhatsappStartNotice as Notice, WhatsappStartReplyState as State } from "../../shared/whatsapp-start-contract.js";
import { enqueueWhatsappEvent } from "../src/repositories/whatsapp-events.js";
import { processNextStartReply, recoverInterruptedStartReplies } from "../src/services/whatsapp-start/start-dispatch.js";
import { AttendanceNotice as N, noticeCatalog } from "../../shared/attendance-automation-contract.js";
import { FLOW_UNAVAILABLE_TEXT } from "../src/services/whatsapp-start/start-message.js";
import { flowSessionPhone, hashFlowToken } from "../src/services/whatsapp-flow/flow-session.js";
import { processNextWhatsappEvent } from "../src/services/whatsapp-webhook/worker.js";
import { whatsappTestDatabase } from "./fixtures/whatsapp-postgres.js";
import { CITIZEN, PHONE_ID, message, messageChange, receipt, webhookBody } from "./fixtures/whatsapp-webhook.js";

const connectionString = process.env.WHATSAPP_WEBHOOK_TEST_DATABASE_URL;
const FLOW_ID = "1521121836500000";
const SECOND_PHONE_ID = "100000000000003";
const OTHER_CITIZEN = "5511999990001";
const SECRET = "synthetic-start-token";
const PUBLIC_URL = "https://protecao.example.test";
const options = { skip: !connectionString };
const now = () => Math.floor(Date.now() / 1000);
const greeting = (id, phone = CITIZEN) => message(id, now(), "text", { text: { body: "Private greeting" } }, phone);
const choose = (id, contextId, selection, phone = CITIZEN) => message(id, now(), "interactive", {
  context: { id: contextId }, interactive: { type: "list_reply", list_reply: { id: selection } },
}, phone);

async function fixture(t) {
  const db = await whatsappTestDatabase(t, connectionString, "whatsapp_start_test");
  const { rows: [first, second] } = await db.query(
    "INSERT INTO municipalities (name, slug) VALUES ('First', 'first'), ('Second', 'second') RETURNING id",
  );
  for (const [municipalityId, phoneNumberId] of [[first.id, PHONE_ID], [second.id, SECOND_PHONE_ID]]) {
    const value = { phoneNumberId, wabaId: "100000000000010", tokenVariable: "WHATSAPP_TOKEN_FAKE", start: { flowId: FLOW_ID } };
    await db.query("INSERT INTO config (key, municipality_id, value) VALUES ('whatsapp', $1, $2)", [municipalityId, JSON.stringify(value)]);
  }
  const env = { WHATSAPP_TOKEN_FAKE: SECRET, APP_PUBLIC_URL: PUBLIC_URL };
  const logs = [];
  const sent = [];
  const logger = { info: (...args) => logs.push(args), warn: (...args) => logs.push(args), error: assert.fail };
  const enqueue = (value, phoneId = PHONE_ID) => enqueueWhatsappEvent(db, webhookBody([messageChange(value, phoneId)]));
  const process = () => processNextWhatsappEvent(db, logger);
  const receive = async (messages, phoneId = PHONE_ID) => { await enqueue({ messages }, phoneId); await process(); };
  const send = (answer = ({ id }) => Response.json({ messages: [{ id }] })) => processNextStartReply(db, {
    logger, env, async fetchImpl(url, request) {
      const result = { url, id: `wamid.outbound-${sent.length + 1}`, payload: JSON.parse(request.body) };
      sent.push(result);
      assert.equal(request.headers.Authorization, `Bearer ${SECRET}`);
      return answer(result);
    },
  });
  const replies = async () => (await db.query("SELECT * FROM whatsapp_start_replies ORDER BY id")).rows;
  const attendances = async () => (await db.query("SELECT * FROM whatsapp_attendances ORDER BY opened_at")).rows;
  return { db, first: first.id, second: second.id, receive, process, enqueue, send, sent, replies, attendances, logs, logger };
}

test("concurrent greetings queue one menu and early delivery receipts attach to its outgoing message", options, async (t) => {
  const { db, first, enqueue, process, send, sent, replies, attendances, logs } = await fixture(t);
  const original = greeting("one");
  await Promise.all([enqueue({ messages: [original] }), enqueue({ messages: [greeting("two"), original] })]);
  await Promise.all([process(), process()]);
  assert.deepEqual((await replies()).map(({ kind, state }) => [kind, state]), [[START_MENU_REPLY, State.PENDING]]);
  assert.deepEqual(await attendances(), []);

  const accept = async ({ id }) => {
    const status = receipt(id.replace("wamid.", ""), "delivered", now());
    await enqueue({ statuses: [status] });
    await process();
    return Response.json({ messages: [{ id }] });
  };
  await Promise.all([send(accept), send(accept)]);
  assert.equal(sent.length, 1);
  const { interactive } = sent[0].payload;
  assert.equal(interactive.type, "list");
  const greetingText = "Olá! Aqui é a Proteção Animal de First. Como podemos ajudar? Escolha uma opção em Ver serviços.";
  assert.deepEqual([interactive.body.text, interactive.action.button], [greetingText, "Ver serviços"]);
  assert.deepEqual(interactive.action.sections[0].rows, DEFAULT_ATTENDANCE_MENU.map(({ id, name }) => ({ id, title: name })));
  const { rows } = await db.query("SELECT municipality_id, status, text_body FROM whatsapp_messages WHERE wamid = $1", [sent[0].id]);
  assert.deepEqual(rows, [{ municipality_id: first, status: "delivered", text_body: greetingText }]);
  assert.equal((await replies())[0].state, State.SENT);
  for (const value of [CITIZEN, SECRET, "Private greeting"]) assert.equal(JSON.stringify(logs).includes(value), false);
});

test("only a current selection opens one triage ticket, confirmed inside it, and the next contact after closing returns to START", options, async (t) => {
  const { db, receive, process, enqueue, send, sent, replies, attendances } = await fixture(t);
  await receive([greeting("one")]);
  await send();
  const menu = sent[0].id;
  await receive([choose("stale", "wamid.stale", Option.ATTENDANT), choose("another", menu, Option.ATTENDANT, OTHER_CITIZEN)]);
  await receive([choose("other-municipality", menu, Option.ATTENDANT)], SECOND_PHONE_ID);
  assert.deepEqual(await attendances(), []);
  await Promise.all([
    enqueue({ messages: [choose("click-one", menu, Option.ATTENDANT)] }),
    enqueue({ messages: [choose("click-two", menu, Option.ATTENDANT)] }),
  ]);
  await Promise.all([process(), process()]);
  await receive([greeting("human-open")]);
  const [ticket] = await attendances();
  assert.equal((await attendances()).length, 1);
  assert.deepEqual([ticket.status, ticket.sector_id, ticket.tags], [AttendanceStatus.WAITING, null, ["Falar com atendente"]]);
  assert.ok(ticket.protocol);
  assert.deepEqual((await replies()).map(({ kind }) => kind), [START_MENU_REPLY, Notice.ATTENDANT_CONFIRMATION]);
  await send();
  assert.equal(sent.at(-1).payload.text.body, noticeCatalog[N.QUEUE].text);
  const { rows: [confirmation] } = await db.query(
    "SELECT origin, status, attendance_id FROM whatsapp_messages WHERE text_body = $1", [noticeCatalog[N.QUEUE].text],
  );
  assert.deepEqual(confirmation, { origin: "system", status: "sent", attendance_id: ticket.id });
  assert.equal(await send(), false);
  await db.query("UPDATE whatsapp_attendances SET status = $1, closed_at = NOW() WHERE id = $2", [AttendanceStatus.CLOSED, ticket.id]);
  await receive([greeting("after-close")]);
  await send();
  assert.equal((await attendances()).length, 1);
  assert.equal(sent.length, 3);
  assert.equal(sent.at(-1).payload.interactive.type, "list");
});

test("writing instead of choosing gets the menu again, and only the newest menu takes a choice", options, async (t) => {
  const { receive, send, sent, replies, attendances } = await fixture(t);
  await receive([greeting("first-menu")]);
  await receive([greeting("while-on-its-way")]);
  assert.equal((await replies()).length, 1, "a menu still on its way is enough");
  await send();
  const oldMenu = sent[0].id;
  await receive([greeting("instead-of-choosing")]);
  await send();
  assert.equal(sent.length, 2);
  assert.equal(sent[1].payload.interactive.type, "list");
  await receive([choose("old-choice", oldMenu, Option.ATTENDANT)]);
  assert.deepEqual(await attendances(), []);
  assert.equal(await send(), false);
  await receive([choose("new-choice", sent[1].id, "castration")]);
  await send();
  assert.equal(sent.at(-1).payload.text.body, noticeCatalog[N.QUEUE].text);
  assert.deepEqual((await replies()).map(({ kind, consumed_at: consumed }) => [kind, Boolean(consumed)]), [
    [START_MENU_REPLY, true], [START_MENU_REPLY, true], [Notice.ATTENDANT_CONFIRMATION, false],
  ]);
});

test("an option removed after the menu went out gets the current menu instead of an attendance", options, async (t) => {
  const { receive, send, sent, replies, attendances } = await fixture(t);
  await receive([greeting("menu-before-change")]);
  await send();
  await receive([choose("removed-option", sent[0].id, "an-option-that-left")]);
  assert.deepEqual(await attendances(), []);
  await send();
  assert.equal(sent.at(-1).payload.interactive.type, "list");
  assert.deepEqual((await replies()).map(({ kind, consumed_at: consumed }) => [kind, Boolean(consumed)]), [
    [START_MENU_REPLY, true], [START_MENU_REPLY, false],
  ]);
});

test("an inactive municipality only tells the contact, at most once a day, that the service is unavailable", options, async (t) => {
  const { db, first, receive, send, sent, replies, attendances } = await fixture(t);
  await db.query("UPDATE municipalities SET active = FALSE WHERE id = $1", [first]);
  await receive([greeting("inactive-one"), greeting("inactive-two")]);
  assert.deepEqual((await replies()).map(({ kind }) => kind), [Notice.SERVICE_UNAVAILABLE]);
  await send();
  assert.equal(sent[0].payload.text.body, noticeCatalog[N.UNAVAILABLE].text);
  await receive([greeting("same-day")]);
  assert.equal(await send(), false);
  assert.deepEqual(await attendances(), []);

  await db.query("UPDATE whatsapp_start_replies SET created_at = created_at - INTERVAL '25 hours'");
  await receive([greeting("next-day")]);
  await send();
  assert.equal(sent.length, 2);
  // Reactivated before the notice goes out: the notice is dropped and the START answers the next message.
  await db.query("UPDATE whatsapp_start_replies SET created_at = created_at - INTERVAL '25 hours'");
  await receive([greeting("before-reactivation")]);
  await db.query("UPDATE municipalities SET active = TRUE WHERE id = $1", [first]);
  await send();
  assert.deepEqual([sent.length, (await replies()).at(-1).state], [2, State.SKIPPED]);
  await receive([greeting("active-again")]);
  await send();
  assert.equal(sent.at(-1).payload.interactive.type, "list");
  assert.deepEqual(await attendances(), []);
});

test("the START reply kinds are the ones in use, and running their SQL again changes nothing", options, async (t) => {
  const { db } = await fixture(t);
  for (const sql of ["2026-11-30-whatsapp-start-replies-kinds.sql", "2026-11-30-attendance-settings.sql"]) {
    await db.query(await readFile(new URL(`../src/db/sql/${sql}`, import.meta.url), "utf8"));
  }
  const { rows: [constraint] } = await db.query(
    "SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = 'whatsapp_start_replies_kind_check'",
  );
  for (const kind of [START_MENU_REPLY, Option.PROCEDURES, ...Object.values(Notice)]) assert.ok(constraint.definition.includes(`'${kind}'`), kind);
  for (const kind of ["track_request", "consult_microchip", "see_adoptions"]) assert.equal(constraint.definition.includes(`'${kind}'`), false, kind);
});

test("each municipality's procedure choice opens its own session of the published Flow, and asking again replaces an unfinished form", options, async (t) => {
  const { db, first, second, receive, send, sent, replies, attendances, logs } = await fixture(t);
  for (const [phoneId, label, municipalityId] of [[PHONE_ID, "first", first], [SECOND_PHONE_ID, "second", second]]) {
    await receive([greeting(`menu-${label}`)], phoneId);
    await send();
    await receive([choose(`flow-${label}`, sent.at(-1).id, Option.PROCEDURES), greeting(`pending-${label}`)], phoneId);
    await send();
    const outgoing = sent.at(-1);
    assert.ok(outgoing.url.endsWith(`/${phoneId}/messages`));
    const { flow_token: token, ...parameters } = outgoing.payload.interactive.action.parameters;
    assert.match(token, /^[a-zA-Z0-9_-]{43}$/);
    assert.deepEqual(parameters, {
      flow_message_version: "3", flow_id: FLOW_ID, flow_cta: "Iniciar solicitação", flow_action: "data_exchange",
    });
    const { rows: [session] } = await db.query("SELECT * FROM whatsapp_flow_sessions WHERE token_hash = $1", [hashFlowToken(token)]);
    assert.deepEqual([session.municipality_id, session.phone], [municipalityId, flowSessionPhone(CITIZEN)]);
    assert.ok(session.expires_at.getTime() > Date.now() + 71 * 3_600_000);
    assert.equal(JSON.stringify(await replies()).includes(token), false);
    assert.equal(JSON.stringify(logs).includes(token), false);
    // With the form still open, a new message gets the menu again, so the person can still reach an attendant.
    await receive([greeting(`again-${label}`)], phoneId);
    assert.equal(await send(), true);
    assert.equal(sent.at(-1).payload.interactive.type, "list");
    // Asking for the form again replaces the unfinished one: only the newest token opens.
    await receive([choose(`flow-again-${label}`, sent.at(-1).id, Option.PROCEDURES)], phoneId);
    await send();
    const replaced = sent.at(-1).payload.interactive.action.parameters.flow_token;
    assert.notEqual(replaced, token);
    const { rows } = await db.query("SELECT token_hash FROM whatsapp_flow_sessions WHERE municipality_id = $1", [municipalityId]);
    assert.deepEqual(rows.map(({ token_hash: hash }) => hash), [hashFlowToken(replaced)]);
  }
  assert.deepEqual(await attendances(), []);
  assert.equal((await replies()).filter(({ kind }) => kind === START_MENU_REPLY).every(({ state }) => state === State.SENT), true);
});

test("each option of the municipality's menu opens the attendance in its sector, tagged with its name", options, async (t) => {
  const { db, first, receive, send, sent, attendances } = await fixture(t);
  const menu = [
    DEFAULT_ATTENDANCE_MENU[0], { id: "clinic", name: "Clínica", sectorId: "desk" }, { id: "closed-sector", name: "Ouvidoria", sectorId: "old" },
    DEFAULT_ATTENDANCE_MENU.at(-1),
  ];
  const teams = { sectors: [{ id: "desk", name: "Balcão" }, { id: "old", name: "Antigo", active: false }], users: [] };
  await db.query(
    "INSERT INTO config (key, municipality_id, value) VALUES ('attendance_settings', $1, $2), ('castragestao:teams', $1, $3)",
    [first, JSON.stringify({ menu }), JSON.stringify(teams)],
  );
  await receive([greeting("menu-with-sectors")]);
  await send();
  assert.deepEqual(sent.at(-1).payload.interactive.action.sections[0].rows.map(({ title }) => title), [
    "Solicitar procedimento", "Clínica", "Ouvidoria", "Falar com atendente",
  ]);
  await receive([choose("clinic", sent.at(-1).id, "clinic")]);
  await send();
  assert.equal(sent.at(-1).payload.text.body, noticeCatalog[N.QUEUE].text);
  const [clinic] = await attendances();
  assert.deepEqual([clinic.sector_id, clinic.tags], ["desk", ["Clínica"]]);
  const { rows: [opened] } = await db.query("SELECT action, to_sector_id FROM whatsapp_attendance_events WHERE attendance_id = $1", [clinic.id]);
  assert.deepEqual(opened, { action: "opened", to_sector_id: "desk" });

  await db.query("UPDATE whatsapp_attendances SET status = $1, closed_at = NOW() WHERE id = $2", [AttendanceStatus.CLOSED, clinic.id]);
  await receive([greeting("menu-again")]);
  await send();
  await receive([choose("ombudsman", sent.at(-1).id, "closed-sector")]);
  const ombudsman = (await attendances()).find(({ id }) => id !== clinic.id);
  assert.deepEqual([ombudsman.sector_id, ombudsman.tags], [null, ["Ouvidoria"]], "a sector turned off sends the option to the triage queue");
});

test("without a published Flow the START still answers, and the procedure choice sends the portal instead of the form", options, async (t) => {
  const { db, first, receive, send, sent, replies, attendances } = await fixture(t);
  await db.query("UPDATE config SET value = value || '{\"start\": {}}'::jsonb WHERE key = 'whatsapp' AND municipality_id = $1", [first]);
  await receive([greeting("menu-without-flow")]);
  await send();
  assert.equal(sent.at(-1).payload.interactive.type, "list");
  await receive([choose("procedures-without-flow", sent.at(-1).id, Option.PROCEDURES)]);
  await send();
  const { body } = sent.at(-1).payload.text;
  for (const part of ["selecione First", "“Solicitar procedimento”", PUBLIC_URL]) assert.ok(body.includes(part), part);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_flow_sessions")).rows.length, 0);
  assert.equal((await replies()).at(-1).state, State.SENT);
  assert.deepEqual(await attendances(), []);
});

test("a Flow the Meta refuses tells the citizen and sends the conversation to the triage queue", options, async (t) => {
  const { db, receive, send, sent, replies, attendances } = await fixture(t);
  await receive([greeting("menu-before-refusal")]);
  await send();
  await receive([choose("procedures-refused", sent.at(-1).id, Option.PROCEDURES)]);
  let calls = 0;
  await send(({ id }) => (++calls === 1
    ? Response.json({ error: { code: 131009, message: "Private provider details" } }, { status: 400 })
    : Response.json({ messages: [{ id }] })));
  assert.equal((await replies()).at(-1).state, State.FAILED);
  assert.equal(sent.at(-1).payload.text.body, FLOW_UNAVAILABLE_TEXT);
  const [ticket] = await attendances();
  assert.deepEqual([ticket.status, ticket.sector_id, ticket.assignee_id, ticket.tags], [AttendanceStatus.WAITING, null, null, ["Solicitar procedimento"]]);
  const { rows: sessions } = await db.query("SELECT 1 FROM whatsapp_flow_sessions WHERE request_id IS NULL");
  assert.equal(sessions.length, 0);
  const { rows: [notice] } = await db.query("SELECT origin, text_body, status, attendance_id FROM whatsapp_messages WHERE text_body = $1", [FLOW_UNAVAILABLE_TEXT]);
  assert.deepEqual(notice, { origin: "system", text_body: FLOW_UNAVAILABLE_TEXT, status: "sent", attendance_id: ticket.id });
});

test("unconfirmed sends are never replayed, and a new message after a rejected or uncertain menu gets a new one", options, async (t) => {
  const { db, receive, send, sent, replies, logs, logger } = await fixture(t);
  await receive([greeting("rejected")]);
  await send(() => Response.json({ error: { code: 131047, message: "Private provider details" } }, { status: 400 }));
  assert.equal((await replies())[0].state, State.FAILED);
  assert.equal(JSON.stringify(logs).includes("Private provider details"), false);
  await receive([greeting("another-attempt")]);
  await send(() => { throw new DOMException("Private transport details", "TimeoutError"); });
  assert.equal((await replies()).at(-1).state, State.UNCERTAIN);
  await receive([greeting("after-timeout")]);
  assert.equal(await send(), true);
  assert.equal(await send(), false);
  assert.equal(sent.length, 3);
  assert.deepEqual((await replies()).map(({ state }) => state), [State.FAILED, State.UNCERTAIN, State.SENT]);
  await db.query("UPDATE whatsapp_start_replies SET state = $1, updated_at = NOW() - INTERVAL '5 minutes' WHERE state = $2", [State.SENDING, State.UNCERTAIN]);
  await recoverInterruptedStartReplies(db, logger);
  assert.equal((await replies())[1].reason, "interrupted_send");
  assert.equal(await send(), false);
});
