import test from "node:test";
import assert from "node:assert/strict";
import { buildAccessEmail, buildAccreditationEmail, buildEmailPreview, buildNoticeEmail } from "../src/services/email-message.js";
import { AuthPurpose } from "../../shared/auth-contract.js";
import { AccreditationEmailUse, EmailUseKind, emailUses } from "../../shared/email-uses-contract.js";
import { NotificationEvent, NotificationLabel } from "../../shared/notification-contract.js";
import { RequestKind, RequestStatus } from "../../shared/request-contract.js";

const {
  REQUEST_REGISTERED, DOCUMENTS_REVIEWED, SCHEDULE_CONFIRMED, SCHEDULE_REMINDER, SCHEDULE_CHANGED, NO_SHOW, COMPLETED, REQUEST_REJECTED,
} = NotificationEvent;
const request = {
  protocol: "000123/2026", tutor_name: "Maria", schedule_date: "2026-11-20", schedule_location_name: "Unidade Municipal", schedule_address: "Rua A, 10",
  workflow_data: { scheduleTime: "09:00", rejectionReason: "Documentos ilegíveis" }, document_notice: { document: "Identidade", documentStatus: "Precisa de correção" },
  cpf: "52998224725", phone: "48999990000", tutor_email: "maria@example.test", notes: "internal note",
};
const protocol = { label: "Protocolo", value: "000123/2026" };
const visit = [protocol, { label: "Data", value: "20/11/2026" }, { label: "Horário", value: "09:00" }, { label: "Local", value: "Unidade Municipal" }];
const appointment = [...visit, { label: "Endereço", value: "Rua A, 10" }];
const team = "Se não foi você, fale com a equipe.";
const accreditation = { responsible_name: "Maria", protocol: "000123/2026", review_note: "Parecer interno" };

function exampleEmail(key, kind, notice = request) {
  if (Object.values(AccreditationEmailUse).includes(key)) return buildAccreditationEmail(key, accreditation);
  return kind === EmailUseKind.NOTICE ? buildNoticeEmail(key, notice) : buildAccessEmail(key, { name: "Maria", code: "123456", minutes: "10" });
}

test("every notice has its subject, the title of the message, the greeting, its own text and only its own data", () => {
  const expected = {
    [REQUEST_REGISTERED]: ["Recebemos sua solicitação", ["Recebemos sua solicitação.", "Ela está em análise e você vai receber um aviso a cada atualização."],
      [protocol, { label: "Data solicitada", value: "20/11/2026" }, { label: "Horário solicitado", value: "09:00" }, { label: "Local", value: "Unidade Municipal" }]],
    [DOCUMENTS_REVIEWED]: ["Atualização nos seus documentos", ["A equipe analisou os documentos da sua solicitação.", "Acesse o sistema para acompanhar."],
      [protocol, { label: "Documentos", value: "Identidade" }, { label: "Resultado", value: "Precisa de correção" }]],
    [SCHEDULE_CONFIRMED]: ["Seu agendamento foi confirmado", ["Seu agendamento foi confirmado. Confira os dados abaixo."], appointment],
    [SCHEDULE_REMINDER]: ["Lembrete: seu atendimento é amanhã", ["Seu atendimento é amanhã. Siga as orientações da equipe."], appointment],
    [SCHEDULE_CHANGED]: ["Seu agendamento foi alterado", ["Seu agendamento mudou. Confira os novos dados abaixo."], appointment],
    [NO_SHOW]: ["Registramos sua ausência no atendimento", ["Registramos o não comparecimento no atendimento. Para mais informações, fale com a equipe."], visit],
    [COMPLETED]: ["Seu atendimento foi concluído", ["Seu atendimento foi concluído."], [protocol]],
    [REQUEST_REJECTED]: ["Sua solicitação não foi aprovada", ["Seu pedido de procedimento foi analisado e não foi aprovado.", "Se tiver dúvidas, fale com a equipe do município."],
      [protocol, { label: "Motivo", value: "Documentos ilegíveis" }]],
  };
  for (const event of Object.values(NotificationEvent)) {
    const message = buildNoticeEmail(event, request);
    assert.deepEqual([message.subject, message.paragraphs, message.details], expected[event], event);
    assert.equal(message.title, NotificationLabel[event], event);
    assert.equal(message.greeting, "Olá, Maria.", event);
    for (const absent of ["code", "action_url", "action_label"]) assert.equal(Object.hasOwn(message, absent), false, `${event} ${absent}`);
    for (const secret of ["52998224725", "48999990000", "maria@example.test", "internal note"]) assert.equal(JSON.stringify(message).includes(secret), false, `${event} ${secret}`);
  }
});

test("the registration shows the confirmed visit once it is scheduled, and the tracking button only when there is a link", () => {
  const confirmed = buildNoticeEmail(REQUEST_REGISTERED, { ...request, status: RequestStatus.SCHEDULED });
  assert.equal(confirmed.paragraphs[1], "Seu agendamento está confirmado.");
  assert.deepEqual(confirmed.details, visit);
  const url = "https://system.example.test/?m=test-town&acessar";
  const tracked = buildNoticeEmail(REQUEST_REGISTERED, { ...request, access_link: { url } });
  assert.deepEqual([tracked.action_url, tracked.action_label], [url, "Acompanhar solicitação"]);
  assert.equal(Object.hasOwn(buildNoticeEmail(SCHEDULE_CONFIRMED, { ...request, access_link: { url } }), "action_url"), false);
});

test("a data row without a value stays out, and a notice without any data has no rows", () => {
  const bare = { tutor_name: "Maria", workflow_data: {} };
  assert.deepEqual(buildNoticeEmail(SCHEDULE_CONFIRMED, { ...bare, protocol: "000123/2026" }).details, [protocol]);
  assert.equal(Object.hasOwn(buildNoticeEmail(COMPLETED, bare), "details"), false);
  const withoutReason = buildNoticeEmail(REQUEST_REJECTED, { ...request, request_type: RequestKind.TRANSFER, workflow_data: {} });
  assert.equal(withoutReason.paragraphs[0], "Seu pedido de troca de tutor foi analisado e não foi aprovado.");
  assert.deepEqual(withoutReason.details, [protocol]);
});

test("a code goes in its block, with its validity in the text, and never in the other access messages", () => {
  const subjects = {
    [AuthPurpose.PASSWORD_RESET]: ["Código para redefinir sua senha", "redefinir sua senha"],
    [AuthPurpose.VERIFY_EMAIL]: ["Código para confirmar seu e-mail", "confirmar seu e-mail"],
    [AuthPurpose.REQUEST_TRACKING]: ["Código para seu primeiro acesso", "confirmar seu primeiro acesso"],
  };
  for (const [purpose, [subject, action]] of Object.entries(subjects)) {
    const message = buildAccessEmail(purpose, { name: "Maria", code: "012345", minutes: "10" });
    assert.deepEqual(message, {
      subject, title: NotificationLabel[purpose], greeting: "Olá, Maria.", code: "012345",
      paragraphs: [`Use o código abaixo para ${action}. Ele vale por 10 minutos.`, "Não compartilhe este código. Se você não fez esse pedido, ignore este e-mail."],
    }, purpose);
  }
  assert.match(buildAccessEmail(AuthPurpose.PASSWORD_RESET, { code: "012345", minutes: "1" }).paragraphs[0], /vale por 1 minuto\.$/);
  for (const purpose of [AuthPurpose.CONTACT_CHANGED, AuthPurpose.TUTOR_DATA_UPDATED]) {
    const message = buildAccessEmail(purpose, { name: "Maria", code: "012345", minutes: "10", changedFields: "telefone" });
    for (const absent of ["code", "details", "action_url"]) assert.equal(Object.hasOwn(message, absent), false, `${purpose} ${absent}`);
  }
});

test("the changed contacts are named, and the tutor data notice tells who changed them", () => {
  assert.deepEqual(buildAccessEmail(AuthPurpose.CONTACT_CHANGED, { name: "Maria", changedFields: "e-mail, telefone" }).paragraphs,
    ["Os seus contatos foram atualizados: e-mail, telefone.", team]);
  assert.deepEqual(buildAccessEmail(AuthPurpose.CONTACT_CHANGED, { name: "Maria", changedFields: "" }).paragraphs, ["Os seus contatos foram atualizados.", team]);
  const updated = buildAccessEmail(AuthPurpose.TUTOR_DATA_UPDATED, { name: "Maria" });
  assert.deepEqual([updated.subject, updated.paragraphs], ["Seus dados foram atualizados", ["A equipe atualizou os seus dados de cadastro.", "Se algo estiver errado, fale com a equipe."]]);
});

test("without a name the greeting is just Olá, and every e-mail message has a text", () => {
  assert.equal(buildAccessEmail(AuthPurpose.PASSWORD_RESET, { name: "  ", code: "012345", minutes: "10" }).greeting, "Olá.");
  assert.equal(buildNoticeEmail(COMPLETED, { protocol: "1/2026" }).greeting, "Olá.");
  for (const { key, kind } of emailUses) {
    const message = exampleEmail(key, kind);
    assert.ok(message.subject && message.title && message.paragraphs.length > 0, key);
  }
});

test("the screen preview of every message comes from the same texts, with example data and nothing of a link", () => {
  for (const { key, kind } of emailUses) {
    const preview = buildEmailPreview(key);
    const sent = exampleEmail(key, kind, { tutor_name: "Maria" });
    assert.deepEqual([preview.subject, preview.title, preview.greeting], [sent.subject, sent.title, "Olá, Maria."], key);
    assert.ok(preview.paragraphs.length > 0, key);
    assert.doesNotMatch(JSON.stringify(preview), /https?:/, key);
  }
  const registered = buildEmailPreview(REQUEST_REGISTERED);
  assert.equal(registered.actionLabel, "Acompanhar solicitação");
  assert.deepEqual(registered.details.map(({ label }) => label), ["Protocolo", "Data solicitada", "Horário solicitado", "Local"]);
  assert.deepEqual([registered.code, buildEmailPreview(COMPLETED).actionLabel], ["", ""]);
  assert.equal(buildEmailPreview(AuthPurpose.PASSWORD_RESET).code, "123456");
  assert.deepEqual(buildEmailPreview(AuthPurpose.TUTOR_DATA_UPDATED).details, []);
});
