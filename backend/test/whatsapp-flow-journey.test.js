import test from "node:test";
import assert from "node:assert/strict";
import { handleFlowPayload } from "../src/services/whatsapp-flow/flow-handler.js";
import { hashFlowToken } from "../src/services/whatsapp-flow/flow-session.js";
import { BUILDER_PREVIEW_PHONE, readBuilderPreview } from "../src/services/whatsapp-flow/flow-builder-preview.js";
import { CepLookupStatus } from "../src/services/cep-lookup.js";
import { FlowAction, FlowHttpStatus, FlowScreen, NoticesAnswer } from "../src/services/whatsapp-flow/flow-contract.js";
import { DocumentReviewStatus } from "../../shared/document-reuse-contract.js";
import { RequestOrigin } from "../../shared/request-contract.js";
import { AnimalTutorship } from "../../shared/request-tutorship-contract.js";
import { FLOW_ROUTES, FLOW_SCREEN_DATA, MUNICIPALITY_ID, PNG, SESSION_PHONE, VALID_CPF, agendaDay, encryptFlowMedia, fakeFetch, fakeSessionDatabase, flowCatalog } from "./fixtures/whatsapp-flow.js";

const TOKEN = "flow-token-for-tests";
const NOW = new Date("2026-12-01T12:00:00Z");
const DATE = "2026-12-10";

const sessionRow = () => ({ token_hash: hashFlowToken(TOKEN), municipality_id: MUNICIPALITY_ID, phone: SESSION_PHONE, progress: {},
  screen: null, request_id: null, protocol: null, expires_at: new Date("2026-12-04T12:00:00Z") });

function harness({ catalog = flowCatalog(), days = () => [agendaDay("10/12/2026", 5)], analysis = { status: DocumentReviewStatus.APPROVED, aiVerdict: "approved", message: "Documento confirmado.", confidence: 0.9 }, createFailure = null,
  token = TOKEN, row = sessionRow(), preview, fetchImpl } = {}) {
  const database = fakeSessionDatabase(row);
  const media = encryptFlowMedia(PNG);
  const calls = { created: [], notified: [], analysed: 0 };
  const deps = {
    database, now: () => NOW, fetchImpl: fetchImpl ?? fakeFetch(new Map([[media.item.cdn_url, media.file]])),
    lookupCep: async (cep) => (cep === "00000000" ? { status: CepLookupStatus.NOT_FOUND } : {
      status: CepLookupStatus.FOUND, address: { address: "Rua das Flores", neighborhood: "centro", city: "Cidade Teste", state: "SC" },
    }),
    analyseDocument: async () => { calls.analysed += 1; return analysis; },
    loadCatalog: async () => catalog,
    getAvailability: async (_client, window) => ({ days: days(window) }),
    createRequest: async (_client, input) => {
      if (createFailure) throw createFailure;
      calls.created.push(input);
      return { id: "33333333-3333-4333-8333-333333333333", protocol: "000001/2026" };
    },
    notifyRegistered: (request) => calls.notified.push(request.protocol),
    preview,
  };
  const send = async (action, screen, data = {}) => {
    const previousScreen = screen || database.state.row?.screen;
    const response = await handleFlowPayload({ version: "3.0", action, screen, data, flow_token: token }, deps);
    const schema = FLOW_SCREEN_DATA[response.screen];
    const initialValue = (key) => key.startsWith("init_");
    const required = (object) => Object.keys(object).filter((key) => !initialValue(key)).sort();
    assert.deepEqual(required(response.data), required(schema), `dados da tela ${response.screen}`);
    for (const [key, value] of Object.entries(response.data)) {
      const type = Array.isArray(value) ? "array" : typeof value;
      assert.equal(type, schema[key]?.type, `${response.screen}.${key}`);
      if (initialValue(key)) assert.ok(value !== "" && (!Array.isArray(value) || value.length), `${response.screen}.${key} vazio`);
    }
    // The Meta refuses a screen the routing model does not lead to from the one that asked (invalid-screen-transition).
    if (action === "data_exchange") {
      assert.ok(response.screen === previousScreen || FLOW_ROUTES[previousScreen]?.includes(response.screen), `transição ${previousScreen} → ${response.screen}`);
    }
    // Back is a route of the routing model walked backwards: from the screen left to one that leads to it.
    if (action === "BACK" && screen) assert.ok(FLOW_ROUTES[response.screen]?.includes(screen), `voltar ${screen} → ${response.screen}`);
    return response;
  };
  const exchange = (screen, acao, data = {}) => send("data_exchange", screen, { acao, ...data });
  return { send, exchange, database, calls, media };
}

const animal = (overrides = {}) => ({ requestTypeIds: ["castration"], species: "Cão", sex: "Macho", breedType: "Indefinida", breedDescription: "",
  breedDescription_texto: "", size: "Pequeno", neighborhood: "Centro", neighborhood_texto: "", name: "Pipoca", coat: "", age: "", dewormed: "sim",
  vaccinated: "", illnessHistory: "nao", food: "sim", ...overrides });
const identity = { tutor: "Pessoa Teste", cpf: VALID_CPF };

async function enterTutorWithoutAddress(flow, phone = SESSION_PHONE) {
  await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, identity);
  await flow.exchange(FlowScreen.CONTACT, FlowAction.CONTACT_CONTINUE, { phone });
  return flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_SKIP);
}

test("a request with a tutor goes from the first screen to the protocol, through the site's registration and only once", async () => {
  const flow = harness();
  const start = await flow.send("INIT", "");
  assert.equal(start.screen, FlowScreen.START);
  assert.match(start.data.intro, /Cidade Teste/);
  assert.equal(start.data.aviso_visivel, false);
  assert.equal(start.data.aviso, "-");
  assert.equal(start.data.botao, "Próximo");
  assert.ok(!Object.hasOwn(start.data, "init_tutorship"));

  const tutorScreen = await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  assert.equal(tutorScreen.screen, FlowScreen.TUTOR);
  assert.ok(!Object.hasOwn(tutorScreen.data, "init_tutor"));
  assert.ok(!Object.hasOwn(tutorScreen.data, "init_cpf"));
  assert.equal(tutorScreen.data.err_tutor, "");
  assert.equal(tutorScreen.data.err_cpf, "");

  const wrongCpf = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, { ...identity, cpf: "11111111111" });
  assert.equal(wrongCpf.screen, FlowScreen.TUTOR);
  assert.equal(wrongCpf.data.err_cpf, "CPF inválido");
  assert.equal(wrongCpf.data.aviso, "Informe um CPF válido.");
  assert.equal(wrongCpf.data.init_tutor, "Pessoa Teste");

  const contact = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, identity);
  assert.equal(contact.screen, FlowScreen.CONTACT);
  assert.equal(contact.data.init_phone, SESSION_PHONE);
  const typedPhone = "48987654321";
  const address = await flow.exchange(FlowScreen.CONTACT, FlowAction.CONTACT_CONTINUE, { phone: typedPhone, email: "pessoa@example.test" });
  assert.equal(address.screen, FlowScreen.ADDRESS);
  assert.equal(address.data.bairro_lista_visivel, true);
  const cep = await flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_FIND_CEP, { cep: "88000-000" });
  assert.equal(cep.screen, FlowScreen.ADDRESS);
  assert.equal(cep.data.init_address, "Rua das Flores");
  assert.equal(cep.data.init_neighborhood, "Centro");

  const notices = await flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_CONTINUE, {
    cep: "88000-000", address: "Rua das Flores, 1", neighborhood: "Centro", city: "Cidade Teste", state: "sc",
  });
  assert.equal(notices.screen, FlowScreen.NOTICES);
  assert.equal(notices.data.sem_tutor, false);
  assert.equal(notices.data.init_contato_phone, typedPhone);
  assert.equal(notices.data.init_contato_email, "pessoa@example.test");

  const form = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES });
  assert.equal(form.screen, FlowScreen.ANIMAL);
  assert.equal(form.data.modo_form, true);
  assert.equal(form.data.botao, "Salvar animal");
  assert.equal(form.data.mostrar_extra, false);
  assert.deepEqual(form.data.especies, [{ id: "Cão", title: "Cão" }, { id: "Gato", title: "Gato" }]);
  assert.ok(!Object.hasOwn(form.data, "init_requestTypeIds"));
  assert.deepEqual(form.data.procedimentos.map((option) => option.description), ["Gratuito", "Com taxa municipal"]);

  const missing = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal({ requestTypeIds: [] }));
  assert.equal(missing.data.aviso, "Escolha ao menos um procedimento do animal.");
  const listed = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal());
  assert.equal(listed.data.modo_form, false);
  assert.equal(listed.data.mostrar_extra, false);
  assert.equal(listed.data.botao, "Confirmar");
  assert.match(listed.data.lista_texto, /Pipoca/);

  const repeated = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "repetir" });
  assert.equal(repeated.data.init_species, "Cão");
  assert.deepEqual(repeated.data.init_requestTypeIds, ["castration"]);
  assert.equal(repeated.data.mostrar_extra, true);
  assert.ok(!Object.hasOwn(repeated.data, "init_name"));
  const repeatedForm = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SPECIES, { species: "Cão", requestTypeIds: ["castration"] });
  assert.equal(repeatedForm.data.mostrar_extra, true);
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal({ name: "Bolinha", sex: "Fêmea" }));
  const edited = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "editar", animal: "animal_1" });
  assert.equal(edited.data.mostrar_extra, true);
  assert.equal(edited.data.init_name, "Pipoca");
  assert.equal(edited.data.init_dewormed, "sim");
  assert.equal(edited.data.init_illnessHistory, "nao");
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal());

  const agenda = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  assert.equal(agenda.screen, FlowScreen.SCHEDULE);
  assert.equal(agenda.data.calendario_visivel, true);
  assert.equal(agenda.data.min_date, "2026-12-01");
  assert.ok(!agenda.data.datas_indisponiveis.includes(DATE));
  assert.ok(agenda.data.datas_indisponiveis.includes("2026-12-11"));

  const photo = await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE, scheduleOccurrenceKey: "" });
  assert.equal(photo.screen, FlowScreen.PHOTO);
  const document = await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  assert.equal(document.screen, FlowScreen.DOCUMENT);
  assert.equal(document.data.doc_id, "residence");
  assert.equal(document.data.pode_pular, false);
  assert.match(document.data.doc_descricao, /^Obrigatório\. JPG, PNG, PDF, até 5 MB\.$/);

  const review = await flow.exchange(FlowScreen.DOCUMENT, FlowAction.DOCUMENT_CONTINUE, { documentId: "residence", documento: [flow.media.item] });
  assert.equal(review.screen, FlowScreen.DOCUMENT_REVIEW);
  assert.match(review.data.enviados_texto, /confirmado/);
  const declaration = await flow.exchange(FlowScreen.DOCUMENT_REVIEW, FlowAction.DOCUMENT_REVIEW_CONTINUE, {});
  assert.equal(declaration.screen, FlowScreen.DECLARATION);
  assert.match(declaration.data.declaracao_texto, /município de Cidade Teste/);

  const done = await flow.exchange(FlowScreen.DECLARATION, FlowAction.SUBMIT, { declarationAccepted: true });
  assert.deepEqual(done, { screen: FlowScreen.DONE, data: { protocolo: "000001/2026", protocolo_texto: "Protocolo oficial: 000001/2026" } });
  const [created] = flow.calls.created;
  assert.equal(created.origin, RequestOrigin.WHATSAPP);
  assert.equal(created.user, null);
  assert.equal(created.municipalityId, MUNICIPALITY_ID);
  assert.equal(created.body.declarationAccepted, true);
  assert.equal(created.body.cpf, VALID_CPF);
  assert.equal(created.body.phone, typedPhone);
  assert.equal(created.body.address, "Rua das Flores, 1");
  assert.equal(created.body.cep, "88000000");
  assert.equal(created.body.city, "Cidade Teste");
  assert.equal(created.body.state, "SC");
  assert.equal(created.body.preferredSchedule, "10/12/2026");
  assert.equal(created.body.workflowData.scheduleSlotTime, "08:00");
  assert.deepEqual(created.body.workflowData.followUp, { enabled: true, email: "pessoa@example.test", phone: typedPhone });
  assert.deepEqual(created.body.animals.map((item) => [item.name, item.dewormed, item.illnessHistory, item.food, item.neighborhood, item.tutorship]),
    [["Pipoca", "Sim", "Não", "Ração", "Centro", AnimalTutorship.WITH_TUTOR], ["Bolinha", "Sim", "Não", "Ração", "Centro", AnimalTutorship.WITH_TUTOR]]);
  assert.deepEqual(created.body.documents.map((item) => [item.documentId, item.fileType]), [["residence", "image/png"]]);
  assert.deepEqual(flow.calls.notified, ["000001/2026"]);
  assert.deepEqual(flow.database.state.row.progress, { completed: true });

  const again = await flow.exchange(FlowScreen.DECLARATION, FlowAction.SUBMIT, { declarationAccepted: true });
  assert.equal(again.data.protocolo, "000001/2026");
  assert.equal(flow.calls.created.length, 1);
});

test("without a tutor nothing about one is sent, and a yes to the notices needs a contact", async () => {
  const flow = harness({ catalog: flowCatalog({ settings: { ...flowCatalog().settings, requestTypes: [] }, requestTypes: [flowCatalog().requestTypes[1]] }) });
  await flow.send("INIT", "");
  const notices = await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITHOUT_TUTOR });
  assert.equal(notices.screen, FlowScreen.NOTICES);
  assert.equal(notices.data.sem_tutor, true);
  assert.equal(notices.data.init_contato_phone, SESSION_PHONE);
  const noContact = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES, phone: "", email: "" });
  assert.equal(noContact.screen, FlowScreen.NOTICES);
  assert.equal(noContact.data.aviso_visivel, true);
  const badEmail = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES, phone: "", email: "sem-arroba" });
  assert.equal(badEmail.data.err_contato_email, "E-mail inválido");
  const email = "contato@example.test";
  const form = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES, phone: "", email });
  assert.equal(form.screen, FlowScreen.ANIMAL);
  const noDetails = animal({ requestTypeIds: ["vaccine"], name: "", dewormed: "", illnessHistory: "", food: "" });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, noDetails);
  const repeated = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "repetir" });
  assert.equal(repeated.data.mostrar_extra, false);
  const edited = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "editar", animal: "animal_1" });
  assert.equal(edited.data.mostrar_extra, false);
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, noDetails);
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE);
  const done = await flow.exchange(FlowScreen.DECLARATION, FlowAction.SUBMIT, { declarationAccepted: true });
  assert.equal(done.screen, FlowScreen.DONE);
  const [{ body }] = flow.calls.created;
  assert.equal(body.tutor, "");
  assert.equal(body.cpf, "");
  assert.deepEqual(body.workflowData.followUp, { enabled: true, email, phone: "" });
});

test("tutor, contact and address resume with their own data and skipping clears the address", async () => {
  const flow = harness({ row: { ...sessionRow(), phone: `55${SESSION_PHONE}` } });
  const tutor = await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  assert.equal(tutor.screen, FlowScreen.TUTOR);
  const shortName = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, { ...identity, tutor: "A" });
  assert.equal(shortName.data.err_tutor, "Nome com 2 a 160 letras");
  const resumedTutor = await flow.send("INIT", "");
  assert.equal(resumedTutor.screen, FlowScreen.TUTOR);
  assert.equal(resumedTutor.data.init_tutor, "A");
  assert.equal(resumedTutor.data.init_cpf, VALID_CPF);

  const contact = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, identity);
  assert.equal(contact.data.init_phone, SESSION_PHONE);
  const invalidContact = await flow.exchange(FlowScreen.CONTACT, FlowAction.CONTACT_CONTINUE, { phone: "1133334444", email: "errado" });
  assert.equal(invalidContact.screen, FlowScreen.CONTACT);
  assert.equal(invalidContact.data.err_phone, "Celular com DDD e o 9");
  assert.equal(invalidContact.data.err_email, "E-mail inválido");
  const resumedContact = await flow.send("INIT", "");
  assert.equal(resumedContact.screen, FlowScreen.CONTACT);
  assert.equal(resumedContact.data.init_phone, "1133334444");
  assert.equal(resumedContact.data.init_email, "errado");

  const address = await flow.exchange(FlowScreen.CONTACT, FlowAction.CONTACT_CONTINUE, { phone: `55${SESSION_PHONE}` });
  assert.equal(address.screen, FlowScreen.ADDRESS);
  assert.ok(!Object.keys(address.data).some((key) => key.startsWith("init_")));
  const badCep = await flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_CONTINUE, { cep: "abc" });
  assert.equal(badCep.screen, FlowScreen.ADDRESS);
  assert.equal(badCep.data.err_cep, "CEP com 8 dígitos");
  const notFound = await flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_FIND_CEP, { cep: "00000000" });
  assert.equal(notFound.screen, FlowScreen.ADDRESS);
  assert.equal(notFound.data.err_cep, "CEP não encontrado");
  await flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_FIND_CEP, { cep: "88000000", address: "Rua Diurna, 1" });
  const resumedAddress = await flow.send("INIT", "");
  assert.equal(resumedAddress.screen, FlowScreen.ADDRESS);
  assert.equal(resumedAddress.data.init_cep, "88000000");
  assert.equal(resumedAddress.data.init_address, "Rua Diurna, 1");
  assert.equal(resumedAddress.data.init_city, "Cidade Teste");
  assert.equal(resumedAddress.data.init_state, "SC");

  const notices = await flow.exchange(FlowScreen.ADDRESS, FlowAction.ADDRESS_SKIP);
  assert.equal(notices.screen, FlowScreen.NOTICES);
  assert.equal(notices.data.sem_tutor, false);
  assert.equal(notices.data.init_contato_phone, SESSION_PHONE);
  assert.ok(!Object.hasOwn(notices.data, "init_contato_email"));
  assert.deepEqual(flow.database.state.row.progress.tutor, {
    ...identity, phone: SESSION_PHONE, email: "", cep: "", address: "", neighborhood: "", city: "", state: "",
  });
});

test("changing the procedures after the documents drops them and the acceptance, as on the site", async () => {
  const flow = harness();
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await enterTutorWithoutAddress(flow);
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal());
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  await flow.exchange(FlowScreen.DOCUMENT, FlowAction.DOCUMENT_CONTINUE, { documentId: "residence", documento: [flow.media.item] });
  assert.ok(flow.database.state.row.progress.documents.residence);

  const back = await flow.send("BACK", FlowScreen.SCHEDULE, {});
  assert.equal(back.screen, FlowScreen.ANIMAL);
  assert.equal(back.data.modo_form, false);
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "editar", animal: "animal_1" });
  const changed = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_PROCEDURES, animal({ requestTypeIds: ["castration", "vaccine"], breedType: "Definida", breedDescription: "Vira-lata" }));
  assert.match(changed.data.aviso, /Os procedimentos mudaram/);
  // The vaccine links only the Poodle: the breed chosen before is cleared.
  assert.ok(!Object.hasOwn(changed.data, "init_breedDescription"));
  assert.deepEqual(changed.data.racas.map((option) => option.id), ["Poodle"]);
  assert.deepEqual(flow.database.state.row.progress.documents, {});
});

test("a full agenda at the time of sending goes to REAGENDAR, and a pending item reloads the screen it was sent from", async () => {
  let remaining = 5;
  const flow = harness({ days: () => [agendaDay("10/12/2026", remaining), agendaDay("12/12/2026", 5)] });
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await enterTutorWithoutAddress(flow);
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal({ requestTypeIds: ["vaccine"] }));
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  const declaration = await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  assert.equal(declaration.screen, FlowScreen.DECLARATION);

  const notAccepted = await flow.exchange(FlowScreen.DECLARATION_TEXT, FlowAction.SUBMIT, { declarationAccepted: false });
  assert.equal(notAccepted.screen, FlowScreen.DECLARATION_TEXT);
  assert.match(notAccepted.data.aviso, /aceite a declaração/);

  remaining = 0;
  const reschedule = await flow.exchange(FlowScreen.DECLARATION_TEXT, FlowAction.SUBMIT, { declarationAccepted: true });
  assert.equal(reschedule.screen, FlowScreen.RESCHEDULE);
  assert.equal(reschedule.data.botao, "Enviar solicitação");
  assert.ok(reschedule.data.datas_indisponiveis.includes(DATE));
  assert.equal(flow.calls.created.length, 0);

  const done = await flow.exchange(FlowScreen.RESCHEDULE, FlowAction.RESCHEDULE_CONTINUE, { schedule: "2026-12-12" });
  assert.equal(done.screen, FlowScreen.DONE);
  assert.equal(flow.calls.created[0].body.preferredSchedule, "12/12/2026");
});

test("a refused registration keeps the person on the screen with the reason, and nothing is registered", async () => {
  const flow = harness({ createFailure: Object.assign(new Error("Tipo de solicitação inválido para o município."), { status: 400 }) });
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await enterTutorWithoutAddress(flow);
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal({ requestTypeIds: ["vaccine"] }));
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  const refused = await flow.exchange(FlowScreen.DECLARATION, FlowAction.SUBMIT, { declarationAccepted: true });
  assert.equal(refused.screen, FlowScreen.DECLARATION);
  assert.match(refused.data.aviso, /Tipo de solicitação inválido para o município\. Toque na seta/);
  assert.ok(flow.database.state.statements.includes("ROLLBACK"));
  assert.equal(flow.database.state.row.request_id, null);
});

test("an inactive municipality ends the Flow with its contact, and an unknown token is refused with 427", async () => {
  const flow = harness({ catalog: flowCatalog({ requestTypes: [] }) });
  const unavailable = await flow.send("INIT", "");
  assert.equal(unavailable.screen, FlowScreen.UNAVAILABLE);
  assert.match(unavailable.data.contato_texto, /\(00\) 0000-0000/);
  await assert.rejects(handleFlowPayload({ action: "INIT", flow_token: "unknown", data: {} }, { database: fakeSessionDatabase(null), now: () => NOW }),
    (error) => error.status === FlowHttpStatus.INVALID_TOKEN);
  assert.deepEqual(await handleFlowPayload({ action: "ping" }, {}), { data: { status: "active" } });
});

async function upToAgenda(flow, animalOverrides = {}) {
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await enterTutorWithoutAddress(flow);
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal(animalOverrides));
  return flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
}

test("back on the photo with every document answered, the Flow goes on to the declaration (the photo never leads to the review)", async () => {
  const flow = harness();
  await upToAgenda(flow);
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  const review = await flow.exchange(FlowScreen.DOCUMENT, FlowAction.DOCUMENT_CONTINUE, { documentId: "residence", documento: [flow.media.item] });
  assert.equal(review.screen, FlowScreen.DOCUMENT_REVIEW);
  const again = await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  assert.equal(again.screen, FlowScreen.DECLARATION);
  const missingFile = await flow.exchange(FlowScreen.DOCUMENT_REVIEW, FlowAction.DOCUMENT_REVIEW_CONTINUE, { trocar_documento: "residence" });
  assert.equal(missingFile.data.aviso, "Anexe o novo arquivo para trocar.");
});

test("a place no longer offered under its old key is still booked when the date has only one", async () => {
  const flow = harness();
  await upToAgenda(flow);
  const photo = await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE, scheduleOccurrenceKey: "rule:old:2026-12-10" });
  assert.equal(photo.screen, FlowScreen.PHOTO);
  assert.equal(flow.database.state.row.progress.booking.occurrenceKey, "rule:r1:10/12/2026");
});

test("a date with two places asks for the place, and an empty period asks for another month unless the agenda has no day at all", async () => {
  const twoPlaces = harness({ days: () => [agendaDay("10/12/2026", 5), agendaDay("10/12/2026", 3, { occurrenceKey: "rule:r2:2026-12-10", locationName: "Posto Norte" })] });
  await upToAgenda(twoPlaces);
  const places = await twoPlaces.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_DATE, { schedule: DATE });
  assert.equal(places.data.locais_visivel, true);
  assert.deepEqual(places.data.locais.map((option) => option.description), ["08:00 · 5 vagas", "08:00 · 3 vagas"]);
  const askPlace = await twoPlaces.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE, scheduleOccurrenceKey: "" });
  assert.equal(askPlace.data.aviso, "Escolha o local desta data.");

  // The municipality attends only in April: the first window (December to February) is empty.
  const later = harness({ days: ({ from, to }) => (from <= "2027-04-10" && "2027-04-10" <= to ? [agendaDay("10/04/2027", 5)] : []) });
  const empty = await upToAgenda(later);
  assert.equal(empty.data.calendario_visivel, false);
  assert.equal(empty.data.sem_vagas_visivel, true);
  assert.match(empty.data.contato_texto, /\(00\) 0000-0000/);
  const otherMonth = await later.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: "" });
  assert.equal(otherMonth.screen, FlowScreen.SCHEDULE);
  assert.match(otherMonth.data.aviso, /Escolha outro mês/);

  const none = harness({ days: () => [] });
  await upToAgenda(none);
  const unavailable = await none.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: "" });
  assert.equal(unavailable.screen, FlowScreen.UNAVAILABLE);
});

test("without a tutor, where the municipality sends no notices by phone, a phone alone does not reach the person", async () => {
  const flow = harness({ catalog: flowCatalog({ phoneEnabled: false }) });
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITHOUT_TUTOR });
  const phoneOnly = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES, phone: SESSION_PHONE, email: "" });
  assert.equal(phoneOnly.screen, FlowScreen.NOTICES);
  assert.match(phoneOnly.data.aviso, /ainda não envia avisos por celular\. Informe um e-mail/);
  const withEmail = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES, phone: SESSION_PHONE, email: "pessoa@example.test" });
  assert.equal(withEmail.screen, FlowScreen.ANIMAL);
});

test("the arrow back answers the screen before the one being left, also when the Meta does not name it", async () => {
  const flow = harness();
  await upToAgenda(flow);
  const notices = await flow.send("BACK", FlowScreen.ANIMAL, {});
  assert.equal(notices.screen, FlowScreen.NOTICES);
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  const document = await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  assert.equal(document.screen, FlowScreen.DOCUMENT);
  assert.equal((await flow.send("BACK", FlowScreen.DOCUMENT, {})).screen, FlowScreen.PHOTO);
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  await flow.exchange(FlowScreen.DOCUMENT, FlowAction.DOCUMENT_CONTINUE, { documentId: "residence", documento: [flow.media.item] });
  const backToDocument = await flow.send("BACK", "", {});
  assert.equal(backToDocument.screen, FlowScreen.DOCUMENT);
  assert.equal(backToDocument.data.doc_id, "residence");
});

const PREVIEW_TOKEN = "flows-builder-4df5c4a7";
const DEMO_PREVIEW = { enabled: true, municipalityId: MUNICIPALITY_ID };
const PREVIEW_DATE = "2026-12-16";

async function previewUpToDeclaration(flow, phone = BUILDER_PREVIEW_PHONE) {
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await enterTutorWithoutAddress(flow, phone);
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal());
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: PREVIEW_DATE });
  return flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
}

test("an issued draft session finishes once without registering a request or notifying a citizen", async () => {
  const catalog = flowCatalog();
  catalog.requestTypes = catalog.requestTypes.map((type) => ({ ...type, documents: [] }));
  catalog.settings = { ...catalog.settings, requestTypes: catalog.requestTypes, documentTypes: [] };
  const flow = harness({ row: { ...sessionRow(), simulated: true }, catalog, days: () => [agendaDay("16/12/2026", 5)] });
  assert.equal((await previewUpToDeclaration(flow, SESSION_PHONE)).screen, FlowScreen.DECLARATION);
  const done = await flow.send("data_exchange", undefined, { acao: FlowAction.SUBMIT, declarationAccepted: true });
  assert.equal(done.screen, FlowScreen.DONE);
  assert.match(done.data.protocolo, /^TESTE-/);
  assert.deepEqual(await flow.send("INIT", ""), done);
  assert.deepEqual(flow.calls.created, []);
  assert.deepEqual(flow.calls.notified, []);
  assert.equal(flow.database.state.row.request_id, null);
});

test("the preview of the Flow Builder is refused (427) unless it is switched on, and only its own token format enters it", async () => {
  const off = harness({ token: PREVIEW_TOKEN, row: null });
  await assert.rejects(off.send("INIT", ""), (error) => error.status === FlowHttpStatus.INVALID_TOKEN);
  assert.equal(off.database.state.row, null);
  const existing = harness({ token: PREVIEW_TOKEN, row: { ...sessionRow(), token_hash: hashFlowToken(PREVIEW_TOKEN), screen: FlowScreen.DECLARATION } });
  await assert.rejects(existing.send("data_exchange", undefined, { acao: FlowAction.SUBMIT, declarationAccepted: true }),
    (error) => error.status === FlowHttpStatus.INVALID_TOKEN);
  assert.deepEqual(existing.calls.created, []);
  const wrongFormat = harness({ token: "flows-builder-4df5-c4a7", row: null, preview: DEMO_PREVIEW });
  await assert.rejects(wrongFormat.send("INIT", ""), (error) => error.status === FlowHttpStatus.INVALID_TOKEN);
  const unknownMunicipality = harness({ token: PREVIEW_TOKEN, row: null, preview: { enabled: true, municipalityId: "22222222-2222-4222-8222-222222222222" } });
  await assert.rejects(unknownMunicipality.send("INIT", ""), (error) => error.status === FlowHttpStatus.INVALID_TOKEN);
  assert.deepEqual(readBuilderPreview({ WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN: "true", WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID: MUNICIPALITY_ID }), DEMO_PREVIEW);
  assert.equal(readBuilderPreview({ WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN: "1", WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID: MUNICIPALITY_ID }).enabled, false);
  assert.equal(readBuilderPreview({ WHATSAPP_FLOW_ALLOW_BUILDER_TOKEN: "true", WHATSAPP_FLOW_BUILDER_MUNICIPALITY_ID: "demo" }).enabled, false);
});

test("the builder submits a dog and a schedule with zero documents and stores a test protocol only in the session", async () => {
  const catalog = flowCatalog();
  catalog.requestTypes = catalog.requestTypes.map((type) => ({ ...type, documents: [] }));
  catalog.settings = { ...catalog.settings, requestTypes: catalog.requestTypes, documentTypes: [] };
  const flow = harness({ token: PREVIEW_TOKEN, row: null, preview: DEMO_PREVIEW, catalog,
    days: () => [agendaDay("16/12/2026", 5)], createFailure: new TypeError("The preview must stay out of official registration") });
  const declaration = await previewUpToDeclaration(flow);
  assert.equal(declaration.screen, FlowScreen.DECLARATION);
  assert.match(declaration.data.resumo, /16\/12\/2026 às 08:00/);
  assert.match(declaration.data.resumo, /Documentos enviados:\*\* 0/);
  assert.equal(flow.database.state.row.phone, BUILDER_PREVIEW_PHONE);
  assert.equal(flow.database.state.row.municipality_id, MUNICIPALITY_ID);
  assert.equal(flow.database.state.row.token_hash, hashFlowToken(PREVIEW_TOKEN));

  const submit = () => flow.send("data_exchange", undefined, { acao: FlowAction.SUBMIT, declarationAccepted: true });
  const done = await submit();
  assert.equal(done.screen, FlowScreen.DONE);
  assert.match(done.data.protocolo, /^TESTE-.+/);
  assert.equal(done.data.protocolo_texto, `Protocolo de teste: ${done.data.protocolo}`);
  assert.deepEqual(flow.database.state.row.progress, { completed: true, previewProtocol: done.data.protocolo });
  assert.deepEqual(flow.calls.created, []);
  assert.equal(flow.database.state.statements.includes("SAVEPOINT"), false);
  assert.deepEqual(flow.calls.notified, []);
  assert.equal(flow.database.state.row.request_id, null);
  assert.equal(flow.database.state.row.protocol, null);

  assert.deepEqual(await submit(), done);

  const reopened = await flow.send("INIT", "");
  assert.equal(reopened.screen, FlowScreen.START);
  assert.ok(!Object.hasOwn(reopened.data, "init_tutorship"));
  assert.deepEqual(flow.database.state.row.progress, {});
});

test("a registration retry logs its cause and SQL state without the exception's private details", async (t) => {
  const privateDetail = "private-test-email@example.test";
  const failure = Object.assign(new Error(privateDetail), { status: 500, code: "23503", detail: privateDetail });
  const warn = t.mock.method(console, "warn", () => {});
  const flow = harness({ createFailure: failure });
  await upToAgenda(flow, { requestTypeIds: ["vaccine"] });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  const retry = await flow.send("data_exchange", undefined, { acao: FlowAction.SUBMIT, declarationAccepted: true });
  assert.equal(retry.screen, FlowScreen.DECLARATION);
  assert.equal(retry.data.botao, "Tentar novamente");
  assert.equal(warn.mock.callCount(), 1);
  const [, entry] = warn.mock.calls[0].arguments;
  assert.equal(entry.cause, "request_creation_failed");
  assert.equal(entry.screen, FlowScreen.DECLARATION);
  assert.equal(entry.sqlState, "23503");
  assert.equal(entry.session, hashFlowToken(TOKEN).slice(0, 12));
  assert.ok(!JSON.stringify(entry).includes(privateDetail));
  assert.ok(!JSON.stringify(entry).includes(TOKEN));
  assert.deepEqual(flow.calls.notified, []);
});

test("photo and document retries log the media provider status without the file URL", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const flow = harness({ fetchImpl: async () => ({ ok: false, status: 503 }) });
  await upToAgenda(flow);
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  const photo = await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, { animal_photo: [flow.media.item] });
  assert.equal(photo.data.botao, "Tentar novamente");
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  const document = await flow.exchange(FlowScreen.DOCUMENT, FlowAction.DOCUMENT_CONTINUE, { documentId: "residence", documento: [flow.media.item] });
  assert.equal(document.data.botao, "Tentar novamente");
  const entries = warn.mock.calls.map(({ arguments: [, entry] }) => entry);
  assert.deepEqual(entries.map(({ cause, screen, status }) => ({ cause, screen, status })), [
    { cause: "media_download_failed", screen: FlowScreen.PHOTO, status: 503 },
    { cause: "media_download_failed", screen: FlowScreen.DOCUMENT, status: 503 },
  ]);
  assert.ok(!JSON.stringify(entries).includes(flow.media.item.cdn_url));
});

test("an expired preview session starts again, and an inactive demonstration municipality ends the preview with its contact", async () => {
  const expired = { ...sessionRow(), token_hash: hashFlowToken(PREVIEW_TOKEN), progress: { tutorship: AnimalTutorship.WITH_TUTOR }, expires_at: new Date("2026-11-01T00:00:00Z") };
  const flow = harness({ token: PREVIEW_TOKEN, row: expired, preview: DEMO_PREVIEW });
  const start = await flow.send("INIT", "");
  assert.equal(start.screen, FlowScreen.START);
  assert.equal(flow.database.state.row.phone, BUILDER_PREVIEW_PHONE);
  assert.ok(new Date(flow.database.state.row.expires_at) > NOW);

  const failing = harness({ token: PREVIEW_TOKEN, row: null, preview: DEMO_PREVIEW });
  const loadCatalogFailure = Object.assign(new Error("Município indisponível para esta operação."), { status: 400 });
  const unavailable = await handleFlowPayload({ action: "INIT", screen: "", data: {}, flow_token: PREVIEW_TOKEN },
    { database: failing.database, now: () => NOW, preview: DEMO_PREVIEW, loadCatalog: async () => { throw loadCatalogFailure; } });
  assert.equal(unavailable.screen, FlowScreen.UNAVAILABLE);
  assert.match(unavailable.data.contato_texto, /\(00\) 0000-0000/);
});
