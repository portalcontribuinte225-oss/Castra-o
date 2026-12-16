import test from "node:test";
import assert from "node:assert/strict";
import { validateIntake, receptionDocuments } from "../src/services/whatsapp-chat/intake.js";
import { createDrain, pilotMessage, messageStored, listenForMessages } from "../src/services/whatsapp-webhook/wake.js";
import { mergeProtectedWorkflow, prepareRequestSubmission } from "../src/services/request-submission.js";
import { assertRequiredDocumentsApproved } from "../src/services/documents/document-review-state.js";
import { prepareRequestDocuments } from "../src/services/documents/request-documents.js";
import { applyReception } from "../src/services/procedure-actions/procedure-reception.js";
import { parseProcedureActionInput } from "../src/services/procedure-actions/procedure-action-input.js";
import { ProcedureAction, ProcedureStatus } from "../../shared/request-procedure-contract.js";
import { WHATSAPP_INTAKE_KEY, receptionIntake, receptionSlotKey } from "../../shared/request-reception-contract.js";
import { AnimalTutorship } from "../../shared/request-tutorship-contract.js";
import { RequestOrigin } from "../../shared/request-contract.js";
import { MUNICIPALITY_ID as municipalityId, SESSION_PHONE, VALID_CPF, flowCatalog } from "./fixtures/whatsapp-flow.js";

const wabaId = "1128752859860519";
const settings = { ...flowCatalog().settings, whatsapp: { wabaId, start: {}, phoneNumberId: "23" } };
const animals = [{ name: "Luna", requestTypeIds: ["castration"], neighborhood: "Centro" }];
const body = { tutor: "Joana Teste", phone: SESSION_PHONE, animals, declarationAccepted: true,
  workflowData: { tutorship: AnimalTutorship.WITH_TUTOR, followUp: { enabled: false } } };
const intake = { from: "55" + SESSION_PHONE, to: "23", acknowledged: true, documents: receptionDocuments(settings, animals) };
const scope = { settings, origin: RequestOrigin.WHATSAPP, municipalityId, body, intake };
const db = (slug = "padrao") => ({ query: async (_, args) => {
  assert.equal(args[0], municipalityId);
  return { rows: [{ slug, id: municipalityId }] };
} });

test("only the configured direct chat can defer identity and documents", async () => {
  const marker = await validateIntake(db(), scope);
  assert.equal(marker.needsCpf, true);
  assert.equal(marker.documents.length, 2);
  await assert.rejects(validateIntake(db("another"), scope));
  for (const patch of [{ user: { id: "any" } }, { origin: RequestOrigin.PUBLIC }, { intake: { ...intake, to: "different" } },
    { body: { ...body, cpf: VALID_CPF } }, { intake: { ...intake, acknowledged: false } }, { intake: { ...intake, documents: [] } },
    { settings: { ...settings, whatsapp: { ...settings.whatsapp, start: { flowId: "123456789" } } } }]) {
    await assert.rejects(validateIntake(db(), { ...scope, ...patch }));
  }
  const workflow = { ...body.workflowData, [WHATSAPP_INTAKE_KEY]: marker };
  assert.throws(() => prepareRequestSubmission({ ...scope, workflow }), /CPF/);
  const submitted = prepareRequestSubmission({ ...scope, workflow, atReception: true });
  assert.equal(submitted.cpf, null);
  assert.equal(submitted.workflow[WHATSAPP_INTAKE_KEY], undefined);
  assert.equal(mergeProtectedWorkflow({}, workflow)[WHATSAPP_INTAKE_KEY], undefined);
  assert.deepEqual(mergeProtectedWorkflow(workflow, { [WHATSAPP_INTAKE_KEY]: null }), workflow);
  const files = { settings, body: { ...body, request_type: submitted.requestType, animals: submitted.animals } };
  await assert.rejects(prepareRequestDocuments(null, files), /Anexe/);
  assert.deepEqual(await prepareRequestDocuments(null, { ...files, atReception: true }), []);
  await assert.rejects(prepareRequestDocuments(null, { ...files, body: { ...files.body, declarationAccepted: false }, atReception: true }), /declaração/);
});

test("arrival requires originals and a validated tutor CPF, never puts it in history or workflow", async () => {
  const marker = await validateIntake(db(), scope);
  const request = { origin: RequestOrigin.WHATSAPP, municipality_id: municipalityId, phone: SESSION_PHONE, request_type: "Castração",
    workflow_data: { [WHATSAPP_INTAKE_KEY]: marker, assignedSectorId: "sector", assignedUserId: "staff" } };
  assert.equal(receptionIntake({ ...request, municipality_id: "other" }), null);
  assert.equal(receptionIntake({ ...request, origin: RequestOrigin.PUBLIC }), null);
  const now = new Date("2026-12-16T15:00:00.000Z");
  const schedule = { date: "16/12/2026", slotTime: "09:00" };
  const scheduled = [{ id: "animal", procedures: [{ schedule, requestTypeId: "castration", status: ProcedureStatus.SCHEDULED }] }];
  const stamp = { updatedAt: now.toISOString(), updatedBy: "staff" };
  const events = [];
  const receive = answer => {
    const input = parseProcedureActionInput({ action: ProcedureAction.REGISTER_ARRIVAL, expectedUpdatedAt: "",
      data: { animalIndex: 0, slotKey: receptionSlotKey(schedule), intake: answer } });
    return applyReception({ request, now, stamp, settings, animals: scheduled, input, addEvent: (...event) => events.push(event) });
  };
  assert.throws(() => assertRequiredDocumentsApproved(settings, { ...request, origin: RequestOrigin.PUBLIC }, scheduled), /documentos/);
  assert.doesNotThrow(() => assertRequiredDocumentsApproved(settings, request, scheduled));
  assert.throws(() => receive(), /documentos/);
  assert.throws(() => receive({ documentsChecked: true }), /celular/);
  assert.throws(() => receive({ documentsChecked: true, phoneChecked: true, cpf: "00000000000" }), /CPF/);
  assert.equal(events.length, 0);
  const result = receive({ documentsChecked: true, phoneChecked: true, cpf: VALID_CPF });
  assert.equal(result.cpf, VALID_CPF);
  assert.equal(receptionIntake(result).checkedBy, "staff");
  assert.ok(!JSON.stringify([events, result.workflow_data]).includes(VALID_CPF));
  marker.needsCpf = false;
  assert.equal(receive({ documentsChecked: true }).cpf, undefined);
});

test("the local wakeup ignores status updates and other accounts and coalesces overlapping drains", async () => {
  const payload = (id, value) => Buffer.from(JSON.stringify({ entry: [{ id, changes: [{ field: "messages", value }] }] }));
  const message = { messages: [{ type: "text" }] };
  assert.equal(pilotMessage(payload(wabaId, { statuses: [{}] })), false);
  assert.equal(pilotMessage(payload("other", message)), false);
  assert.equal(pilotMessage(Buffer.from("{")), false);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  let calls = 0;
  const wake = createDrain(async () => { calls++; await waiting; }, assert.fail);
  listenForMessages(wake);
  try {
    const first = wake();
    messageStored(payload(wabaId, message));
    messageStored(payload(wabaId, message));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1);
    release();
    await first;
    assert.equal(calls, 2);
  } finally {
    listenForMessages(undefined);
  }
});
