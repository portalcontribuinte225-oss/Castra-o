import { chatReply } from "../src/services/whatsapp-chat/dispatch.js";
import { visibleMenu, menuLinkError } from "../src/services/attendance-settings/direct-procedures.js";
import { AttendanceMenuFixedOption, DEFAULT_ATTENDANCE_MENU, validateAttendanceMenu } from "../../shared/attendance-settings-contract.js";
import test from "node:test";
import assert from "node:assert/strict";
import { advance, begin } from "../src/services/whatsapp-chat/registration.js";
import { chatEnabled, chatInput, chatPhone } from "../src/services/whatsapp-chat/scope.js";
import { endMessage, prompt, readAnswer } from "../src/services/whatsapp-chat/prompts.js";
import { adoptionGalleryReply, startMenuContent } from "../src/services/whatsapp-start/start-message.js";
import { agendaDay, flowCatalog, SESSION_PHONE, VALID_CPF } from "./fixtures/whatsapp-flow.js";

function harness() {
  const progress = { scheduleFirst: true, chat: {} };
  const created = [];
  const day = agendaDay("10/12/2026", 3);
  const ctx = {
    atReception: true, progress, session: { progress, phone: SESSION_PHONE }, client: { query: async () => ({}) }, catalog: flowCatalog(),
    deps: {
      now: () => new Date("2026-12-01T12:00:00Z"), getAvailability: async () => ({ days: [day] }),
      createRequest: async (_, { body, intake }) => { assert.equal(intake.acknowledged, true); created.push(body); return { id: "id", protocol: "1234" }; },
      notifyRegistered() { assert.fail("duplicate registration notice"); },
    },
  };
  let reply = begin(ctx);
  const send = async input => {
    reply = await advance(ctx, input);
    assert.ok(reply.text.length <= 1024);
    const { action } = reply.content.interactive;
    const choices = action.buttons?.map(item => item.reply) ?? action.sections[0].rows;
    assert.ok(choices.length <= (action.buttons ? 3 : 10));
    assert.deepEqual(choices.filter(item => item.title === "🏠 Início"), [choices.at(-1)]);
    if (!ctx.session.progress.completed) assert.equal(choices.at(-1).id, progress.chat.homeId);
    return reply;
  };
  const pick = title => {
    const item = Object.entries(progress.chat.answers).find(([, option]) => option.title === title);
    assert.ok(item, title + " missing at " + progress.chat.step + " " + reply.text);
    return send({ id: item[0] });
  };
  const animal = async service => {
    for (const title of [service, "10/12/2026", "08:00", "🐶 Cachorro", "♀️ Fêmea", "Sem raça definida"]) await pick(title);
    await send({ text: "Luna" });
    await pick("Centro");
  };
  const accept = async () => {
    const notice = await pick("Continuar");
    assert.match(notice.text, /Comprovante de residência/);
    await pick("Estou ciente");
    await send({ text: "submit" });
    assert.equal(created.length, 0);
    for (let n = 0; n < 8 && progress.chat.options[0].value === "more"; n++) await pick("Continuar leitura");
    return pick("Concordo e enviar");
  };
  return { animal, day, progress, pick, send, created, accept, ctx };
}

test("only the FUNDAI sender without a native flow can use chat", () => {
  const config = { start: {}, slug: "padrao", phone: "55" + SESSION_PHONE, wabaId: "1128752859860519" };
  assert.ok(chatEnabled(config));
  for (const override of [{ slug: "other" }, { wabaId: "other" }, { start: null }, { start: { flowId: "123456" } }]) {
    assert.equal(chatEnabled({ ...config, ...override }), false);
  }
  assert.equal(chatPhone("551198765432"), "11998765432");
  assert.equal(chatInput({ interactive: { button_reply: { id: "abc" } } }).id, "abc");
});

test("the pilot greeting uses short reply buttons or a list without changing destinations", () => {
  const options = DEFAULT_ATTENDANCE_MENU.slice(1);
  const titles = ["🐾 Castração", "🏠 Adoção", "💬 Chamar atendente"];
  const greeting = menu => startMenuContent("Padrão", menu, { chat: true }).interactive;
  for (const size of [1, 2, 3]) {
    const menu = options.slice(-size);
    const message = greeting(menu);
    assert.equal(message.type, "button");
    assert.match(message.body.text, /demonstração da Aether/);
    assert.match(message.footer.text, /CPF e documentos só na recepção/);
    assert.ok(message.footer.text.length <= 60);
    assert.deepEqual(message.action.buttons.map(item => item.reply), menu.map(({ id }, index) => ({ id, title: titles.slice(-size)[index] })));
    assert.ok(message.action.buttons.every(item => item.reply.title.length <= 20));
  }
  assert.equal(greeting([{ id: "one", name: "a".repeat(20) }]).type, "button");
  for (const menu of [[{ id: "long", name: "a".repeat(21) }], [{ id: "other", name: "Vacinação" }, ...options]]) {
    const message = greeting(menu);
    assert.equal(message.type, "list");
    assert.equal(message.action.button, "Ver serviços");
    assert.match(message.body.text, /Ver serviços/);
    assert.deepEqual(message.action.sections.flatMap(section => section.rows.map(row => row.id)), menu.map(row => row.id));
  }
  const custom = startMenuContent("Padrão", options, {
    chat: true, welcome: { enabled: true, configured: true, text: "Olá, {{nome}}!" }, name: "Ana",
  }).interactive;
  assert.equal(custom.type, "button");
  assert.equal(custom.body.text, "Olá, Ana!");
  assert.match(custom.footer.text, /CPF e documentos só na recepção/);
  const ordinary = startMenuContent("Outro", options).interactive;
  assert.equal(ordinary.type, "list");
  assert.deepEqual(ordinary.action.sections[0].rows.map(row => row.title), options.map(row => row.name));
  assert.match(ordinary.body.text, /Outro/);
  assert.equal(ordinary.header, undefined);
});

test("Aether demo lists all four active procedures with live fees, adoption and assistance in order", () => {
  const types = ["Castração", "Vacinação antirrábica", "Remoção de tumor", "Esterilização de animal de rua"]
    .map((name, i) => ({ id: "service-" + i, name, charged: i === 2 }));
  const menu = types.map((item, i) => ({ id: "link" + i, name: i === 3 ? "Animal de rua" : item.name, procedureId: item.id }));
  menu.push({ id: "adopt", name: "Adoção", adoptionGallery: true }, DEFAULT_ATTENDANCE_MENU.at(-1));
  const options = visibleMenu(menu, types);
  const { interactive } = startMenuContent("Padrão", options, { chat: true });
  assert.equal(interactive.type, "list");
  assert.equal(interactive.header.text, "Proteção Animal • Aether");
  assert.match(interactive.body.text, /demonstração da Aether/);
  const sections = interactive.action.sections;
  assert.deepEqual(sections.map(s => s.title), ["Agendar procedimento", "Outros serviços"]);
  const rows = sections.flatMap(s => s.rows);
  assert.deepEqual(rows.map(r => r.id), options.map(option => option.id));
  assert.deepEqual(rows.map(r => r.title), ["🐾 Castração", "💉 Vacinação antirrábica", "🩺 Remoção de tumor", "🐕 Animal de rua", "🏠 Adoção", "💬 Falar com atendente"]);
  assert.equal(rows[3].description, "Gratuito · Esterilização de animal de rua");
  assert.match(rows[2].description, /^Com taxa/);
  assert.ok(rows.every(row => row.title.length <= 24 && row.description.length <= 72));
  assert.ok(!JSON.stringify(interactive).includes("FUNDAI"));
  assert.equal(visibleMenu(menu, types.slice(1)).length, 5);
});

test("custom greetings keep their own service names and never duplicate a button label", () => {
  const menu = [{ id: "custom", name: "🐾 Castração" }, { id: "proc:example", name: "Castração" },
    { id: AttendanceMenuFixedOption.ATTENDANT, name: "Equipe de plantão" }];
  const { interactive } = startMenuContent("Padrão", menu, { chat: true });
  assert.deepEqual(interactive.action.buttons.map(item => item.reply.title), menu.map(item => item.name));
});

test("lists fit WhatsApp and stale buttons cannot inject a choice", () => {
  const chat = {};
  const list = prompt(chat, "area", "Bairro", Array.from({ length: 35 }, (_, n) => ({ title: "Bairro " + n, value: n })));
  const rows = list.content.interactive.action.sections[0].rows;
  assert.equal(rows.at(-1).title, "🏠 Início");
  const more = readAnswer(chat, { id: rows.at(-2).id });
  assert.equal(more.repeat.content.interactive.action.sections[0].rows.length, 10);
  assert.ok(readAnswer(chat, { id: rows[0].id }).repeat);
  assert.ok(readAnswer(chat, { text: "Inventado" }).repeat);
});

test("Home is available on every page without losing rows or accepting a free text confirmation", () => {
  const chat = {};
  const names = Array.from({ length: 27 }, (_, i) => "Bairro " + i);
  let list = prompt(chat, "area", "Bairro", names.map(title => ({ title, value: title })));
  const seen = [];
  for (let page = 0; page < 4; page++) {
    const rows = list.content.interactive.action.sections[0].rows;
    assert.ok(rows.length <= 10);
    assert.equal(rows.at(-1).title, "🏠 Início");
    assert.equal(chat.answers[rows.at(-1).id], undefined);
    seen.push(...rows.filter(row => row.title.startsWith("Bairro ")).map(row => row.title));
    const next = rows.find(row => row.title === "Mais opções");
    if (!next) break;
    list = readAnswer(chat, { id: next.id }).repeat;
  }
  assert.deepEqual(seen, names);
  const previous = list.content.interactive.action.sections[0].rows.find(row => row.title === "Anteriores");
  assert.ok(readAnswer(chat, { id: previous.id }).repeat);
  assert.equal(chat.page, 2);
  const onlyHome = prompt(chat, "reception", "Consulte a equipe.");
  assert.equal(onlyHome.content.interactive.action.buttons[0].reply.title, "🏠 Início");
  assert.ok(readAnswer(chat, { text: "ack" }).repeat);
  const longReceipt = "x".repeat(1025);
  assert.equal(endMessage(longReceipt).content.text.body, longReceipt);
});

test("animal buttons use friendly labels while saving the catalog species and sex", async () => {
  const h = harness();
  h.ctx.catalog.species = [{ id: "canino", name: "Canino" }, { id: "felino", name: "Felino" }];
  await h.pick("Castração");
  await h.pick("10/12/2026");
  const titles = result => result.content.interactive.action.buttons.map(item => item.reply.title);
  assert.deepEqual(titles(await h.pick("08:00")), ["🐶 Cachorro", "🐱 Gato", "🏠 Início"]);
  assert.deepEqual(titles(await h.pick("🐱 Gato")), ["♂️ Macho", "♀️ Fêmea", "🏠 Início"]);
  await h.pick("♂️ Macho");
  assert.equal(h.progress.chat.animal.species, "Felino");
  assert.equal(h.progress.chat.animal.sex, "Macho");
});

test("tutor uses the chat phone, confirms originals at reception, and submits without CPF or uploads", async () => {
  const h = harness();
  await h.animal("Castração");
  await h.pick("Sim, tem tutor");
  await h.send({ text: VALID_CPF });
  await h.send({ mediaId: "1" });
  assert.equal(h.progress.chat.step, "tutor");
  await h.send({ text: "Joana Teste" });
  const summary = await h.pick("Sim");
  assert.match(summary.text, /Joana Teste/);
  assert.doesNotMatch(summary.text, /enviados/);
  assert.equal(h.created.length, 0);
  const done = await h.accept();
  assert.match(done.text, /1234/);
  assert.match(done.text, /CPF do tutor/);
  assert.equal(h.created[0].cpf, "");
  assert.deepEqual(h.created[0].documents, []);
  assert.equal(h.created[0].phone, SESSION_PHONE);
  assert.equal(h.created[0].animals[0].neighborhood, "Centro");
  assert.equal(h.created[0].workflowData.followUp.enabled, true);
  assert.deepEqual(h.ctx.session.progress, { completed: true });
});

test("corrections keep the reservation and allow only catalog selections", async () => {
  const h = harness();
  await h.animal("Vacinação");
  await h.pick("Sim, tem tutor");
  await h.send({ text: "Joana Teste" });
  await h.pick("Não");
  await h.pick("Corrigir");
  await h.pick("Animal ou bairro");
  await h.pick("🐶 Cachorro");
  await h.pick("♂️ Macho");
  await h.send({ text: "poo" });
  await h.pick("Poodle");
  await h.pick("Sem nome");
  await h.send({ text: "Bairro inventado" });
  assert.equal(h.progress.chat.step, "area");
  await h.send({ text: "vila" });
  await h.pick("Vila Nova");
  await h.pick("Corrigir");
  await h.pick("Tutor ou avisos");
  await h.pick("Não tem tutor");
  await h.pick("Não");
  const done = await h.accept();
  assert.doesNotMatch(done.text, /CPF do tutor/);
  const [body] = h.created;
  assert.equal(body.animals.length, 1);
  assert.equal(body.animals[0].breedDescription, "Poodle");
  assert.equal(body.animals[0].neighborhood, "Vila Nova");
  assert.equal(body.tutor, "");
  assert.equal(body.phone, "");
  assert.equal(body.workflowData.followUp.enabled, false);
  assert.equal(body.scheduleSlotTime, "08:00");
});

test("no tutor, lost slot is never silently replaced and new date requires fresh consent", async () => {
  const h = harness();
  await h.animal("Vacinação");
  for (const title of ["Não tem tutor", "Não"]) await h.pick(title);
  h.day.slots[0].time = "10:00";
  await h.accept();
  assert.equal(h.created.length, 0);
  await h.pick("10/12/2026");
  await h.pick("10:00");
  await h.accept();
  assert.equal(h.created[0].scheduleSlotTime, "10:00");
  assert.equal(h.created[0].cpf, "");
});

test("the worker resumes the saved chat for this sender and discards it on PORTAL", async () => {
  const { ctx } = harness();
  const municipalityId = ctx.catalog.municipalityId;
  const job = { municipality_id: municipalityId, phone: "55" + SESSION_PHONE, phone_number_id: "2026", source_message_id: "inbound" };
  const now = ctx.deps.now();
  let row;
  let content;
  const menu = DEFAULT_ATTENDANCE_MENU.map(option => ({ ...option }));
  menu[1].procedureId = "castration";
  const client = { async query(sql, args) {
    if (sql.includes("FOR UPDATE")) {
      assert.deepEqual(args, [municipalityId, job.phone, job.phone_number_id, now, true, SESSION_PHONE]);
      return { rows: row ? [structuredClone(row)] : [] };
    }
    if (sql.includes("SELECT value FROM config")) {
      assert.deepEqual(args, ["attendance_settings", municipalityId]);
      return { rows: [{ value: { menu } }] };
    }
    if (sql.includes("FROM whatsapp_messages")) {
      assert.deepEqual(args, [municipalityId, job.phone, job.source_message_id]);
      return { rows: [{ content }] };
    }
    if (sql.includes("FROM municipalities WHERE")) return { rows: [{ id: municipalityId, slug: "padrao" }] };
    if (sql.includes("UPDATE whatsapp_flow_sessions")) row = { token_hash: args[0], progress: JSON.parse(args[2]) };
    if (sql.includes("DELETE FROM whatsapp_flow_sessions WHERE token_hash")) row = null;
    return { rows: [] };
  } };
  const send = message => {
    content = message;
    return chatReply(client, job, now, { dependencies: { ...ctx.deps, loadCatalog: async () => ctx.catalog } });
  };
  const pick = id => send({ type: "interactive", interactive: { list_reply: { id } } });
  const first = await pick(AttendanceMenuFixedOption.PROCEDURES);
  const id = first.content.interactive.action.sections[0].rows[0].id;
  await pick(id);
  assert.equal(row.progress.chat.step, "date");
  const repeated = await pick(id);
  assert.match(repeated.text, /expirou/);
  assert.equal(row.progress.chat.step, "date");
  assert.equal(await send({ type: "text", text: { body: "portal" } }), null);
  assert.equal(row, null);
  const direct = visibleMenu(menu, ctx.catalog.requestTypes)[1].id;
  const agenda = await pick(direct);
  assert.match(agenda.text, /Em qual dia/);
  assert.equal(row.progress.chat.step, "date");
  assert.deepEqual(row.progress.chat.animal.requestTypeIds, ["castration"]);
  await send({ type: "text", text: { body: "portal" } });
  menu[1].procedureId = "vaccine";
  assert.match((await pick(direct)).text, /opção mudou/);
  assert.equal(row, null);
  menu[2].adoptionGallery = true;
  const oldGallery = visibleMenu(menu, []).find(item => item.adoptionGallery).id;
  delete menu[2].adoptionGallery;
  assert.match((await pick(oldGallery)).text, /indisponível/);
  assert.equal(row, null);
});

test("only the pilot can configure a gallery link, with no fixed, sector or procedure conflict", () => {
  const draft = DEFAULT_ATTENDANCE_MENU.map(option => ({ ...option }));
  draft[2].adoptionGallery = true;
  const { menu } = validateAttendanceMenu(draft);
  assert.equal(menu[2].adoptionGallery, true);
  assert.ok(menuLinkError(menu, null));
  assert.equal(menuLinkError(menu, []), "");
  assert.deepEqual(visibleMenu(menu, null), DEFAULT_ATTENDANCE_MENU);
  assert.notEqual(visibleMenu(menu, [])[2].id, menu[2].id);
  for (const conflict of [{ sectorId: "desk" }, { procedureId: "castration" }, { adoptionGallery: "yes" }]) {
    assert.ok(validateAttendanceMenu(draft.map((item, i) => i === 2 ? { ...item, ...conflict } : item)).error);
  }
  draft[3].adoptionGallery = true;
  assert.ok(validateAttendanceMenu(draft).error);
  assert.equal(adoptionGalleryReply({ APP_PUBLIC_URL: "http://localhost" }), null);
});

test("direct procedure routing requires the local catalog, preserves human help and hides inactive rows", () => {
  const draft = DEFAULT_ATTENDANCE_MENU.map(option => ({ ...option }));
  draft[0].active = false;
  draft[1].procedureId = "castration";
  draft[3].active = false;
  const { menu } = validateAttendanceMenu(draft);
  const types = flowCatalog().requestTypes;
  assert.ok(menuLinkError(menu, null));
  assert.ok(menuLinkError(menu, [{ id: "foreign" }]));
  assert.equal(menuLinkError(menu, types), "");
  assert.deepEqual(visibleMenu(menu, types).map(item => item.name), ["Castração", "Adoção", "Falar com atendente"]);
  assert.deepEqual(visibleMenu(menu, []).map(item => item.id), ["adoption", AttendanceMenuFixedOption.ATTENDANT]);
  assert.deepEqual(visibleMenu(menu, null), DEFAULT_ATTENDANCE_MENU);
  draft[1].sectorId = "desk";
  assert.ok(validateAttendanceMenu(draft).error);
});
