import test from "node:test";
import assert from "node:assert/strict";
import { handleFlowPayload } from "../src/services/whatsapp-flow/flow-handler.js";
import { hashFlowToken } from "../src/services/whatsapp-flow/flow-session.js";
import { CepLookupStatus } from "../src/services/cep-lookup.js";
import { FlowAction, FlowHttpStatus, FlowScreen, NoticesAnswer } from "../src/services/whatsapp-flow/flow-contract.js";
import { DocumentReviewStatus } from "../../shared/document-reuse-contract.js";
import { RequestOrigin } from "../../shared/request-contract.js";
import { AnimalTutorship } from "../../shared/request-tutorship-contract.js";
import { MUNICIPALITY_ID, PNG, SCREEN_DATA_KEYS, SESSION_PHONE, VALID_CPF, agendaDay, encryptFlowMedia, fakeFetch, fakeSessionDatabase, flowCatalog } from "./fixtures/whatsapp-flow.js";

const TOKEN = "flow-token-for-tests";
const NOW = new Date("2026-12-01T12:00:00Z");
const DATE = "2026-12-10";

function harness({ catalog = flowCatalog(), days = () => [agendaDay("10/12/2026", 5)], analysis = { status: DocumentReviewStatus.APPROVED, aiVerdict: "approved", message: "Documento confirmado.", confidence: 0.9 }, createFailure = null } = {}) {
  const database = fakeSessionDatabase({ token_hash: hashFlowToken(TOKEN), municipality_id: MUNICIPALITY_ID, phone: SESSION_PHONE, progress: {},
    screen: null, request_id: null, protocol: null, expires_at: new Date("2026-12-04T12:00:00Z") });
  const media = encryptFlowMedia(PNG);
  const calls = { created: [], notified: [], analysed: 0 };
  const deps = {
    database, now: () => NOW, fetchImpl: fakeFetch(new Map([[media.item.cdn_url, media.file]])),
    lookupCep: async () => ({ status: CepLookupStatus.FOUND, address: { address: "Rua das Flores", neighborhood: "centro", city: "Cidade Teste", state: "SC" } }),
    analyseDocument: async () => { calls.analysed += 1; return analysis; },
    loadCatalog: async () => catalog,
    getAvailability: async () => ({ days: days() }),
    createRequest: async (_client, input) => {
      if (createFailure) throw createFailure;
      calls.created.push(input);
      return { id: "33333333-3333-4333-8333-333333333333", protocol: "000001/2026" };
    },
    notifyRegistered: (request) => calls.notified.push(request.protocol),
  };
  const send = async (action, screen, data = {}) => {
    const response = await handleFlowPayload({ version: "3.0", action, screen, data, flow_token: TOKEN }, deps);
    assert.deepEqual(Object.keys(response.data).sort(), SCREEN_DATA_KEYS[response.screen], `dados da tela ${response.screen}`);
    return response;
  };
  const exchange = (screen, acao, data = {}) => send("data_exchange", screen, { acao, ...data });
  return { send, exchange, database, calls, media };
}

const animal = (overrides = {}) => ({ requestTypeIds: ["castration"], species: "Cão", sex: "Macho", breedType: "Indefinida", breedDescription: "",
  breedDescription_texto: "", size: "Pequeno", neighborhood: "Centro", neighborhood_texto: "", name: "Pipoca", coat: "", age: "", dewormed: "sim",
  vaccinated: "", illnessHistory: "nao", food: "sim", ...overrides });
const tutor = (overrides = {}) => ({ tutor: "Pessoa Teste", cpf: VALID_CPF, phone: SESSION_PHONE, email: "", cep: "", address: "", neighborhood: "", neighborhood_texto: "", city: "", state: "", ...overrides });

test("a request with a tutor goes from the first screen to the protocol, through the site's registration and only once", async () => {
  const flow = harness();
  const start = await flow.send("INIT", "");
  assert.equal(start.screen, FlowScreen.START);
  assert.match(start.data.intro, /Cidade Teste/);
  assert.equal(start.data.aviso_visivel, false);
  assert.equal(start.data.aviso, "-");

  const tutorScreen = await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  assert.equal(tutorScreen.screen, FlowScreen.TUTOR);
  assert.equal(tutorScreen.data.init_phone, SESSION_PHONE);
  assert.equal(tutorScreen.data.bairro_lista_visivel, true);

  const wrongCpf = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, tutor({ cpf: "11111111111" }));
  assert.equal(wrongCpf.screen, FlowScreen.TUTOR);
  assert.equal(wrongCpf.data.err_cpf, "CPF inválido");
  assert.equal(wrongCpf.data.aviso, "Informe um CPF válido.");
  assert.equal(wrongCpf.data.init_tutor, "Pessoa Teste");

  const cep = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_FIND_CEP, tutor({ cep: "88000000" }));
  assert.equal(cep.data.init_address, "Rua das Flores");
  assert.equal(cep.data.init_neighborhood, "Centro");

  const notices = await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, tutor({ email: "pessoa@example.test", neighborhood: "Centro" }));
  assert.equal(notices.screen, FlowScreen.NOTICES);
  assert.equal(notices.data.sem_tutor, false);

  const form = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.YES });
  assert.equal(form.screen, FlowScreen.ANIMAL);
  assert.equal(form.data.modo_form, true);
  assert.equal(form.data.botao, "Salvar este animal");
  assert.deepEqual(form.data.procedimentos.map((option) => option.description), ["Gratuito", "Com taxa municipal"]);

  const missing = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal({ requestTypeIds: [] }));
  assert.equal(missing.data.aviso, "Escolha ao menos um procedimento do animal.");
  const listed = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal());
  assert.equal(listed.data.modo_form, false);
  assert.match(listed.data.lista_texto, /Pipoca/);

  const repeated = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "repetir" });
  assert.equal(repeated.data.init_species, "Cão");
  assert.deepEqual(repeated.data.init_requestTypeIds, ["castration"]);
  assert.equal(repeated.data.init_name, "");
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal({ name: "Bolinha", sex: "Fêmea" }));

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
  assert.equal(created.body.phone, SESSION_PHONE);
  assert.equal(created.body.preferredSchedule, "10/12/2026");
  assert.equal(created.body.workflowData.scheduleSlotTime, "08:00");
  assert.deepEqual(created.body.workflowData.followUp, { enabled: true, email: "pessoa@example.test", phone: SESSION_PHONE });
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
  const form = await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO, phone: SESSION_PHONE, email: "" });
  assert.equal(form.screen, FlowScreen.ANIMAL);
});

test("changing the procedures after the documents drops them and the acceptance, as on the site", async () => {
  const flow = harness();
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, tutor());
  await flow.exchange(FlowScreen.NOTICES, FlowAction.NOTICES_CONTINUE, { notify: NoticesAnswer.NO });
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_SAVE, animal());
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "continuar" });
  await flow.exchange(FlowScreen.SCHEDULE, FlowAction.SCHEDULE_CONTINUE, { schedule: DATE });
  await flow.exchange(FlowScreen.PHOTO, FlowAction.PHOTO_CONTINUE, {});
  await flow.exchange(FlowScreen.DOCUMENT, FlowAction.DOCUMENT_CONTINUE, { documentId: "residence", documento: [flow.media.item] });
  assert.ok(flow.database.state.row.progress.documents.residence);

  const back = await flow.send("BACK", FlowScreen.ANIMAL, {});
  assert.equal(back.data.modo_form, false);
  await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_LIST, { escolha: "editar", animal: "animal_1" });
  const changed = await flow.exchange(FlowScreen.ANIMAL, FlowAction.ANIMAL_PROCEDURES, animal({ requestTypeIds: ["castration", "vaccine"], breedType: "Definida", breedDescription: "Vira-lata" }));
  assert.match(changed.data.aviso, /Os procedimentos mudaram/);
  // The vaccine links only the Poodle: the breed chosen before is cleared.
  assert.equal(changed.data.init_breedDescription, "");
  assert.deepEqual(changed.data.racas.map((option) => option.id), ["Poodle"]);
  assert.deepEqual(flow.database.state.row.progress.documents, {});
});

test("a full agenda at the time of sending goes to REAGENDAR, and a pending item reloads the screen it was sent from", async () => {
  let remaining = 5;
  const flow = harness({ days: () => [agendaDay("10/12/2026", remaining), agendaDay("12/12/2026", 5)] });
  await flow.send("INIT", "");
  await flow.exchange(FlowScreen.START, FlowAction.START_CONTINUE, { tutorship: AnimalTutorship.WITH_TUTOR });
  await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, tutor());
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
  await flow.exchange(FlowScreen.TUTOR, FlowAction.TUTOR_CONTINUE, tutor());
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
