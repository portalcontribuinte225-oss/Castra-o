import test from "node:test";
import assert from "node:assert/strict";
import { messageView } from "../src/services/whatsapp-attendance/attendance-views.js";
import { calendarRejection } from "../src/services/whatsapp-chat/calendar-delivery.js";
import { setCalendar, calendarStatus } from "../src/services/whatsapp-flow/calendar-setup.js";
import { handleFlowPayload } from "../src/services/whatsapp-flow/flow-handler.js";
import { defaultFlowDependencies } from "../src/services/whatsapp-flow/flow-endpoint.js";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { pool } from "../src/db/index.js";
import { DEFAULT_ATTENDANCE_MENU } from "../../shared/attendance-settings-contract.js";
import { ProcedureAction, resolveRequestProcedures } from "../../shared/request-procedure-contract.js";
import { RequestStatus } from "../../shared/request-contract.js";
import { receptionIntake, receptionVisits } from "../../shared/request-reception-contract.js";
import { displayScheduleDate, scheduleLocalDate } from "../../shared/schedule-contract.js";
import { processNextWhatsappEvent } from "../src/services/whatsapp-webhook/worker.js";
import { listenForMessages } from "../src/services/whatsapp-webhook/wake.js";
import { processNextStartReply } from "../src/services/whatsapp-start/start-dispatch.js";
import { handleProcedureAction } from "../src/services/procedure-actions/procedure-action-handler.js";
import { whatsappTestDatabase } from "./fixtures/whatsapp-postgres.js";
import { PHONE_ID, message, messageChange, postWebhook, serveWebhook } from "./fixtures/whatsapp-webhook.js";
import { VALID_CPF, flowCatalog } from "./fixtures/whatsapp-flow.js";

const connection = process.env.WHATSAPP_WEBHOOK_TEST_DATABASE_URL;
const wabaId = "1128752859860519";
const logger = { info() {}, warn() {}, error: assert.fail };

test("calendar recovery is limited to deterministic format errors and never stores provider details", () => {
  for (const code of [100, 131008, 131009, 131051]) assert.equal(calendarRejection(400, { code }).offerList, true);
  for (const code of [190, 131000, 131031, 131047, 131048, 131049, 131056, 132068, 132069]) {
    assert.equal(calendarRejection(400, { code }).offerList, false);
  }
  for (const status of [403, 408, 429, 500]) assert.equal(calendarRejection(status, { code: 100 }).offerList, false);
  const blocked = calendarRejection(400, { code: 100, error_data: { details: "Account restricted: private data" } });
  assert.equal(blocked.offerList, false);
  assert.equal(blocked.code.includes("private"), false);
});

test("FUNDAI signed webhook through registration, schedule confirmation and reception", { skip: !connection, timeout: 20000 }, async t => {
  const db = await whatsappTestDatabase(t, connection, "whatsapp_intake_test");
  const { rows: [city] } = await db.query("INSERT INTO municipalities (name, slug) VALUES ('Pilot', 'padrao') RETURNING id");
  const catalog = flowCatalog();
  const menu = DEFAULT_ATTENDANCE_MENU.map(row => ({ ...row }));
  menu[0].active = false;
  menu[1].procedureId = "castration";
  const previous = { ...process.env };
  process.env.WHATSAPP_TOKEN_LOCAL = "synthetic-local-token";
  process.env.APP_PUBLIC_URL = "https://pilot.example.test";
  t.after(() => {
    listenForMessages(undefined);
    for (const key of ["WHATSAPP_TOKEN_LOCAL", "APP_PUBLIC_URL"]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  for (const [key, value] of Object.entries({
    whatsapp: { wabaId, phoneNumberId: PHONE_ID, tokenVariable: "WHATSAPP_TOKEN_LOCAL", start: {} },
    attendance_settings: { menu }, "castragestao:request-types": catalog.requestTypes,
    "castragestao:species": catalog.species, "castragestao:breeds": catalog.breeds,
    "castragestao:neighborhoods": [{ name: "Centro", active: true }],
  })) await db.query("INSERT INTO config (key, municipality_id, value) VALUES ($1, $2, $3)", [key, city.id, JSON.stringify(value)]);
  const date = displayScheduleDate(scheduleLocalDate());
  await db.query("INSERT INTO schedule_days (municipality_id, date, location_name, slots) VALUES ($1, $2, $3, $4)",
    [city.id, date, "Local A", JSON.stringify([{ time: "08:00", vacancies: 1 }])]);

  const url = await serveWebhook(t, db, logger);
  let reply;
  let rejectInvite;
  let rejectedInvite;
  let sendCount = 0;
  let caller;
  let sequence = 0;
  async function enqueueInbound(type, fields) {
    const id = ++sequence;
    const input = message("pilot-" + id, Math.floor(Date.now() / 1000), type, fields, caller);
    const payload = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: wabaId, changes: [messageChange({ messages: [input] })] }] }));
    const wake = Promise.withResolvers();
    listenForMessages(wake.resolve);
    const result = await postWebhook(url, payload);
    assert.equal(result.status, 200);
    await wake.promise;
  }
  async function speak(type, fields, doubleTap = false) {
    await enqueueInbound(type, fields);
    if (doubleTap) await enqueueInbound(type, fields);
    const id = sequence;
    let scheduled = 0;
    const processEvent = () => processNextWhatsappEvent(db, logger, () => { scheduled++; });
    if (doubleTap) await Promise.all([processEvent(), processEvent()]);
    else await processEvent();
    assert.equal(scheduled, 1);
    reply = null;
    await processNextStartReply(db, { logger, fetchImpl: async (_, options) => {
      sendCount++;
      reply = JSON.parse(options.body);
      if (rejectInvite && reply.interactive?.type === "flow") {
        const error = rejectInvite;
        rejectInvite = null;
        rejectedInvite = reply;
        return Response.json({ error }, { status: 400 });
      }
      return Response.json({ messages: [{ id: "wamid.answer-" + id }] });
    } });
    assert.ok(reply);
  }
  const say = body => speak("text", { text: { body } });
  const pick = (title, doubleTap = false) => {
    const { interactive } = reply;
    const choices = interactive?.action.buttons?.map(button => button.reply) || interactive?.action.sections?.flatMap(section => section.rows) || [];
    const selected = choices.find(item => item.title === title);
    assert.ok(selected, title + " missing in " + JSON.stringify(reply));
    const type = interactive.type === "button" ? "button_reply" : "list_reply";
    return speak("interactive", { context: { id: "wamid.answer-" + sequence }, interactive: { type, [type]: selected } }, doubleTap);
  };
  await say("MENU");
  assert.equal(reply.interactive.type, "button");
  assert.deepEqual(reply.interactive.action.buttons.map(item => item.reply.title), ["🐾 Castração", "🏠 Adoção", "💬 Chamar atendente"]);
  const welcome = reply.interactive;
  await pick("🐾 Castração");
  await pick(date);
  assert.equal(reply.interactive.type, "list");
  const oldHome = reply.interactive.action.sections[0].rows.at(-1);
  const oldContext = "wamid.answer-" + sequence;
  await pick("🏠 Início", true);
  assert.deepEqual(reply.interactive, welcome);
  await pick("🐾 Castração");
  await pick(date);
  await pick("08:00");
  await speak("interactive", { context: { id: oldContext }, interactive: { type: "list_reply", list_reply: oldHome } });
  assert.match(reply.interactive.body.text, /expirou/);
  await pick("🐶 Cachorro");
  await pick("🏠 Início");
  assert.deepEqual(reply.interactive, welcome);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_flow_sessions WHERE municipality_id=$1 AND request_id IS NULL", [city.id])).rowCount, 0);
  assert.equal((await db.query("SELECT 1 FROM requests WHERE municipality_id=$1", [city.id])).rowCount, 0);

  // Enable a separate draft via the same Graph calls used by the master, never via START.flowId.
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const env = { ...process.env, WHATSAPP_APP_SECRET: randomUUID(), WHATSAPP_FLOW_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) };
  const draft = { status: "DRAFT", id: "100000000000009", whatsapp_business_account: { id: wabaId }, validation_errors: [] };
  const writes = [];
  const fetchImpl = async (path, { method, body }) => {
    const end = new URL(path).pathname.split("/").at(-1);
    if (method === "POST") writes.push(end);
    if (end === "app") return Response.json({ id: "100000001" });
    if (end === "whatsapp_business_encryption") return Response.json({ data: [{ business_public_key: publicKey.export({ type: "spki", format: "pem" }) }] });
    if (end === "flows") {
      draft.endpoint_uri = JSON.parse(body).endpoint_uri;
      return Response.json({ id: draft.id });
    }
    if (end === "assets") {
      const flow = JSON.parse(await body.get("file").text());
      assert.deepEqual(flow.screens.map(s => s.id), ["AGENDA"]);
      assert.ok(flow.screens[0].layout.children.some(child => child.type === "CalendarPicker"));
      return Response.json({ success: true, validation_errors: [] });
    }
    assert.equal(end, draft.id);
    if (method === "GET") return Response.json(draft);
    draft.application = { id: JSON.parse(body).application_id };
    return Response.json({ success: true });
  };
  const setup = { database: db, env, fetchImpl };
  const other = (await db.query("INSERT INTO municipalities (name, slug) VALUES ('Other', 'other') RETURNING id")).rows[0];
  await db.query("INSERT INTO config (key, municipality_id, value) VALUES ('whatsapp', $1, $2)", [other.id, JSON.stringify({ wabaId, phoneNumberId: "900001111", start: {} })]);
  assert.equal((await calendarStatus(other.id, db)).eligible, false);
  await assert.rejects(setCalendar(other.id, true, setup), { status: 403 });
  assert.equal((await setCalendar(city.id, true, setup)).enabled, true);
  assert.deepEqual(writes, ["flows", draft.id, "assets"]);
  await pick("🐾 Castração");
  const discardedToken = reply.interactive.action.parameters.flow_token;
  assert.equal(reply.interactive.action.parameters.flow_cta, "Ver agenda");
  assert.equal(reply.interactive.action.parameters.flow_action, "data_exchange");
  assert.equal(reply.interactive.footer, undefined);
  await say("MENU");
  await assert.rejects(openDraft(discardedToken), { status: 427 });
  async function openDraft(flow_token) {
    return handleFlowPayload({ flow_token, action: "INIT" }, { ...defaultFlowDependencies(), database: db });
  }
  const initialCount = sendCount;
  rejectInvite = { code: 131009, error_subcode: 98765, error_data: { details: "Invalid flow_cta with private data" } };
  await pick("🐾 Castração");
  assert.equal(sendCount, initialCount + 2);
  assert.match(reply.interactive.body.text, /Escolha um dia na lista/);
  await assert.rejects(openDraft(rejectedInvite.interactive.action.parameters.flow_token), { status: 427 });
  const failed = (await db.query("SELECT * FROM whatsapp_messages WHERE municipality_id=$1 AND error_code LIKE 'calendar:%'", [city.id])).rows;
  assert.equal(failed.length, 1);
  assert.equal(failed[0].error_code, "calendar:400:131009:98765:flow_cta");
  assert.match(messageView(failed[0]).error, /131009\/98765 · texto do botão/);
  await pick(date);
  await pick("08:00");
  assert.match(reply.interactive.body.text, /Qual é o animal/);
  await pick("🏠 Início");
  const beforeThrottling = sendCount;
  rejectInvite = { code: 132069 };
  await pick("🐾 Castração");
  assert.equal(sendCount, beforeThrottling + 1);
  await say("MENU");
  await pick("🐾 Castração");
  const params = reply.interactive.action.parameters;
  assert.equal(params.mode, "draft");
  assert.equal(params.flow_id, draft.id);
  const open = (token, data) => handleFlowPayload({ flow_token: token, action: data ? "data_exchange" : "INIT", screen: "AGENDA", data },
    { ...defaultFlowDependencies(), database: db });
  await say("LISTA");
  await assert.rejects(open(params.flow_token), { status: 427 });
  await pick(date);
  await pick("🏠 Início");
  await pick("🐾 Castração");
  const token = reply.interactive.action.parameters.flow_token;
  const first = await open(token);
  assert.equal(first.screen, "AGENDA");
  assert.equal(first.data.meses.length, 6);
  assert.equal(first.data.min_date, scheduleLocalDate());
  const next = await open(token, { acao: "agenda_mes", mes: first.data.meses[1].id });
  assert.equal(next.data.calendario_visivel, false);
  await open(token, { acao: "agenda_mes", mes: first.data.init_mes });
  const choose = { acao: "agenda_data", schedule: scheduleLocalDate() };
  const slot = await open(token, choose);
  assert.match(slot.data.locais[0].title, /08:00.*Local A/);
  const finish = { acao: "agenda_continuar", schedule: choose.schedule, scheduleOccurrenceKey: slot.data.locais[0].id };
  assert.equal((await open(token, { ...finish, scheduleOccurrenceKey: "fake" })).screen, "AGENDA");
  const deps = { ...defaultFlowDependencies(), database: db, getAvailability: async () => ({ days: [] }) };
  const lost = await handleFlowPayload({ action: "data_exchange", flow_token: token, screen: "AGENDA", data: finish }, deps);
  assert.equal(lost.data.calendario_visivel, false);
  assert.equal(lost.screen, "AGENDA");
  await open(token, choose);
  const success = await open(token, finish);
  assert.equal(success.screen, "SUCCESS");
  assert.deepEqual(await open(token, finish), success);
  const receipt = success.data.extension_message_response.params;
  const response = values => ({ interactive: { type: "nfm_reply", nfm_reply: { response_json: JSON.stringify(values) } } });
  async function ignore(values) {
    await enqueueInbound("interactive", response(values));
    await processNextWhatsappEvent(db, logger, assert.fail);
    assert.equal(await processNextStartReply(db, { logger, fetchImpl: assert.fail }), false);
  }
  await ignore({ ...receipt, calendar_receipt: "wrong" });
  caller = "5548999991122";
  await ignore(receipt);
  caller = undefined;
  await speak("interactive", response({ ...receipt, date: "2099-01-01" }), true);
  assert.match(reply.interactive.body.text, /08:00.*Local A[\s\S]*Qual é o animal/);
  assert.equal((await db.query("SELECT 1 FROM requests WHERE municipality_id=$1", [city.id])).rowCount, 0);
  await assert.rejects(open(token), { status: 427 });
  await ignore(receipt);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_messages WHERE municipality_id=$1 AND content::text LIKE $2", [city.id, "%" + token + "%"])).rowCount, 0);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_events WHERE convert_from(payload, 'UTF8') LIKE $1", ["%" + token + "%"])).rowCount, 0);
  for (const title of ["🐶 Cachorro", "♀️ Fêmea", "Sem raça definida"]) await pick(title);
  await say("000.000.000-00");
  assert.match(reply.interactive.body.text, /Não envie CPF/);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_events WHERE convert_from(payload, 'UTF8') LIKE '%000.000.000-00%'")).rowCount, 0);
  assert.equal((await db.query("SELECT 1 FROM whatsapp_messages WHERE content::text LIKE '%000.000.000-00%'")).rowCount, 0);
  await say("SAIR");
  assert.match(reply.text.body, /cancelados/);
  await say("Luna");
  await pick("Centro");
  await pick("Sim, tem tutor");
  await say("Joana Teste");
  assert.match(reply.interactive.body.text, /RECEBER AVISOS/);
  await pick("Não");
  await pick("Corrigir");
  await pick("Dia ou horário");
  const changeToken = reply.interactive.action.parameters.flow_token;
  await open(changeToken);
  await open(changeToken, choose);
  const correction = await open(changeToken, finish);
  await speak("interactive", response(correction.data.extension_message_response.params));
  assert.match(reply.interactive.body.text, /Está tudo certo[\s\S]*Luna[\s\S]*Joana Teste/);
  assert.equal((await setCalendar(city.id, false, setup)).enabled, false);
  await pick("Continuar");
  await pick("Estou ciente");
  for (let i = 0; i < 10 && reply.interactive?.action.buttons[0].reply.title === "Continuar leitura"; i++) await pick("Continuar leitura");
  await pick("Concordo e enviar");
  const read = async () => (await db.query("SELECT * FROM requests WHERE municipality_id=$1", [city.id])).rows;
  const rows = await read();
  assert.equal(rows.length, 1, JSON.stringify(reply));
  let [saved] = rows;
  assert.ok(reply.interactive.body.text.includes(saved.protocol));
  assert.ok(reply.interactive.body.text.includes("https://pilot.example.test/?m=padrao&acessar"));
  await pick("🏠 Início");
  assert.deepEqual(reply.interactive, welcome);
  assert.equal((await read())[0].protocol, saved.protocol);
  assert.equal(saved.cpf, null);
  assert.equal(saved.animals[0].species, "Cão");
  assert.equal(saved.animals[0].sex, "Fêmea");
  assert.equal(saved.status, RequestStatus.NEW);
  assert.equal(saved.workflow_data.scheduleSlotTime, "08:00");
  assert.deepEqual(saved.documents, []);
  assert.equal(receptionIntake(saved).needsCpf, true);
  assert.equal(receptionIntake(saved).requestNotices.enabled, false);
  assert.equal(await processNextStartReply(db, { logger, fetchImpl: assert.fail }), false);
  for (const [phone, title, tag] of [["5511999990001", "🏠 Adoção", "Adoção"], ["5511999990002", "💬 Chamar atendente", "Falar com atendente"]]) {
    caller = phone;
    await say("Olá");
    assert.equal(reply.interactive.type, "button");
    await pick(title, tag === "Falar com atendente");
    const { rows: tickets } = await db.query("SELECT tags FROM whatsapp_attendances WHERE municipality_id=$1 AND phone=$2", [city.id, caller]);
    assert.deepEqual(tickets.map(row => row.tags), [[tag]]);
    if (tag === "Falar com atendente") {
      await say("PARAR");
      assert.match(reply.text.body, /cancelados/);
      const { rows: open } = await db.query("SELECT status FROM whatsapp_attendances WHERE municipality_id=$1 AND phone=$2", [city.id, caller]);
      assert.equal(open.length, 1);
      assert.notEqual(open[0].status, "closed");
    }
  }
  menu[2].adoptionGallery = true;
  const saveMenu = () => db.query("UPDATE config SET value=$2 WHERE municipality_id=$1 AND key='attendance_settings'", [city.id, JSON.stringify({ menu })]);
  await saveMenu();
  caller = "5511999990003";
  async function checkGallery(title) {
    await pick(title, true);
    assert.equal(reply.interactive.type, "cta_url");
    assert.match(reply.interactive.body.text, /Aether/);
    assert.deepEqual(reply.interactive.action, {
      name: "cta_url", parameters: { display_text: "Acessar adoção", url: "https://pilot.example.test/adocao?m=padrao" },
    });
    assert.match(reply.interactive.footer.text, /MENU/);
    assert.equal((await db.query("SELECT 1 FROM whatsapp_attendances WHERE municipality_id=$1 AND phone=$2", [city.id, caller])).rowCount, 0);
    assert.equal((await db.query("SELECT 1 FROM whatsapp_flow_sessions WHERE municipality_id=$1 AND request_id IS NULL", [city.id])).rowCount, 0);
    assert.equal((await read()).length, 1);
    assert.equal(await processNextStartReply(db, { logger, fetchImpl: assert.fail }), false);
  }
  await say("MENU");
  await checkGallery("🏠 Adoção");
  menu.splice(2, 0, { id: "vaccine", name: "Vacinação", sectorId: null });
  await saveMenu();
  await say("MENU");
  await checkGallery("🏠 Adoção");
  await say("MENU");
  assert.equal(reply.interactive.type, "list");
  assert.equal(reply.interactive.action.button, "Ver serviços");
  await pick("🐾 Castração");
  assert.match(reply.interactive.body.text, /Castração/);
  // The first citizen already reserved the only slot.
  assert.match(reply.interactive.body.text, /Sem vagas neste período/);
  assert.equal((await read()).length, 1);
  const types = ["Castração", "Vacinação antirrábica", "Remoção de tumor", "Esterilização de animal de rua"]
    .map((name, index) => ({ ...catalog.requestTypes[0], name, id: index ? "demo" + index : "castration" }));
  await db.query("UPDATE config SET value=$2 WHERE municipality_id=$1 AND key='castragestao:request-types'", [city.id, JSON.stringify(types)]);
  menu.splice(2, 1, ...types.slice(1).map(type => ({
    id: "menu_" + type.id, name: type === types[3] ? "Animal de rua" : type.name, sectorId: null, procedureId: type.id,
  })));
  await saveMenu();
  await say("MENU");
  for (const procedure of types) {
    const list = reply.interactive.action.sections;
    assert.equal(list[0].rows.length, 4);
    assert.equal(list[1].rows.length, 2);
    const option = list[0].rows.find(row => row.title.endsWith(procedure.name) || row.description.endsWith(procedure.name));
    assert.ok(option);
    await pick(option.title);
    assert.ok(reply.interactive.body.text.startsWith("*" + procedure.name + "*"));
    await pick("🏠 Início");
  }
  assert.equal((await read()).length, 1);
  const user = { role: "master", id: randomUUID() };
  const assignment = { assignedSectorId: randomUUID(), assignedUserId: user.id };
  await db.query("UPDATE requests SET workflow_data = workflow_data || $1::jsonb WHERE municipality_id=$2 AND id=$3",
    [JSON.stringify(assignment), city.id, saved.id]);
  t.mock.method(pool, "connect", db.connect.bind(db));
  async function act(action, data) {
    const response = { statusCode: 200, json(value) { this.value = value; }, status(code) { this.statusCode = code; return this; } };
    await handleProcedureAction({ user, params: { id: saved.id }, operationalMunicipalityId: city.id,
      body: { expectedUpdatedAt: saved.updated_at?.toISOString() || "", action, data } }, response);
    [saved] = await read();
    return response;
  }
  const confirmation = await act(ProcedureAction.CONFIRM_SCHEDULE);
  assert.equal(confirmation.statusCode, 200, confirmation.value?.error);
  assert.equal(saved.status, RequestStatus.SCHEDULED);
  const [{ animalIndex, slotKey }] = receptionVisits(saved, resolveRequestProcedures(saved, catalog.requestTypes));
  const data = { animalIndex, slotKey };
  assert.equal((await act(ProcedureAction.REGISTER_ARRIVAL, data)).statusCode, 400);
  assert.equal(saved.cpf, null);
  const arrival = await act(ProcedureAction.REGISTER_ARRIVAL, { ...data, intake: { cpf: VALID_CPF, documentsChecked: true, phoneChecked: true } });
  assert.equal(arrival.statusCode, 200, arrival.value?.error);
  assert.equal(saved.cpf, VALID_CPF);
  assert.equal(receptionIntake(saved).checkedBy, user.id);
  assert.ok(!JSON.stringify(saved.history).includes(VALID_CPF));
});
