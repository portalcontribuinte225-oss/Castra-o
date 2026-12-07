import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { dispatchNotification } from "../src/services/notifications/dispatch-notification.js";
import { createEmailSender } from "../src/services/email.js";
import { loadEmailIdentityParams } from "../src/services/email-identity.js";
import { NotificationEvent, NotificationChannel, NotificationLabel, DeliveryStatus, DeliveryCode } from "../../shared/notification-contract.js";
import { RequestStatus } from "../../shared/request-contract.js";
import { getWhatsappUse, WhatsappTemplateField, templateFields } from "../../shared/whatsapp-templates-contract.js";
import { buildSmsText } from "../../shared/sms-messages-contract.js";
import { getSmsUse } from "../../shared/sms-uses-contract.js";
import { EmailVariable, getEmailUse } from "../../shared/email-uses-contract.js";
import { fakeEmailDatabase } from "./fixtures/email-config-db.js";
import { clearServerCredentials } from "./fixtures/server-credentials.js";

clearServerCredentials();
// The WhatsApp token comes from the server variable the municipality chose.
process.env.WHATSAPP_TOKEN_TEST = "fake-whatsapp-token";

// Every channel starts in use: e-mail on with the account integrated, WhatsApp active with a template per notice, SMS on for every notice.
function fixture() {
  const calls = [];
  const request = {
    municipality_id: "municipality-a", protocol: "123/2026", phone: "48988888888", tutor_name: "Maria", schedule_date: "2026-11-20",
    schedule_location_name: "Unidade Municipal", workflow_data: { scheduleTime: "09:00", followUp: { enabled: true, email: "citizen@example.com", phone: "48999999999" } },
  };
  const active = {
    [NotificationEvent.SCHEDULE_CONFIRMED]: "castracao_agendamento_confirmado",
    [NotificationEvent.SCHEDULE_CHANGED]: "castracao_agendamento_alterado",
    [NotificationEvent.NO_SHOW]: "castracao_nao_comparecimento",
  };
  const dependencies = {
    loadWhatsappConfig: async (municipalityId) => { calls.push(["config", municipalityId]); return { active: true, tokenVariable: "WHATSAPP_TOKEN_TEST", phoneNumberId: "number" }; },
    resolveTemplate: async (municipalityId, event) => {
      calls.push(["template", municipalityId, event]);
      return active[event] ? { ok: true, template: { name: active[event], language: "pt_BR", fields: templateFields(event) } } : { ok: false, code: DeliveryCode.NOT_CONFIGURED };
    },
    markTemplateStatus: async (...args) => { calls.push(["mark", ...args]); },
    consumeQuota: async (channel, municipalityId) => { calls.push(["quota", channel, municipalityId]); return { allowed: true }; },
    sendWhatsapp: async (settings, phone, components) => { calls.push(["whatsapp", settings, phone, components]); return { status: DeliveryStatus.SENT }; },
    resolveEmailUse: async ({ municipalityId, use }) => { calls.push(["emailUse", municipalityId, use]); return { ok: true }; },
    loadEmailIdentity: async (municipalityId) => { calls.push(["identity", municipalityId]); return { municipality_name: "Test Town" }; },
    sendEmail: async (body) => { calls.push(["email", body]); return { status: DeliveryStatus.SENT }; },
    sendSms: async (input) => { calls.push(["sms", input]); return { status: DeliveryStatus.SENT }; },
  };
  return { calls, request, active, dependencies };
}

function captureEmails(f) {
  const emails = [];
  f.dependencies.sendEmail = createEmailSender({
    loadAccount: () => ({ serviceId: "test-service", templateId: "test-template", publicKey: "test-public", privateKey: "test-private" }),
    fetchImpl: async (_url, { body }) => { emails.push(JSON.parse(body)); return { ok: true }; },
  });
  return emails;
}

const texts = (components) => components[0].parameters.map(({ text }) => text);
const sent = (event, channel) => ({ event, channel, status: DeliveryStatus.SENT });
const ran = (f, kind) => f.calls.some(([name]) => name === kind);
const spent = (f, channel) => f.calls.some(([name, spentChannel]) => name === "quota" && spentChannel === channel);
const SCHEDULE_CONFIRMED = NotificationEvent.SCHEDULE_CONFIRMED;
const smsOff = { status: DeliveryStatus.SKIPPED, code: DeliveryCode.CHANNEL_DISABLED };

test("all request notices are defined across the three channels and resolve an independent payload for each one", async () => {
  const renderUrl = "https://municipal-portal.onrender.com";
  const updated = new Date("2026-11-15T10:00:00Z");
  const database = fakeEmailDatabase({ municipalities: {
    "municipality-a": { name: "Test Town", brasao: "data:image/png;base64,AAAA",
      department_logo: "data:image/png;base64,BBBB", updated_at: updated },
  } });
  for (const event of Object.values(NotificationEvent)) {
    const f = fixture();
    const emails = captureEmails(f);
    f.dependencies.loadEmailIdentity = (municipalityId) =>
      loadEmailIdentityParams(municipalityId, { database, env: { RENDER_EXTERNAL_URL: renderUrl } });
    assert.ok(getSmsUse(event), `SMS use: ${event}`);
    const email = getEmailUse(event);
    const whatsapp = getWhatsappUse(event);
    assert.ok(email && whatsapp, event);
    f.active[event] = `castracao_${whatsapp.namePart}`;
    f.request.schedule_address = "Rua A";
    f.request.document_notice = { document: "Identidade", documentStatus: "Precisa de correção" };

    const results = await dispatchNotification({ event, request: f.request }, f.dependencies);
    assert.deepEqual(results, Object.values(NotificationChannel).map((channel) => sent(event, channel)), event);
    assert.equal(emails.length, 1, event);
    const [{ template_id: id, template_params: params }] = emails;
    assert.equal(id, "test-template");
    assert.deepEqual(Object.keys(params), Object.values(EmailVariable), event);
    assert.deepEqual([params.to_email, params.municipality_name, params.title, params.greeting],
      ["citizen@example.com", "Test Town", NotificationLabel[event], "Olá, Maria."], event);
    assert.ok(params.subject && params.paragraphs.length > 0, event);
    assert.equal(params.has_details, true, event);
    assert.equal(params.municipality_brasao_url, `${renderUrl}/api/public/municipalities/municipality-a/brasao?v=${updated.getTime()}`, event);
    assert.equal(params.department_logo_url, `${renderUrl}/api/public/municipalities/municipality-a/department-logo?v=${updated.getTime()}`, event);
    assert.deepEqual(params.details[0], { label: "Protocolo", value: "123/2026" }, event);
    const sentSms = f.calls.find(([name]) => name === "sms")[1];
    assert.ok(buildSmsText(sentSms.use, sentSms.data).includes(f.request.protocol), event);
    const [, settings, , components] = f.calls.find(([name]) => name === "whatsapp");
    assert.equal(settings.templateName, f.active[event]);
    assert.equal(texts(components).length, whatsapp.fields.length);
  }
});

test("a notice goes out by every channel the municipality uses, each on its own, with one result per channel", async () => {
  const f = fixture();
  const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.deepEqual(results, [sent(SCHEDULE_CONFIRMED, NotificationChannel.EMAIL), sent(SCHEDULE_CONFIRMED, NotificationChannel.WHATSAPP), sent(SCHEDULE_CONFIRMED, NotificationChannel.SMS)]);
  assert.deepEqual(f.calls.filter(([kind]) => ["email", "whatsapp", "sms"].includes(kind)).map(([kind]) => kind).sort(), ["email", "sms", "whatsapp"]);
  const email = f.calls.find(([kind]) => kind === "email")[1];
  assert.equal(email.toEmail, "citizen@example.com");
  assert.equal(email.message.title, NotificationLabel[SCHEDULE_CONFIRMED]);
  assert.equal(email.message.greeting, "Olá, Maria.");
  assert.equal(email.message.municipality_name, "Test Town");
  assert.deepEqual(f.calls.find(([kind]) => kind === "emailUse"), ["emailUse", "municipality-a", SCHEDULE_CONFIRMED]);
  assert.equal(f.calls.find(([kind]) => kind === "whatsapp")[2], "48999999999");
  assert.deepEqual(f.calls.filter(([kind]) => kind === "quota").sort(), [["quota", NotificationChannel.EMAIL, "municipality-a"], ["quota", NotificationChannel.WHATSAPP, "municipality-a"]]);
  assert.deepEqual(f.calls.find(([kind]) => kind === "template"), ["template", "municipality-a", SCHEDULE_CONFIRMED]);
});

test("the reminder uses the existing Meta template order and sends tomorrow's visit details to all three channels", async () => {
  const f = fixture();
  const event = NotificationEvent.SCHEDULE_REMINDER;
  f.active[event] = "lembrete_agendamento_procedimento";
  const results = await dispatchNotification({ event, request: f.request }, f.dependencies);
  assert.deepEqual(results, Object.values(NotificationChannel).map((channel) => sent(event, channel)));
  const [, settings, , components] = f.calls.find(([name]) => name === "whatsapp");
  assert.equal(settings.templateName, "lembrete_agendamento_procedimento");
  assert.deepEqual(texts(components), ["Maria", "123/2026", "20/11/2026", "09:00", "Unidade Municipal"]);
  const [, email] = f.calls.find(([name]) => name === "email");
  assert.deepEqual(email.message.details.slice(1, 3), [{ label: "Data", value: "20/11/2026" }, { label: "Horário", value: "09:00" }]);
  const [, sms] = f.calls.find(([name]) => name === "sms");
  assert.match(buildSmsText(sms.use, sms.data), /amanhã \(20\/11\/2026\), às 09:00/);
});

test("the registration e-mail shows the visit asked for or confirmed, only the details it has and the tracking button when there is a link", async () => {
  const trackingUrl = "https://castracao.example.test/?m=test-town&acessar";
  const protocol = { label: "Protocolo", value: "123/2026" };
  const place = { label: "Local", value: "Unidade Municipal" };
  for (const [overrides, details, situation, action] of [
    [{ access_link: { url: trackingUrl } },
      [protocol, { label: "Data solicitada", value: "20/11/2026" }, { label: "Horário solicitado", value: "09:00" }, place], /em análise/, trackingUrl],
    [{ status: RequestStatus.SCHEDULED }, [protocol, { label: "Data", value: "20/11/2026" }, { label: "Horário", value: "09:00" }, place], /confirmado/, ""],
    [{ schedule_date: null, schedule_location_name: "", workflow_data: { followUp: { enabled: true, email: "citizen@example.com" } } }, [protocol], /em análise/, ""],
  ]) {
    const f = fixture();
    const emails = captureEmails(f);
    await dispatchNotification({ event: NotificationEvent.REQUEST_REGISTERED, request: { ...f.request, ...overrides } }, f.dependencies);
    const [{ template_params: params }] = emails;
    assert.deepEqual(params.details, details);
    assert.match(params.paragraphs[1], situation);
    assert.equal(params.action_url, action);
    assert.equal(params.action_label, action ? "Acompanhar solicitação" : "");
  }
});

test("a pending e-mail does not delay WhatsApp or SMS", async () => {
  const f = fixture();
  let releaseEmail;
  const emailGate = new Promise((resolve) => { releaseEmail = resolve; });
  const sendEmail = f.dependencies.sendEmail;
  f.dependencies.sendEmail = async (input) => {
    const result = await sendEmail(input);
    await emailGate;
    return result;
  };
  const pending = dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  try {
    await setImmediate();
    assert.equal(ran(f, "email"), true);
    assert.equal(ran(f, "whatsapp"), true);
    assert.equal(ran(f, "sms"), true);
  } finally {
    releaseEmail();
  }
  assert.deepEqual(await pending, Object.values(NotificationChannel).map((channel) => sent(SCHEDULE_CONFIRMED, channel)));
});

test("the SMS gets the municipality, the notice, the phone informed and only the fields the text needs", async () => {
  const f = fixture();
  await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  const input = f.calls.find(([kind]) => kind === "sms")[1];
  assert.deepEqual(input, { municipalityId: "municipality-a", use: SCHEDULE_CONFIRMED, phone: "48999999999",
    data: { protocol: "123/2026", date: "20/11/2026", time: "09:00", location: "Unidade Municipal" } });
  const serialized = JSON.stringify(input);
  for (const private_ of ["citizen@example.com", "Maria", "48988888888"]) assert.equal(serialized.includes(private_), false, private_);
});

test("a channel that is off, or without the notice turned on, is not tried and leaves no result", async () => {
  const off = {
    email: (f) => { f.dependencies.resolveEmailUse = async () => ({ ok: false, code: DeliveryCode.CHANNEL_DISABLED }); },
    whatsapp: (f) => { f.dependencies.loadWhatsappConfig = async () => ({ active: false }); },
    "whatsapp template": (f) => { f.dependencies.resolveTemplate = async () => ({ ok: false, code: DeliveryCode.NOT_CONFIGURED }); },
    sms: (f) => { f.dependencies.sendSms = async () => smsOff; },
  };
  const channelOf = { email: NotificationChannel.EMAIL, whatsapp: NotificationChannel.WHATSAPP, "whatsapp template": NotificationChannel.WHATSAPP, sms: NotificationChannel.SMS };
  for (const [name, turnOff] of Object.entries(off)) {
    const f = fixture(); turnOff(f);
    const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
    assert.equal(results.length, 2, name);
    assert.equal(results.some(({ channel }) => channel === channelOf[name]), false, name);
    assert.equal(results.every(({ status }) => status === DeliveryStatus.SENT), true, name);
  }
  const f = fixture(); Object.values(off).forEach((turnOff) => turnOff(f));
  assert.deepEqual(await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies), []);
  assert.equal(["email", "whatsapp", "quota", "identity"].some((kind) => ran(f, kind)), false);
});

test("a notice only some channels use is sent by those: only e-mail, only SMS, only WhatsApp", async () => {
  for (const [keep, channel] of [["email", NotificationChannel.EMAIL], ["sms", NotificationChannel.SMS], ["whatsapp", NotificationChannel.WHATSAPP]]) {
    const f = fixture();
    if (keep !== "email") f.dependencies.resolveEmailUse = async () => ({ ok: false, code: DeliveryCode.CHANNEL_DISABLED });
    if (keep !== "whatsapp") f.dependencies.loadWhatsappConfig = async () => ({ active: false });
    if (keep !== "sms") f.dependencies.sendSms = async () => smsOff;
    assert.deepEqual(await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies), [sent(SCHEDULE_CONFIRMED, channel)]);
  }
});

test("without a phone informed only the e-mail is tried", async () => {
  const f = fixture(); f.request.workflow_data.followUp.phone = "";
  assert.deepEqual(await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies), [sent(SCHEDULE_CONFIRMED, NotificationChannel.EMAIL)]);
  assert.equal(["whatsapp", "template", "sms"].some((kind) => ran(f, kind)), false);
  assert.deepEqual(f.calls.filter(([kind]) => kind === "quota"), [["quota", NotificationChannel.EMAIL, "municipality-a"]]);
});

test("without an e-mail address, neither the e-mail switch nor its quota is touched", async () => {
  const f = fixture();
  f.request.workflow_data.followUp.email = "";
  const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.deepEqual(results.map(({ channel }) => channel), [NotificationChannel.WHATSAPP, NotificationChannel.SMS]);
  assert.equal(ran(f, "emailUse") || ran(f, "identity") || ran(f, "email") || spent(f, NotificationChannel.EMAIL), false);
});

test("an e-mail use turned on without the account integrated is reported, while the other channels still go out", async () => {
  const f = fixture();
  f.dependencies.resolveEmailUse = async () => ({ ok: false, code: DeliveryCode.NOT_CONFIGURED });
  const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.deepEqual([results[0].channel, results[0].status, results[0].code], [NotificationChannel.EMAIL, DeliveryStatus.SKIPPED, DeliveryCode.NOT_CONFIGURED]);
  assert.deepEqual(results.slice(1), [sent(SCHEDULE_CONFIRMED, NotificationChannel.WHATSAPP), sent(SCHEDULE_CONFIRMED, NotificationChannel.SMS)]);
  assert.equal(["email", "identity"].some((kind) => ran(f, kind)), false);
});

test("confirmation, reschedule and absence send the parameters their Meta templates expect", async () => {
  const expected = [
    [NotificationEvent.SCHEDULE_CONFIRMED, "castracao_agendamento_confirmado", ["Maria", "20/11/2026", "09:00", "Unidade Municipal", "123/2026"]],
    [NotificationEvent.SCHEDULE_CHANGED, "castracao_agendamento_alterado", ["Maria", "20/11/2026", "09:00", "Unidade Municipal", "123/2026"]],
    [NotificationEvent.NO_SHOW, "castracao_nao_comparecimento", ["Maria", "20/11/2026", "09:00"]],
  ];
  for (const [event, templateName, parameters] of expected) {
    const f = fixture();
    const results = await dispatchNotification({ event, request: f.request }, f.dependencies);
    assert.equal(results[1].status, DeliveryStatus.SENT);
    const [, settings, , components] = f.calls.find(([kind]) => kind === "whatsapp");
    assert.equal(settings.templateName, templateName);
    assert.equal(settings.languageCode, "pt_BR");
    assert.deepEqual(texts(components), parameters);
  }
});

test("a template configured on screen gets each number from the field chosen for it, in its own order", async () => {
  const f = fixture();
  f.dependencies.resolveTemplate = async () => ({ ok: true, template: { name: "castracao_nao_comparecimento", language: "pt_BR",
    fields: [WhatsappTemplateField.PROTOCOL, WhatsappTemplateField.TUTOR_NAME, WhatsappTemplateField.SCHEDULE_LOCATION_NAME, WhatsappTemplateField.TUTOR_NAME] } });
  await dispatchNotification({ event: NotificationEvent.NO_SHOW, request: f.request }, f.dependencies);
  const [, settings, , components] = f.calls.find(([kind]) => kind === "whatsapp");
  assert.equal(settings.templateName, "castracao_nao_comparecimento");
  assert.deepEqual(texts(components), ["123/2026", "Maria", "Unidade Municipal", "Maria"]);
});

test("completion and rejection use their own template and send only their own content, never the review of documents", async () => {
  for (const [event, sentence] of [
    [NotificationEvent.COMPLETED, /atendimento foi concluído/],
    [NotificationEvent.REQUEST_REJECTED, /não foi aprovado/],
  ]) {
    const f = fixture();
    f.active[event] = `castracao_${event}`;
    f.request.documents = [{ status: "rejected", review: { note: "internal review details" } }, { status: "attached" }];
    const results = await dispatchNotification({ event, request: f.request }, f.dependencies);
    assert.deepEqual(results, Object.values(NotificationChannel).map((channel) => sent(event, channel)));
    const [, settings, , components] = f.calls.find(([kind]) => kind === "whatsapp");
    assert.equal(settings.templateName, `castracao_${event}`);
    assert.equal(components[0].parameters.length, 2);
    assert.equal(texts(components)[0], "123/2026");
    assert.match(texts(components)[1], sentence);
    assert.doesNotMatch(texts(components)[1], /internal review details/);
    assert.equal(f.calls.find(([kind]) => kind === "email")[1].message.title, NotificationLabel[event]);
    assert.equal(f.calls.find(([kind]) => kind === "sms")[1].use, event);
  }
});

test("refusal and missing preference never infer consent from existing contacts", async () => {
  const f = fixture();
  for (const workflow_data of [{ followUp: { enabled: false } }, {}]) {
    assert.deepEqual(await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: { ...f.request, workflow_data } }, f.dependencies), []);
  }
  assert.deepEqual(f.calls, []);
});

test("a WhatsApp in use that cannot send is reported, and the other channels still go out", async () => {
  for (const scenario of ["phone", "quota", "template", "credentials"]) {
    const f = fixture();
    if (scenario === "phone") f.request.workflow_data.followUp.phone = "123";
    if (scenario === "quota") f.dependencies.consumeQuota = async (channel) => ({ allowed: channel !== NotificationChannel.WHATSAPP, reason: "private" });
    if (scenario === "template") f.dependencies.resolveTemplate = async () => ({ ok: false, code: DeliveryCode.TEMPLATE_UNAVAILABLE });
    if (scenario === "credentials") f.dependencies.loadWhatsappConfig = async () => ({ tokenVariable: "WHATSAPP_TOKEN_GONE", phoneNumberId: "123456" });
    const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
    const whatsapp = results.find(({ channel }) => channel === NotificationChannel.WHATSAPP);
    assert.equal(whatsapp.status, DeliveryStatus.SKIPPED, scenario);
    assert.equal(results.find(({ channel }) => channel === NotificationChannel.EMAIL).status, DeliveryStatus.SENT, scenario);
    assert.equal(ran(f, "whatsapp"), false, scenario);
    if (scenario !== "quota") assert.equal(spent(f, NotificationChannel.WHATSAPP), false, scenario);
  }
});

test("a municipality without its own key never sends by WhatsApp, even when the host has WhatsApp variables", async () => {
  const previous = { token: process.env.WHATSAPP_TOKEN, number: process.env.WHATSAPP_PHONE_NUMBER_ID };
  process.env.WHATSAPP_TOKEN = "host-token";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "host-number";
  try {
    const f = fixture();
    f.dependencies.loadWhatsappConfig = async () => ({ active: true });
    const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
    assert.equal(results.some(({ channel }) => channel === NotificationChannel.WHATSAPP), false, "no key chosen: WhatsApp is not in use, an old switch notwithstanding");
    assert.equal(ran(f, "whatsapp") || spent(f, NotificationChannel.WHATSAPP), false);
  } finally {
    for (const [key, value] of [["WHATSAPP_TOKEN", previous.token], ["WHATSAPP_PHONE_NUMBER_ID", previous.number]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test("an unusable active WhatsApp template is blocked before quota and does not touch the other channels", async () => {
  const f = fixture();
  f.dependencies.resolveTemplate = async () => ({ ok: false, code: DeliveryCode.TEMPLATE_UNAVAILABLE });
  const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.equal(results[0].status, DeliveryStatus.SENT);
  assert.equal(results[1].code, DeliveryCode.TEMPLATE_UNAVAILABLE);
  assert.equal(results[2].status, DeliveryStatus.SENT);
  assert.equal(spent(f, NotificationChannel.WHATSAPP) || ran(f, "whatsapp"), false);
});

test("an e-mail without contract or balance is reported as quota unavailable and never sent, while the other channels still go out", async () => {
  const f = fixture();
  f.dependencies.consumeQuota = async (channel, municipalityId) => { f.calls.push(["quota", channel, municipalityId]); return { allowed: channel !== NotificationChannel.EMAIL, reason: "private" }; };
  const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.deepEqual(results[0], { event: SCHEDULE_CONFIRMED, channel: NotificationChannel.EMAIL, status: DeliveryStatus.SKIPPED, code: DeliveryCode.QUOTA_UNAVAILABLE, reason: results[0].reason });
  assert.doesNotMatch(JSON.stringify(results), /private/);
  assert.equal(ran(f, "email"), false);
  assert.deepEqual(results.slice(1).map(({ channel, status }) => [channel, status]), [[NotificationChannel.WHATSAPP, DeliveryStatus.SENT], [NotificationChannel.SMS, DeliveryStatus.SENT]]);
});

test("a provider template error is reported safely and updates the cached status", async () => {
  const f = fixture();
  f.dependencies.sendWhatsapp = async () => ({ status: DeliveryStatus.FAILED, code: DeliveryCode.TEMPLATE_UNAVAILABLE, templateStatus: "PAUSED", reason: "private@example.com token secret" });
  const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.equal(results[0].status, DeliveryStatus.SENT);
  assert.equal(results[1].code, DeliveryCode.TEMPLATE_UNAVAILABLE);
  assert.equal(results[2].status, DeliveryStatus.SENT);
  assert.deepEqual(f.calls.find(([kind]) => kind === "mark"), ["mark", "municipality-a", "castracao_agendamento_confirmado", "pt_BR", "PAUSED"]);
  assert.equal(JSON.stringify(results).includes("secret"), false);
  f.dependencies.markTemplateStatus = async () => { throw new Error("cache secret"); };
  const again = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
  assert.equal(again[0].status, DeliveryStatus.SENT);
});

test("a failing channel never stops the others and provider errors are never disclosed", async () => {
  for (const failing of ["email", "sms"]) {
    const f = fixture();
    const failure = { status: DeliveryStatus.FAILED, reason: "private@example.com token secret", providerResponse: { secret: true } };
    if (failing === "email") f.dependencies.sendEmail = async () => failure; else f.dependencies.sendSms = async () => ({ ...failure, code: DeliveryCode.INSUFFICIENT_BALANCE });
    const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
    assert.equal(results.length, 3);
    for (const result of results) assert.equal(result.status, result.channel === failing ? DeliveryStatus.FAILED : DeliveryStatus.SENT, `${failing} / ${result.channel}`);
    assert.equal(JSON.stringify(results).includes("secret"), false);
    assert.equal(JSON.stringify(results).includes("private@example.com"), false);
    if (failing === "sms") assert.equal(results[2].code, DeliveryCode.INSUFFICIENT_BALANCE);
  }
});

test("transport and preparation exceptions yield bounded safe failure results, one per channel", async () => {
  const f = fixture();
  f.dependencies.loadWhatsappConfig = async () => { throw new Error("credential secret"); };
  f.dependencies.sendEmail = async () => { throw new Error("contact secret"); };
  f.dependencies.sendSms = async () => { throw new Error("balance secret"); };
  const results = await dispatchNotification({ event: NotificationEvent.SCHEDULE_CHANGED, request: f.request }, f.dependencies);
  assert.deepEqual(results.map(({ channel }) => channel), [NotificationChannel.EMAIL, NotificationChannel.WHATSAPP, NotificationChannel.SMS]);
  assert.equal(results.every(({ status, code }) => status === DeliveryStatus.FAILED && code === DeliveryCode.PREPARATION_FAILED), true);
  assert.equal(JSON.stringify(results).includes("secret"), false);
});

test("dispatcher preserves only known finite transport codes and replaces unsafe reasons", async () => {
  for (const code of [DeliveryCode.RATE_LIMITED, "credential-secret"]) {
    const f = fixture();
    f.dependencies.sendEmail = async () => ({ status: DeliveryStatus.FAILED, code, reason: "provider-secret@example.com" });
    const results = await dispatchNotification({ event: SCHEDULE_CONFIRMED, request: f.request }, f.dependencies);
    assert.equal(results[0].code, code === DeliveryCode.RATE_LIMITED ? DeliveryCode.RATE_LIMITED : undefined);
    assert.equal(JSON.stringify(results).includes("secret"), false);
    assert.equal(results[1].status, DeliveryStatus.SENT);
  }
});

test("a rejection reaches every channel in use with its reason, and never the staff's internal note", async () => {
  const f = fixture();
  const emails = captureEmails(f);
  const event = NotificationEvent.REQUEST_REJECTED;
  f.active[event] = "castracao_solicitacao_indeferida";
  f.request.workflow_data = { ...f.request.workflow_data, rejectionReason: "Tutor não localizado", rejectionNote: "private staff note" };
  const results = await dispatchNotification({ event, request: f.request }, f.dependencies);
  assert.deepEqual(results, [sent(event, NotificationChannel.EMAIL), sent(event, NotificationChannel.WHATSAPP), sent(event, NotificationChannel.SMS)]);
  const whatsapp = f.calls.find(([kind]) => kind === "whatsapp");
  assert.equal(whatsapp[1].templateName, "castracao_solicitacao_indeferida");
  assert.deepEqual(texts(whatsapp[3]), ["123/2026", "Seu pedido de procedimento (protocolo 123/2026) foi analisado e não foi aprovado. Motivo: Tutor não localizado. Se tiver dúvidas, fale com a equipe do município."]);
  const sms = f.calls.find(([kind]) => kind === "sms")[1];
  assert.deepEqual([sms.use, sms.phone, sms.data.reason, sms.data.protocol], [event, "48999999999", "Tutor não localizado", "123/2026"]);
  const [{ template_params: params }] = emails;
  assert.deepEqual([params.paragraphs[0], params.details], ["Seu pedido de procedimento foi analisado e não foi aprovado.",
    [{ label: "Protocolo", value: "123/2026" }, { label: "Motivo", value: "Tutor não localizado" }]]);
  assert.doesNotMatch(JSON.stringify([whatsapp, sms, params]), /private staff note/);
});

test("the rejection e-mail also covers accreditation without a protocol or a stated reason", async () => {
  const f = fixture();
  const emails = captureEmails(f);
  await dispatchNotification({ event: NotificationEvent.REQUEST_REJECTED,
    request: { ...f.request, protocol: undefined, notification_request_type: "credenciamento" } }, f.dependencies);
  const [{ template_params: params }] = emails;
  assert.equal(params.paragraphs[0], "Seu pedido de credenciamento foi analisado e não foi aprovado.");
  assert.equal(params.details, "", "without a protocol or a reason there is no data row");
});

test("a request without follow-up is not notified on any channel", async () => {
  const f = fixture();
  f.request.workflow_data = { scheduleTime: "09:00" };
  for (const event of Object.values(NotificationEvent)) {
    assert.deepEqual(await dispatchNotification({ event, request: f.request }, f.dependencies), []);
  }
  assert.equal(ran(f, "whatsapp") || ran(f, "email") || ran(f, "emailTemplate") || ran(f, "sms"), false);
});
