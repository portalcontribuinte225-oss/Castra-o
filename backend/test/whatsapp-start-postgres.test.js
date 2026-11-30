import assert from "node:assert/strict";
import test from "node:test";
import { AttendanceStatus } from "../../shared/whatsapp-attendance-contract.js";
import { START_MENU_REPLY, WhatsappStartMode as Mode, WhatsappStartOption as Option, WhatsappStartReplyState as State } from "../../shared/whatsapp-start-contract.js";
import { enqueueWhatsappEvent } from "../src/repositories/whatsapp-events.js";
import { processNextStartReply, recoverInterruptedStartReplies } from "../src/services/whatsapp-start/start-dispatch.js";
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
  for (const [municipalityId, phoneNumberId, mode] of [[first.id, PHONE_ID, Mode.DRAFT], [second.id, SECOND_PHONE_ID, Mode.PUBLISHED]]) {
    const value = { phoneNumberId, wabaId: "100000000000010", tokenVariable: "WHATSAPP_TOKEN_FAKE", start: { mode, flowId: FLOW_ID, testPhones: [CITIZEN] } };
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
  assert.deepEqual(interactive.action.sections[0].rows.map(({ title }) => title), [
    "Solicitar procedimentos", "Acompanhar solicitação", "Consultar microchip", "Animais para adoção", "Falar com atendente",
  ]);
  const { rows } = await db.query("SELECT municipality_id, status FROM whatsapp_messages WHERE wamid = $1", [sent[0].id]);
  assert.deepEqual(rows, [{ municipality_id: first, status: "delivered" }]);
  assert.equal((await replies())[0].state, State.SENT);
  for (const value of [CITIZEN, SECRET, "Private greeting"]) assert.equal(JSON.stringify(logs).includes(value), false);
});

test("only a current selection opens one triage ticket and the next contact after closing returns to START", options, async (t) => {
  const { db, receive, process, enqueue, send, sent, replies, attendances } = await fixture(t);
  await receive([greeting("one")]);
  await send();
  const menu = sent[0].id;
  await receive([choose("stale", "wamid.stale", Option.ATTENDANT), choose("invalid", menu, "unknown"), choose("another", menu, Option.ATTENDANT, OTHER_CITIZEN)]);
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
  assert.equal(ticket.status, AttendanceStatus.WAITING);
  assert.ok(ticket.protocol);
  assert.equal((await replies()).length, 1);
  await db.query("UPDATE whatsapp_attendances SET status = $1, closed_at = NOW() WHERE id = $2", [AttendanceStatus.CLOSED, ticket.id]);
  await receive([greeting("after-close")]);
  await send();
  assert.equal((await attendances()).length, 1);
  assert.equal(sent.length, 2);
});

test("draft and published selections create separate valid sessions and suppress menus until completion or expiry", options, async (t) => {
  const { db, first, second, receive, send, sent, replies, attendances, logs } = await fixture(t);
  for (const [phoneId, mode, municipalityId] of [[PHONE_ID, Mode.DRAFT, first], [SECOND_PHONE_ID, Mode.PUBLISHED, second]]) {
    await receive([greeting(`menu-${mode}`)], phoneId);
    await send();
    await receive([choose(`flow-${mode}`, sent.at(-1).id, Option.PROCEDURES), greeting(`pending-${mode}`)], phoneId);
    await send();
    const outgoing = sent.at(-1);
    assert.ok(outgoing.url.endsWith(`/${phoneId}/messages`));
    const { flow_token: token, ...parameters } = outgoing.payload.interactive.action.parameters;
    assert.match(token, /^[a-zA-Z0-9_-]{43}$/);
    assert.deepEqual(parameters, {
      flow_message_version: "3", flow_id: FLOW_ID, flow_cta: "Iniciar solicitação", flow_action: "data_exchange", mode,
    });
    const { rows: [session] } = await db.query("SELECT * FROM whatsapp_flow_sessions WHERE token_hash = $1", [hashFlowToken(token)]);
    assert.deepEqual([session.municipality_id, session.phone, session.simulated], [municipalityId, flowSessionPhone(CITIZEN), mode === Mode.DRAFT]);
    assert.ok(session.expires_at.getTime() > Date.now() + 71 * 3_600_000);
    assert.equal(JSON.stringify(await replies()).includes(token), false);
    assert.equal(JSON.stringify(logs).includes(token), false);
    await receive([greeting(`active-${mode}`)], phoneId);
    assert.equal(await send(), false);
  }
  assert.deepEqual(await attendances(), []);
  await db.query(`UPDATE whatsapp_flow_sessions SET progress = '{"completed":true}' WHERE municipality_id = $1`, [first]);
  await db.query("UPDATE whatsapp_flow_sessions SET expires_at = NOW() WHERE municipality_id = $1", [second]);
  await receive([greeting("after-completion")]);
  await receive([greeting("after-expiry")], SECOND_PHONE_ID);
  assert.deepEqual((await replies()).slice(-2).map(({ kind, state }) => [kind, state]), [[START_MENU_REPLY, State.PENDING], [START_MENU_REPLY, State.PENDING]]);
});

test("the draft list is limited to authorized contacts and portal choices return public navigation", options, async (t) => {
  const { receive, send, sent, replies, attendances } = await fixture(t);
  await receive([greeting("outside-pilot", OTHER_CITIZEN)]);
  assert.equal((await attendances()).length, 1);
  assert.deepEqual(await replies(), []);
  const links = [[Option.TRACK, `${PUBLIC_URL}/?m=first&acessar`], [Option.MICROCHIP, "Entre na sua conta"], [Option.ADOPTIONS, "selecione First"]];
  for (const [selection, expected] of links) {
    await receive([greeting(`menu-${selection}`)]);
    await send();
    await receive([choose(`choose-${selection}`, sent.at(-1).id, selection)]);
    await send();
    assert.ok(sent.at(-1).payload.text.body.includes(expected));
  }
  assert.equal((await attendances()).length, 1);
});

test("unconfirmed sends are never replayed while an explicit rejection allows a new menu", options, async (t) => {
  const { db, receive, send, sent, replies, logs, logger } = await fixture(t);
  await receive([greeting("rejected")]);
  await send(() => Response.json({ error: { code: 131047, message: "Private provider details" } }, { status: 400 }));
  assert.equal((await replies())[0].state, State.FAILED);
  assert.equal(JSON.stringify(logs).includes("Private provider details"), false);
  await receive([greeting("another-attempt")]);
  await send(() => { throw new DOMException("Private transport details", "TimeoutError"); });
  assert.equal((await replies()).at(-1).state, State.UNCERTAIN);
  await receive([greeting("after-timeout")]);
  assert.equal(await send(), false);
  assert.equal(sent.length, 2);
  await db.query("UPDATE whatsapp_start_replies SET state = $1, updated_at = NOW() - INTERVAL '5 minutes' WHERE state = $2", [State.SENDING, State.UNCERTAIN]);
  await recoverInterruptedStartReplies(db, logger);
  assert.equal((await replies()).at(-1).reason, "interrupted_send");
  assert.equal(await send(), false);
});
