import { WARNING_TEMPLATE_USE } from "../../shared/attendance-automation-contract.js";
import { ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE, ATTENDANCE_RESUME_TEMPLATE_USE } from "../../shared/whatsapp-attendance-contract.js";
import { ADOPTION_VISIT_TEMPLATE_USE } from "../../shared/adoption-contract.js";
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import whatsappTemplateRoutes from "../src/routes/whatsapp-templates.js";
import { pool } from "../src/db/index.js";
import { AuthPurpose } from "../../shared/auth-contract.js";
import { DeliveryCode, NotificationEvent } from "../../shared/notification-contract.js";
import {
  WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY, WHATSAPP_CATALOG_CONFIG_KEY, WHATSAPP_TEMPLATE_LINKS_CONFIG_KEY, WhatsappTemplateField, activateTemplate,
  deactivateTemplate, getWhatsappUse, isWhatsappTemplateUsable, normalizeActiveTemplates, normalizeTemplateLinks, parseWhatsappTemplateName,
  recognizeWhatsappTemplate, templateFields, templateLinkIssue, whatsappUses, whatsappUsesForCategory,
} from "../../shared/whatsapp-templates-contract.js";
import { buildTemplateRows, resolveActiveTemplate, setWhatsappTemplateActive, setWhatsappTemplateLink } from "../src/services/whatsapp-active-templates.js";
import { registerTestSession, resolveTestSession } from "./fixtures/session-user.js";
import { permissionConfigs, permissionGroup } from "./fixtures/permission-groups.js";

const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY_ID = "22222222-2222-4222-8222-222222222222";
const ADMIN = { id: "33333333-3333-4333-8333-333333333333", role: "admin_municipal", municipalityId: MUNICIPALITY_ID };
const STAFF = { id: "44444444-4444-4444-8444-444444444444", role: "analista", municipalityId: MUNICIPALITY_ID };
const PERMITTED = { id: "88888888-8888-4888-8888-888888888888", role: "analista", municipalityId: MUNICIPALITY_ID };
const clientFetch = globalThis.fetch;

const entry = (name, overrides = {}) => ({
  name, language: "pt_BR", status: "APPROVED", category: "UTILITY", parameterFormat: "POSITIONAL", hasBody: true,
  bodyVariables: 5, bodySequential: true, header: "TEXT", buttons: [], extraComponents: false, ...overrides,
});
const confirmation = (overrides) => entry("castracao_agendamento_confirmado", overrides);
const retiredCancellation = () => entry("castracao_agendamento_cancelado", { bodyVariables: 3 });
const noShowByOwnName = (overrides) => entry("castracao_nao_comparecimento", { bodyVariables: 3, bodyText: "Olá {{1}}, sentimos sua falta em {{2}} às {{3}}.", ...overrides });
const authentication = (overrides) => entry("castracao_codigo_recuperacao_senha", { category: "AUTHENTICATION", bodyVariables: 1, header: "NONE", buttons: ["OTP_COPY_CODE"], ...overrides });
const catalogOf = (...templates) => ({ syncedAt: "2026-11-15T10:00:00.000Z", templates });

function fakeDatabase(initial = {}) {
  const store = new Map(Object.entries(initial));
  const calls = [];
  const query = async (sql, values = []) => {
    calls.push({ sql, values });
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql) || sql.includes("pg_advisory_xact_lock")) return { rows: [] };
    if (sql.includes("SELECT value FROM config")) {
      const value = store.get(`${values[0]}:${values[1]}`);
      return { rows: value === undefined ? [] : [{ value }] };
    }
    if (sql.includes("INSERT INTO config")) { store.set(`${values[0]}:${values[1]}`, JSON.parse(values[2])); return { rows: [] }; }
    if (sql.includes("INSERT INTO audit_logs")) return { rows: [] };
    throw new Error("Unexpected test database operation");
  };
  return { store, calls, query, connect: async () => ({ query, release() {} }) };
}

const withCatalog = (municipality, templates, active) => ({
  [`${WHATSAPP_CATALOG_CONFIG_KEY}:${municipality}`]: catalogOf(...templates),
  ...(active ? { [`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:${municipality}`]: { active } } : {}),
});

test("every use has a unique key and the notice keys are the notification events", () => {
  const keys = whatsappUses.map(({ key }) => key);
  assert.equal(new Set(keys).size, keys.length);
  for (const event of Object.values(NotificationEvent)) assert.ok(getWhatsappUse(event), event);
  assert.equal(getWhatsappUse(AuthPurpose.VERIFY_EMAIL), null);
  assert.deepEqual(getWhatsappUse(NotificationEvent.NO_SHOW).fields, ["tutor_name", "schedule_date", "schedule_time"]);
  assert.equal(whatsappUses.some((use) => use.fields?.includes("phone")), false);
});

test("template names follow castracao_<part> with an optional version suffix", () => {
  assert.equal(parseWhatsappTemplateName("castracao_agendamento_cancelado"), "agendamento_cancelado");
  assert.equal(parseWhatsappTemplateName("castracao_agendamento_cancelado_v2"), "agendamento_cancelado");
  assert.equal(parseWhatsappTemplateName("castracao_codigo_verificacao_v12"), "codigo_verificacao");
  for (const name of ["cancelamento", "Castracao_cancelamento", "castracao_", "castracao_cancel-amento", "castracao_agendamento_cancelado v2", undefined, 7]) {
    assert.equal(parseWhatsappTemplateName(name), null, String(name));
  }
});

test("each agenda and completion notice is recognized with the number of variables it expects", () => {
  const cases = [
    [confirmation(), NotificationEvent.SCHEDULE_CONFIRMED],
    [entry("lembrete_agendamento_procedimento"), NotificationEvent.SCHEDULE_REMINDER],
    [entry("castracao_lembrete_agendamento_procedimento"), NotificationEvent.SCHEDULE_REMINDER],
    [entry("castracao_agendamento_alterado"), NotificationEvent.SCHEDULE_CHANGED],
    [noShowByOwnName(), NotificationEvent.NO_SHOW],
    [entry("castracao_atendimento_concluido", { bodyVariables: 2 }), NotificationEvent.COMPLETED],
    [entry("castracao_solicitacao_indeferida", { bodyVariables: 2 }), NotificationEvent.REQUEST_REJECTED],
    [entry("castracao_documentos_analisados", { bodyVariables: 4 }), NotificationEvent.DOCUMENTS_REVIEWED],
    [noShowByOwnName({ name: "castracao_nao_comparecimento_v2" }), NotificationEvent.NO_SHOW],
  ];
  for (const [template, event] of cases) assert.deepEqual(recognizeWhatsappTemplate(template), { uses: [event], reason: "" }, template.name);
  assert.equal(isWhatsappTemplateUsable(entry("lembrete_agendamento_procedimento", { status: "PENDING" }), NotificationEvent.SCHEDULE_REMINDER), false);
});

test("a template serves only the message its name names, with former names left out", () => {
  const former = ["castracao_confirmacao_agendamento", "castracao_reagendamento", "castracao_cancelamento", "castracao_indeferimento",
    "castracao_nao_compareceu", "castracao_confirmacao_cadastro", "castracao_documentos_deferidos", "castracao_documentos_indeferidos",
    "castracao_documentos_conferidos"];
  for (const name of former) {
    for (const bodyVariables of [1, 2, 3, 5]) assert.deepEqual(recognizeWhatsappTemplate(entry(name, { bodyVariables })).uses, [], name);
    assert.match(recognizeWhatsappTemplate(entry(name)).reason, /nome não indica/, name);
  }
  for (const name of ["castracao_codigo", "castracao_codigo_verificacao"]) assert.deepEqual(recognizeWhatsappTemplate(authentication({ name })).uses, [], name);
});

test("a template outside the convention is not recognized and says why", () => {
  assert.match(recognizeWhatsappTemplate(entry("lembrete_atendimento")).reason, /nome não indica/);
  assert.match(recognizeWhatsappTemplate(entry("castracao_outra_coisa")).reason, /nome não indica/);
  assert.match(recognizeWhatsappTemplate(entry("castracao_agendamento_cancelado_final")).reason, /nome não indica/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ bodyVariables: 4 })).reason, /4 variável\(is\).*esperado é 3/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ parameterFormat: "NAMED" })).reason, /com nome/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ bodySequential: false })).reason, /sequência/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ hasBody: false })).reason, /corpo/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ header: "MEDIA" })).reason, /Cabeçalho/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ header: "TEXT_VARIABLE" })).reason, /Cabeçalho/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ extraComponents: true })).reason, /componentes/);
  for (const button of ["URL_VARIABLE", "OTP_COPY_CODE", "OTP_OTHER", "OTHER"]) assert.match(recognizeWhatsappTemplate(noShowByOwnName({ buttons: [button] })).reason, /Botão/);
  assert.deepEqual(recognizeWhatsappTemplate(noShowByOwnName({ buttons: ["QUICK_REPLY", "PHONE_NUMBER", "URL"] })).uses, [NotificationEvent.NO_SHOW]);
  assert.deepEqual(recognizeWhatsappTemplate(null), { uses: [], reason: "O nome não indica um aviso do sistema." });
});

test("each code has its own authentication template with the copy-code button", () => {
  const codes = [
    ["castracao_codigo_recuperacao_senha", AuthPurpose.PASSWORD_RESET],
    ["castracao_codigo_confirmacao_contato", AuthPurpose.VERIFY_PHONE],
    ["castracao_codigo_acesso_solicitacao", AuthPurpose.REQUEST_TRACKING],
  ];
  for (const [name, use] of codes) {
    assert.deepEqual(recognizeWhatsappTemplate(authentication({ name })), { uses: [use], reason: "" }, name);
    assert.deepEqual(recognizeWhatsappTemplate(authentication({ name: `${name}_v2` })).uses, [use], name);
  }
  assert.match(recognizeWhatsappTemplate(authentication({ category: "UTILITY" })).reason, /autenticação/);
  assert.match(recognizeWhatsappTemplate(authentication({ buttons: [] })).reason, /copiar código/);
  assert.match(recognizeWhatsappTemplate(authentication({ buttons: ["OTP_OTHER"] })).reason, /copiar código/);
  assert.match(recognizeWhatsappTemplate(authentication({ bodyVariables: 2 })).reason, /esperado é 1/);
});

test("contact-changed and registered-request templates are recognized by their own variable counts, and the initial password is gone", () => {
  const contactChanged = (overrides) => entry("castracao_contato_alterado", { bodyVariables: 1, ...overrides });
  assert.deepEqual(recognizeWhatsappTemplate(contactChanged()).uses, [AuthPurpose.CONTACT_CHANGED]);
  assert.deepEqual(recognizeWhatsappTemplate(contactChanged({ name: "castracao_contato_alterado_v2" })).uses, [AuthPurpose.CONTACT_CHANGED]);
  assert.match(recognizeWhatsappTemplate(contactChanged({ bodyVariables: 2 })).reason, /esperado é 1/);
  for (const category of ["AUTHENTICATION", "MARKETING"]) assert.match(recognizeWhatsappTemplate(contactChanged({ category })).reason, /utilidade/);
  assert.deepEqual(recognizeWhatsappTemplate(entry("castracao_solicitacao_registrada", { bodyVariables: 2 })).uses, [NotificationEvent.REQUEST_REGISTERED]);
  assert.deepEqual(recognizeWhatsappTemplate(entry("castracao_confirmacao_cadastro", { bodyVariables: 2 })).uses, []);
  assert.match(recognizeWhatsappTemplate(entry("castracao_solicitacao_registrada", { bodyVariables: 1 })).reason, /esperado é 2/);
  assert.deepEqual(getWhatsappUse(NotificationEvent.REQUEST_REGISTERED).fields, ["protocol", "notification_message"]);
  assert.deepEqual(recognizeWhatsappTemplate(entry("castracao_senha_inicial", { bodyVariables: 2 })).uses, []);
});

test("the staff tutor edit template is recognized with the tutor name as its only variable", () => {
  const template = entry("castracao_dados_tutor_alterados", { bodyVariables: 1, buttons: ["URL"] });
  const purpose = AuthPurpose.TUTOR_DATA_UPDATED;
  assert.deepEqual(recognizeWhatsappTemplate(template), { uses: [purpose], reason: "" });
  assert.deepEqual(templateFields(purpose), [WhatsappTemplateField.TUTOR_NAME]);
  assert.equal(templateLinkIssue(template, purpose, [WhatsappTemplateField.TUTOR_NAME]), "");
  assert.match(templateLinkIssue(template, purpose, [WhatsappTemplateField.CHANGED_FIELDS]), /variável/i);
  assert.match(recognizeWhatsappTemplate({ ...template, category: "MARKETING" }).reason, /utilidade/);
});

test("only approved templates that keep their structure are usable for a use", () => {
  assert.equal(isWhatsappTemplateUsable(confirmation(), NotificationEvent.SCHEDULE_CONFIRMED), true);
  for (const status of ["PENDING", "PAUSED", "DISABLED", "REJECTED", "NOT_FOUND"]) assert.equal(isWhatsappTemplateUsable(confirmation({ status }), NotificationEvent.SCHEDULE_CONFIRMED), false);
  assert.equal(isWhatsappTemplateUsable(confirmation(), NotificationEvent.SCHEDULE_CHANGED), false);
  assert.equal(isWhatsappTemplateUsable(confirmation({ bodyVariables: 3 }), NotificationEvent.SCHEDULE_CONFIRMED), false);
  assert.equal(isWhatsappTemplateUsable(null, NotificationEvent.SCHEDULE_CONFIRMED), false);
});

test("the active list keeps only known uses with a valid identity and turning on replaces the previous template", () => {
  const stored = normalizeActiveTemplates({ active: {
    [NotificationEvent.NO_SHOW]: { name: " castracao_nao_comparecimento ", language: "pt_BR", extra: "x" },
    schedule_cancelled: { name: "castracao_agendamento_cancelado", language: "pt_BR" },
    [NotificationEvent.COMPLETED]: { name: "", language: "pt_BR" },
    [NotificationEvent.SCHEDULE_CHANGED]: { name: "castracao_agendamento_alterado" },
    unknown_use: { name: "a", language: "pt_BR" },
    [AuthPurpose.VERIFY_EMAIL]: { name: "a", language: "pt_BR" },
  } });
  assert.deepEqual(stored, { [NotificationEvent.NO_SHOW]: { name: "castracao_nao_comparecimento", language: "pt_BR" } });
  assert.deepEqual(normalizeActiveTemplates(null), {});
  assert.deepEqual(normalizeActiveTemplates({ active: [] }), {});
  const replaced = activateTemplate(stored, noShowByOwnName({ name: "castracao_nao_comparecimento_v2" }));
  assert.deepEqual(replaced, { [NotificationEvent.NO_SHOW]: { name: "castracao_nao_comparecimento_v2", language: "pt_BR" } });
  const code = activateTemplate(replaced, authentication());
  assert.deepEqual(Object.keys(code).sort(), [AuthPurpose.PASSWORD_RESET, NotificationEvent.NO_SHOW].sort());
  const codes = activateTemplate(code, authentication({ name: "castracao_codigo_acesso_solicitacao" }));
  assert.equal(codes[AuthPurpose.PASSWORD_RESET].name, "castracao_codigo_recuperacao_senha");
  assert.equal(codes[AuthPurpose.REQUEST_TRACKING].name, "castracao_codigo_acesso_solicitacao");
  assert.equal(codes[AuthPurpose.VERIFY_PHONE], undefined);
  assert.deepEqual(deactivateTemplate(code, "castracao_codigo_recuperacao_senha", "pt_BR"), replaced);
  assert.deepEqual(deactivateTemplate(code, "other", "pt_BR"), code);
  assert.deepEqual(activateTemplate(stored, entry("lembrete")), stored);
});

test("the template list shows status, recognized use, order of variables and what can be turned on", () => {
  const catalog = catalogOf(authentication(), retiredCancellation(), noShowByOwnName(), noShowByOwnName({ name: "castracao_nao_comparecimento_v2", status: "PENDING" }), entry("lembrete_atendimento"), confirmation());
  const active = { [NotificationEvent.SCHEDULE_CONFIRMED]: { name: "castracao_agendamento_confirmado", language: "pt_BR" } };
  const rows = Object.fromEntries(buildTemplateRows(catalog, active).map((row) => [row.name, row]));
  assert.equal(rows.castracao_agendamento_confirmado.active, true);
  assert.equal(rows.castracao_agendamento_confirmado.canActivate, true);
  assert.equal(rows.castracao_agendamento_confirmado.label, "Agendamento confirmado");
  assert.deepEqual(rows.castracao_agendamento_confirmado.variables, ["Nome do tutor", "Data do agendamento", "Horário do agendamento", "Local do atendimento", "Protocolo"]);
  assert.equal(rows.castracao_agendamento_cancelado, undefined);
  assert.equal(rows.castracao_nao_comparecimento.active, false);
  assert.equal(rows.castracao_nao_comparecimento.canActivate, true);
  assert.equal(rows.castracao_nao_comparecimento_v2.canActivate, false);
  assert.equal(rows.castracao_nao_comparecimento_v2.status, "PENDING");
  assert.equal(rows.castracao_codigo_recuperacao_senha.label, "Recuperação de senha");
  assert.deepEqual(rows.castracao_codigo_recuperacao_senha.uses, [AuthPurpose.PASSWORD_RESET]);
  assert.deepEqual(rows.castracao_codigo_recuperacao_senha.variables, ["Código de verificação"]);
  assert.equal(rows.lembrete_atendimento.label, "");
  assert.match(rows.lembrete_atendimento.reason, /nome não indica/);
  assert.equal(rows.lembrete_atendimento.canActivate, false);
  assert.equal(Object.values(rows).some((row) => row.variables.some((label) => /telefone|cpf/i.test(label))), false);
});

test("an active template that disappeared from Meta or lost its structure stays visible so it can be turned off", () => {
  const active = {
    [NotificationEvent.NO_SHOW]: { name: "castracao_nao_comparecimento", language: "pt_BR" },
    [NotificationEvent.SCHEDULE_CONFIRMED]: { name: "castracao_agendamento_confirmado", language: "pt_BR" },
  };
  const rows = buildTemplateRows(catalogOf(confirmation({ bodyVariables: 2 })), active);
  const changed = rows.find((row) => row.name === "castracao_agendamento_confirmado");
  assert.equal(changed.active, true);
  assert.equal(changed.canActivate, false);
  assert.match(changed.reason, /esperado é 5/);
  const removed = rows.find((row) => row.name === "castracao_nao_comparecimento");
  assert.deepEqual({ status: removed.status, active: removed.active, canActivate: removed.canActivate, label: removed.label }, { status: "NOT_FOUND", active: true, canActivate: false, label: "Não comparecimento" });
});

test("turning a template on requires it in the catalog, recognized and approved, and replaces the previous version", async () => {
  const database = fakeDatabase(withCatalog("municipality-a", [noShowByOwnName(), noShowByOwnName({ name: "castracao_nao_comparecimento_v2" }), noShowByOwnName({ name: "castracao_nao_comparecimento_v3", status: "PAUSED" }), entry("lembrete_atendimento")]));
  const turn = (name, active = true, extra = {}) => setWhatsappTemplateActive({ municipalityId: "municipality-a", name, language: "pt_BR", active, database, ...extra });
  await assert.rejects(turn("castracao_inexistente"), { status: 400, message: /Sincronize/ });
  await assert.rejects(turn("lembrete_atendimento"), { status: 400, message: /nome não indica/ });
  await assert.rejects(turn("castracao_nao_comparecimento_v3"), { status: 400, message: /aprovados/ });
  await assert.rejects(turn("castracao_nao_comparecimento", "yes"), { status: 400 });
  await assert.rejects(turn("", true), { status: 400 });
  assert.equal(database.store.has(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:municipality-a`), false);
  const first = await turn("castracao_nao_comparecimento", true, { audit: { userId: "user", userEmail: "staff@example.test" } });
  assert.equal(first.templates.find((row) => row.name === "castracao_nao_comparecimento").active, true);
  const auditCall = database.calls.find(({ sql }) => sql.includes("INSERT INTO audit_logs"));
  assert.equal(auditCall.values[3], "WHATSAPP_TEMPLATE_UPDATE");
  const second = await turn("castracao_nao_comparecimento_v2");
  assert.deepEqual(second.templates.filter((row) => row.active).map((row) => row.name), ["castracao_nao_comparecimento_v2"]);
  assert.deepEqual(database.store.get(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:municipality-a`), { active: { [NotificationEvent.NO_SHOW]: { name: "castracao_nao_comparecimento_v2", language: "pt_BR" } } });
  const off = await turn("castracao_nao_comparecimento_v2", false);
  assert.equal(off.templates.some((row) => row.active), false);
  assert.deepEqual(database.store.get(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:municipality-a`), { active: {} });
  await turn("castracao_nunca_ligado", false);
});

test("resolving a use answers not configured, unavailable or ready, per municipality", async () => {
  const active = { [NotificationEvent.SCHEDULE_CONFIRMED]: { name: "castracao_agendamento_confirmado", language: "pt_BR" } };
  const database = fakeDatabase({ ...withCatalog("municipality-a", [confirmation()], active), ...withCatalog("municipality-b", [confirmation({ status: "PAUSED" })], active), ...withCatalog("municipality-c", [], active) });
  const resolve = (municipality, use = NotificationEvent.SCHEDULE_CONFIRMED) => resolveActiveTemplate(municipality, use, database);
  assert.deepEqual(await resolve("municipality-a"), { ok: true, template: { name: "castracao_agendamento_confirmado", language: "pt_BR", fields: getWhatsappUse(NotificationEvent.SCHEDULE_CONFIRMED).fields, bodyText: "" } });
  assert.deepEqual(await resolve("municipality-a", NotificationEvent.NO_SHOW), { ok: false, code: DeliveryCode.NOT_CONFIGURED });
  assert.deepEqual(await resolve("municipality-a", "unknown_use"), { ok: false, code: DeliveryCode.NOT_CONFIGURED });
  assert.deepEqual(await resolve("municipality-b"), { ok: false, code: DeliveryCode.TEMPLATE_UNAVAILABLE });
  assert.deepEqual(await resolve("municipality-c"), { ok: false, code: DeliveryCode.TEMPLATE_UNAVAILABLE });
  assert.deepEqual(await resolve("municipality-without-config"), { ok: false, code: DeliveryCode.NOT_CONFIGURED });
});

const F = WhatsappTemplateField;
const LINKS_KEY = WHATSAPP_TEMPLATE_LINKS_CONFIG_KEY;
// Not the notice's own order (tutor, date, time), so a test can tell the link from the default.
const linkFields = [F.SCHEDULE_DATE, F.TUTOR_NAME, F.SCHEDULE_TIME];
const noShowLink = { name: "castracao_nao_comparecimento", language: "pt_BR", use: NotificationEvent.NO_SHOW, fields: linkFields };

test("a link names a use and its body fields; an authentication link keeps the automatic code", () => {
  const codeLink = { name: "access", language: "pt_BR", use: AuthPurpose.PASSWORD_RESET, fields: [] };
  const invalid = [
    { ...noShowLink }, { ...noShowLink, name: "access", use: AuthPurpose.PASSWORD_RESET }, { ...noShowLink, name: "unknown", use: "unknown" },
    { ...noShowLink, name: "cpf", fields: ["cpf", F.TUTOR_NAME, F.SCHEDULE_TIME] }, { ...noShowLink, name: "text", fields: "tutor_name" },
    { use: NotificationEvent.NO_SHOW, fields: [] }, null,
  ];
  assert.deepEqual(normalizeTemplateLinks({ links: [noShowLink, ...invalid, codeLink] }), [noShowLink, codeLink]);
  assert.deepEqual(normalizeTemplateLinks(null), []);
  assert.deepEqual(templateFields(NotificationEvent.NO_SHOW, noShowLink), linkFields);
  assert.deepEqual(templateFields(NotificationEvent.NO_SHOW), getWhatsappUse(NotificationEvent.NO_SHOW).fields);
  assert.deepEqual(templateFields(NotificationEvent.SCHEDULE_CONFIRMED, noShowLink), getWhatsappUse(NotificationEvent.SCHEDULE_CONFIRMED).fields, "a link serves only its own notice");
  assert.deepEqual(templateFields(AuthPurpose.PASSWORD_RESET), []);
});

test("a linked template sends the notice of its link whatever its name, while its structure and its number of variables still fit", () => {
  const customNoShow = noShowByOwnName({ name: "nao_comparecimento_personalizado" });
  assert.deepEqual(recognizeWhatsappTemplate(customNoShow).uses, [], "by its name alone it is no notice");
  assert.deepEqual(recognizeWhatsappTemplate(customNoShow, { ...noShowLink, name: customNoShow.name }).uses, [NotificationEvent.NO_SHOW]);
  assert.deepEqual(recognizeWhatsappTemplate(noShowByOwnName(), noShowLink), { uses: [NotificationEvent.NO_SHOW], reason: "" });
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ bodyVariables: 2 }), noShowLink).reason, /a configuração tem 3/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ header: "MEDIA" }), noShowLink).reason, /Cabeçalho/);
  assert.match(recognizeWhatsappTemplate(noShowByOwnName({ buttons: ["URL_VARIABLE"] }), noShowLink).reason, /Botão/);
  assert.equal(isWhatsappTemplateUsable(noShowByOwnName(), NotificationEvent.NO_SHOW, noShowLink), true);
  assert.equal(isWhatsappTemplateUsable(noShowByOwnName({ status: "PAUSED" }), NotificationEvent.NO_SHOW, noShowLink), false);
  const relinked = { ...noShowLink, use: NotificationEvent.REQUEST_REJECTED };
  assert.equal(isWhatsappTemplateUsable(noShowByOwnName(), NotificationEvent.NO_SHOW, relinked), false, "a link replaces what the name says");
  assert.equal(templateLinkIssue(noShowByOwnName(), NotificationEvent.NO_SHOW, linkFields), "");
  assert.match(templateLinkIssue(noShowByOwnName(), AuthPurpose.PASSWORD_RESET, linkFields), /autenticação/);
  assert.match(templateLinkIssue(noShowByOwnName(), NotificationEvent.NO_SHOW, ["cpf", F.TUTOR_NAME, F.SCHEDULE_TIME]), /variável do sistema/);
  assert.match(templateLinkIssue(noShowByOwnName(), NotificationEvent.NO_SHOW, linkFields.slice(0, 2)), /tem 3 variável/);
  assert.match(templateLinkIssue(noShowByOwnName({ parameterFormat: "NAMED" }), NotificationEvent.NO_SHOW, linkFields), /Variáveis com nome/);
});

test("the list shows a configured template with its notice, fields and text, and which templates can be configured", () => {
  const catalog = catalogOf(authentication(), noShowByOwnName(), confirmation({ bodyText: "Olá {{1}}" }));
  const rows = Object.fromEntries(buildTemplateRows(catalog, {}, [noShowLink]).map((row) => [row.name, row]));
  const configured = rows.castracao_nao_comparecimento;
  assert.deepEqual(
    { label: configured.label, configured: configured.configured, linkedUse: configured.linkedUse, fields: configured.fields, canActivate: configured.canActivate },
    { label: "Não comparecimento", configured: true, linkedUse: NotificationEvent.NO_SHOW, fields: linkFields, canActivate: true },
  );
  assert.deepEqual(configured.variables, ["Data do agendamento", "Nome do tutor", "Horário do agendamento"]);
  assert.deepEqual([configured.bodyText, configured.bodyVariables, configured.configurable, configured.structureReason], ["Olá {{1}}, sentimos sua falta em {{2}} às {{3}}.", 3, true, ""]);
  const byName = rows.castracao_agendamento_confirmado;
  assert.deepEqual([byName.configured, byName.linkedUse, byName.fields], [false, "", getWhatsappUse(NotificationEvent.SCHEDULE_CONFIRMED).fields]);
  assert.equal(rows.castracao_codigo_recuperacao_senha.configurable, true);
  assert.equal(rows.castracao_codigo_recuperacao_senha.structureReason, "");
  const outdated = buildTemplateRows(catalogOf(noShowByOwnName({ bodyVariables: 4 })), {}, [noShowLink])[0];
  assert.deepEqual([outdated.label, outdated.linkedUse, outdated.fields, outdated.canActivate], ["", NotificationEvent.NO_SHOW, linkFields, false]);
  assert.match(outdated.reason, /Configure o template de novo/);
});

test("saving a link stores it per municipality, turns the template off only when its notice changes and goes back to the name", async () => {
  const database = fakeDatabase(withCatalog("municipality-a", [noShowByOwnName()]));
  const save = (use, fields = linkFields, extra = {}) => setWhatsappTemplateLink({ municipalityId: "municipality-a", name: "castracao_nao_comparecimento", language: "pt_BR", use, fields, database, ...extra });
  const turnOn = (name) => setWhatsappTemplateActive({ municipalityId: "municipality-a", name, language: "pt_BR", active: true, database });
  const linksOf = () => database.store.get(`${LINKS_KEY}:municipality-a`);
  const activeOf = () => database.store.get(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:municipality-a`).active;

  const saved = await save(NotificationEvent.NO_SHOW, linkFields, { audit: { userId: "master" } });
  assert.deepEqual(linksOf(), { links: [noShowLink] });
  assert.equal(saved.templates.find((row) => row.name === "castracao_nao_comparecimento").label, "Não comparecimento");
  assert.equal(saved.fieldSamples[F.TUTOR_NAME], "Maria Silva");
  assert.equal(database.calls.some(({ sql, values }) => sql.includes("INSERT INTO audit_logs") && values[3] === "WHATSAPP_TEMPLATE_UPDATE"), true);

  await turnOn("castracao_nao_comparecimento");
  await save(NotificationEvent.NO_SHOW, [F.TUTOR_NAME, F.SCHEDULE_TIME, F.SCHEDULE_DATE]);
  assert.deepEqual(Object.keys(activeOf()), [NotificationEvent.NO_SHOW], "new fields keep it on");
  await save(NotificationEvent.REQUEST_REJECTED, [F.PROTOCOL, F.REJECTION_REASON, F.TUTOR_NAME]);
  assert.deepEqual(activeOf(), {}, "a new notice turns it off");
  const back = await save("");
  assert.deepEqual(linksOf(), { links: [] });
  assert.equal(back.templates.find((row) => row.name === "castracao_nao_comparecimento").label, "Não comparecimento");

  for (const [use, fields] of [[AuthPurpose.PASSWORD_RESET, linkFields], [NotificationEvent.NO_SHOW, ["cpf", F.TUTOR_NAME, F.SCHEDULE_TIME]], [NotificationEvent.NO_SHOW, linkFields.slice(0, 2)], [undefined, linkFields]]) {
    await assert.rejects(save(use, fields), { status: 400 }, String(use));
  }
  await assert.rejects(setWhatsappTemplateLink({ municipalityId: "municipality-a", name: "castracao_inexistente", language: "pt_BR", use: NotificationEvent.NO_SHOW, fields: linkFields, database }), { status: 400, message: /Sincronize/ });
  assert.equal(database.store.has(`${LINKS_KEY}:municipality-b`), false);
});

test("going back to the name keeps on a template whose name sends the same notice", async () => {
  const database = fakeDatabase(withCatalog("municipality-a", [noShowByOwnName()]));
  const save = (use, fields) => setWhatsappTemplateLink({ municipalityId: "municipality-a", name: "castracao_nao_comparecimento", language: "pt_BR", use, fields, database });
  await save(NotificationEvent.NO_SHOW, linkFields);
  await setWhatsappTemplateActive({ municipalityId: "municipality-a", name: "castracao_nao_comparecimento", language: "pt_BR", active: true, database });
  await save("", []);
  assert.deepEqual(database.store.get(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:municipality-a`).active, { [NotificationEvent.NO_SHOW]: { name: "castracao_nao_comparecimento", language: "pt_BR" } });
});

test("legacy cancellation links and activations cannot send an absence message", async () => {
  const municipalityId = "municipality-a";
  const identity = { name: "castracao_agendamento_cancelado", language: "pt_BR" };
  const database = fakeDatabase({
    ...withCatalog(municipalityId, [retiredCancellation(), noShowByOwnName()]),
    [`${LINKS_KEY}:${municipalityId}`]: { links: [{ ...identity, use: NotificationEvent.NO_SHOW, fields: linkFields }] },
    [`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:${municipalityId}`]: { active: { [NotificationEvent.NO_SHOW]: identity } },
  });
  assert.deepEqual(await resolveActiveTemplate(municipalityId, NotificationEvent.NO_SHOW, database), { ok: false, code: DeliveryCode.NOT_CONFIGURED });
  assert.deepEqual(await resolveActiveTemplate(municipalityId, "schedule_cancelled", database), { ok: false, code: DeliveryCode.NOT_CONFIGURED });
  await assert.rejects(setWhatsappTemplateLink({ municipalityId, ...identity, use: NotificationEvent.NO_SHOW, fields: linkFields, database }),
    { status: 400, message: /saiu de uso/ });
  await assert.rejects(setWhatsappTemplateActive({ municipalityId, ...identity, active: true, database }), { status: 400, message: /saiu de uso/ });
  await setWhatsappTemplateActive({ municipalityId, name: "castracao_nao_comparecimento", language: "pt_BR", active: true, database });
  assert.deepEqual((await resolveActiveTemplate(municipalityId, NotificationEvent.NO_SHOW, database)).template.name, "castracao_nao_comparecimento");
});

test("a configured template resolves with its own fields, and the name supplies default fields after link removal", async () => {
  const active = { [NotificationEvent.NO_SHOW]: { name: "castracao_nao_comparecimento", language: "pt_BR" } };
  const linked = fakeDatabase({ ...withCatalog("municipality-a", [noShowByOwnName()], active), [`${LINKS_KEY}:municipality-a`]: { links: [noShowLink] } });
  assert.deepEqual(await resolveActiveTemplate("municipality-a", NotificationEvent.NO_SHOW, linked), { ok: true, template: { name: "castracao_nao_comparecimento", language: "pt_BR", fields: linkFields, bodyText: noShowByOwnName().bodyText } });
  const unlinked = fakeDatabase(withCatalog("municipality-a", [noShowByOwnName()], active));
  assert.deepEqual(await resolveActiveTemplate("municipality-a", NotificationEvent.NO_SHOW, unlinked), {
    ok: true, template: { name: "castracao_nao_comparecimento", language: "pt_BR", fields: getWhatsappUse(NotificationEvent.NO_SHOW).fields, bodyText: noShowByOwnName().bodyText },
  });
});

test("each code template turns on and resolves only its own code", async () => {
  const resetTemplate = authentication();
  const accessTemplate = authentication({ name: "castracao_codigo_acesso_solicitacao" });
  const reset = { name: resetTemplate.name, language: resetTemplate.language };
  const access = { name: accessTemplate.name, language: accessTemplate.language };
  const municipalityId = "municipality-a";
  const database = fakeDatabase(withCatalog(municipalityId, [resetTemplate, accessTemplate]));
  const resolve = (use) => resolveActiveTemplate(municipalityId, use, database);
  const setActive = (template, active) => setWhatsappTemplateActive({ ...template, municipalityId, active, database });
  const current = () => database.store.get(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:${municipalityId}`).active;

  assert.equal(buildTemplateRows(catalogOf(accessTemplate), {})[0].label, "Primeiro acesso");
  await setActive(access, true);
  assert.deepEqual(current(), { [AuthPurpose.REQUEST_TRACKING]: access });
  assert.equal((await resolve(AuthPurpose.REQUEST_TRACKING)).template.name, access.name);
  for (const use of [AuthPurpose.PASSWORD_RESET, AuthPurpose.VERIFY_PHONE]) assert.equal((await resolve(use)).code, DeliveryCode.NOT_CONFIGURED);
  await setActive(reset, true);
  assert.deepEqual(current(), { [AuthPurpose.REQUEST_TRACKING]: access, [AuthPurpose.PASSWORD_RESET]: reset });
  await setActive(access, false);
  assert.deepEqual(current(), { [AuthPurpose.PASSWORD_RESET]: reset });
});

test("the picker offers every compatible purpose and an authentication link cannot override the code", async () => {
  const authUses = [AuthPurpose.PASSWORD_RESET, AuthPurpose.VERIFY_PHONE, AuthPurpose.REQUEST_TRACKING];
  assert.deepEqual(whatsappUsesForCategory("AUTHENTICATION").map(({ key }) => key), authUses);
  assert.deepEqual(whatsappUsesForCategory("UTILITY").map(({ key }) => key),
    [...Object.values(NotificationEvent), AuthPurpose.CONTACT_CHANGED, AuthPurpose.TUTOR_DATA_UPDATED,
      ATTENDANCE_RESUME_TEMPLATE_USE, WARNING_TEMPLATE_USE, ATTENDANCE_CLOSE_NOTICE_TEMPLATE_USE, ADOPTION_VISIT_TEMPLATE_USE]);
  const entry = authentication({ name: "meu_codigo_de_acesso" });
  const identity = { name: entry.name, language: entry.language };
  const municipalityId = "municipality-a";
  const database = fakeDatabase(withCatalog(municipalityId, [entry]));
  const save = (use, fields) => setWhatsappTemplateLink({ ...identity, municipalityId, use, fields, database });
  await assert.rejects(save(NotificationEvent.COMPLETED, []), { status: 400, message: /autenticação/ });
  await assert.rejects(save(AuthPurpose.VERIFY_EMAIL, []), { status: 400, message: /Escolha um aviso/ });
  await assert.rejects(save(AuthPurpose.REQUEST_TRACKING, [F.TUTOR_NAME]), { status: 400, message: /variável/ });
  const saved = await save(AuthPurpose.REQUEST_TRACKING, []);
  assert.deepEqual(saved.templates[0].variables, ["Código de verificação"]);
  await setWhatsappTemplateActive({ ...identity, municipalityId, active: true, database });
  assert.deepEqual(await resolveActiveTemplate(municipalityId, AuthPurpose.REQUEST_TRACKING, database), { ok: true, template: { ...identity, fields: [], bodyText: "" } });
});

test("a static URL button needs no body field and old links retain their existing positions", async () => {
  const use = NotificationEvent.SCHEDULE_CONFIRMED;
  const entry = confirmation({ buttons: ["URL"], bodyVariables: 4 });
  const identity = { name: entry.name, language: entry.language };
  const legacy = { ...identity, use, fields: [F.TUTOR_NAME, F.SCHEDULE_ADDRESS_URL, F.SCHEDULE_DATE, F.SCHEDULE_TIME] };
  const fields = [F.TUTOR_NAME, F.SCHEDULE_DATE, F.SCHEDULE_TIME, F.SCHEDULE_ADDRESS];
  const municipalityId = "municipality-a";
  const database = fakeDatabase({ ...withCatalog(municipalityId, [entry], { [use]: identity }), [`${LINKS_KEY}:${municipalityId}`]: { links: [legacy] } });
  assert.equal(getWhatsappUse(use).availableFields.includes(F.SCHEDULE_ADDRESS_URL), false);
  assert.deepEqual((await resolveActiveTemplate(municipalityId, use, database)).template.fields, legacy.fields);
  const save = (fields) => setWhatsappTemplateLink({ ...identity, municipalityId, use, fields, database });
  await assert.rejects(save(legacy.fields), { status: 400, message: /variável/ });
  await save(fields);
  assert.deepEqual((await resolveActiveTemplate(municipalityId, use, database)).template.fields, fields);
});

async function routeFixture(t, initial = {}) {
  const previous = { query: pool.query, connect: pool.connect, secret: process.env.JWT_SECRET };
  process.env.JWT_SECRET = "whatsapp-templates-route-tests";
  const database = fakeDatabase(initial);
  const users = new Map();
  pool.query = async (sql, values = []) => resolveTestSession(sql, values, users) || database.query(sql, values);
  pool.connect = database.connect;
  const app = express();
  app.use(express.json());
  app.use("/whatsapp", whatsappTemplateRoutes);
  const server = await new Promise((resolve) => { const listener = app.listen(0, "127.0.0.1", () => resolve(listener)); });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    pool.query = previous.query;
    pool.connect = previous.connect;
    globalThis.fetch = clientFetch;
    if (previous.secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous.secret;
  });
  async function request(path, { user, method = "GET", body } = {}) {
    const response = await clientFetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${registerTestSession(users, user)}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  }
  return { request, database };
}

test("template endpoints need a session and the WhatsApp permission, and syncing with Meta is the master's", async (t) => {
  const { request, database } = await routeFixture(t, {
    ...withCatalog(MUNICIPALITY_ID, [confirmation()]),
    ...permissionConfigs(MUNICIPALITY_ID, { users: [{ id: PERMITTED.id, permissionGroupId: "g" }], groups: [permissionGroup("g", ["whatsapp_settings"])] }),
  });
  for (const [method, path] of [["GET", "/whatsapp/templates"], ["POST", "/whatsapp/templates/sync"], ["PUT", "/whatsapp/templates/active"]]) {
    const body = method === "GET" ? undefined : {};
    assert.equal((await request(path, { method, body })).status, 401);
    assert.equal((await request(path, { method, user: STAFF, body })).status, 403, `no group: ${method} ${path}`);
  }
  assert.equal((await request("/whatsapp/templates", { user: PERMITTED })).status, 200);
  assert.equal((await request("/whatsapp/templates/active", { method: "PUT", user: PERMITTED, body: { name: "castracao_agendamento_confirmado", language: "pt_BR", active: true } })).status, 200);
  for (const user of [PERMITTED, ADMIN, { ...ADMIN, role: "suporte", municipalityId: undefined }]) {
    assert.equal((await request("/whatsapp/templates/sync", { method: "POST", user, body: { municipalityId: MUNICIPALITY_ID } })).status, 403, `sync is the master's: ${user.role}`);
  }
  assert.equal(database.calls.some(({ values }) => values[0] === "whatsapp_catalog" && values[1] === OTHER_MUNICIPALITY_ID), false);
});

test("the list endpoint returns the municipal catalog with its states and ignores a forged municipality", async (t) => {
  const { request, database } = await routeFixture(t, {
    ...withCatalog(MUNICIPALITY_ID, [confirmation(), entry("lembrete_atendimento")]),
    ...withCatalog(OTHER_MUNICIPALITY_ID, [noShowByOwnName()]),
  });
  const listed = await request(`/whatsapp/templates?municipalityId=${OTHER_MUNICIPALITY_ID}`, { user: ADMIN });
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.templates.map((row) => row.name), ["castracao_agendamento_confirmado", "lembrete_atendimento"]);
  assert.equal(listed.body.syncedAt, "2026-11-15T10:00:00.000Z");
  assert.equal(database.calls.every(({ values }) => values[1] === MUNICIPALITY_ID), true);
});

test("the active endpoint turns templates on and off, validates the body and audits the change", async (t) => {
  const { request, database } = await routeFixture(t, withCatalog(MUNICIPALITY_ID, [confirmation(), confirmation({ name: "castracao_agendamento_alterado", status: "PENDING" })]));
  const url = "/whatsapp/templates/active";
  assert.equal((await request(url, { user: ADMIN, method: "PUT", body: { name: "castracao_agendamento_confirmado", language: "pt_BR" } })).status, 400);
  assert.equal((await request(url, { user: ADMIN, method: "PUT", body: { name: "castracao_agendamento_alterado", language: "pt_BR", active: true } })).status, 400);
  assert.equal((await request(url, { user: ADMIN, method: "PUT", body: { name: "castracao_inexistente", language: "pt_BR", active: true } })).status, 400);
  const on = await request(url, { user: ADMIN, method: "PUT", body: { name: "castracao_agendamento_confirmado", language: "pt_BR", active: true, municipalityId: OTHER_MUNICIPALITY_ID } });
  assert.equal(on.status, 200);
  assert.equal(on.body.templates.find((row) => row.name === "castracao_agendamento_confirmado").active, true);
  assert.equal(database.store.has(`${WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY}:${OTHER_MUNICIPALITY_ID}`), false);
  assert.equal(database.calls.some(({ sql, values }) => sql.includes("INSERT INTO audit_logs") && values[3] === "WHATSAPP_TEMPLATE_UPDATE"), true);
  const off = await request(url, { user: ADMIN, method: "PUT", body: { name: "castracao_agendamento_confirmado", language: "pt_BR", active: false } });
  assert.equal(off.body.templates.some((row) => row.active), false);
});

test("the link endpoint is the master's and saves in the municipality it names", async (t) => {
  const MASTER = { id: "99999999-9999-4999-8999-999999999999", role: "master" };
  const { request, database } = await routeFixture(t, withCatalog(MUNICIPALITY_ID, [noShowByOwnName()]));
  const url = "/whatsapp/templates/link";
  const body = { ...noShowLink, municipalityId: MUNICIPALITY_ID };
  assert.equal((await request(url, { method: "PUT", body })).status, 401);
  for (const user of [ADMIN, STAFF]) assert.equal((await request(url, { method: "PUT", user, body })).status, 403, user.role);
  const saved = await request(url, { method: "PUT", user: MASTER, body });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.templates[0].configured, true);
  assert.deepEqual(database.store.get(`${LINKS_KEY}:${MUNICIPALITY_ID}`), { links: [noShowLink] });
  const refused = await request(url, { method: "PUT", user: MASTER, body: { ...body, fields: linkFields.slice(0, 1) } });
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /tem 3 variável/);
  assert.equal(database.store.has(`${LINKS_KEY}:${OTHER_MUNICIPALITY_ID}`), false);
});

test("the catalog and active-template keys stay off the generic configuration route", async () => {
  const { default: configRoutes } = await import("../src/routes/config.js");
  const layers = configRoutes.stack.filter((layer) => layer.route).map((layer) => layer.route.path);
  assert.equal(layers.some((path) => String(path).includes("catalog") || String(path).includes("templates")), false);
  const source = (await import("node:fs")).readFileSync(new URL("../src/routes/config.js", import.meta.url), "utf8");
  for (const key of ["whatsapp_catalog", "whatsapp_active_templates", "whatsapp_template_links", WHATSAPP_CATALOG_CONFIG_KEY, WHATSAPP_ACTIVE_TEMPLATES_CONFIG_KEY, WHATSAPP_TEMPLATE_LINKS_CONFIG_KEY]) assert.equal(source.includes(`"${key}"`), false, key);
});
