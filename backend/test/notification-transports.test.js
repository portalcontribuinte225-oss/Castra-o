import test from "node:test";
import assert from "node:assert/strict";
import { createEmailSender } from "../src/services/email.js";
import { sendWhatsappTemplateComponents } from "../src/services/whatsapp.js";
import { buildBodyComponents } from "../src/services/notifications/whatsapp-template-parameters.js";
import { DeliveryStatus, DeliveryCode } from "../../shared/notification-contract.js";
import { EmailVariable } from "../../shared/email-uses-contract.js";
import { clearServerCredentials, TEST_EMAIL_CREDENTIALS, useServerCredentials } from "./fixtures/server-credentials.js";

clearServerCredentials();

const emailAccount = { serviceId: "test-service", templateId: "test-template", publicKey: "test-public", privateKey: "test-private" };
const loadAccount = async () => emailAccount;
const emailInput = { toEmail: "citizen@example.com", message: { subject: "Seu atendimento foi concluído", paragraphs: ["Seu atendimento foi concluído."] } };

test("EmailJS uses the account's single template, the recipient and every variable of the template, and nothing else", async () => {
  const sender = createEmailSender({ loadAccount, fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.template_id, "test-template");
    assert.deepEqual(Object.keys(body.template_params), Object.values(EmailVariable));
    assert.equal(body.template_params.to_email, "citizen@example.com");
    assert.equal(body.template_params.subject, "Seu atendimento foi concluído");
    assert.deepEqual(body.template_params.paragraphs, ["Seu atendimento foi concluído."]);
    assert.equal(body.template_params.code, "");
    assert.equal(body.template_params.has_details, false);
    assert.equal(body.template_params.details, "");
    assert.equal(body.template_params.internal_token, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true };
  } });
  const result = await sender({ ...emailInput, message: { ...emailInput.message, to_email: "other@example.com", internal_token: "secret-key" } });
  assert.equal(result.status, DeliveryStatus.SENT);
});

test("EmailJS gate reserves at most one next slot with a bounded wait", async () => {
  let timestamp = 1000;
  let sent = 0;
  const delays = [];
  const sender = createEmailSender({ loadAccount, now: () => timestamp,
    wait: async (delay) => { delays.push(delay); timestamp += delay; },
    fetchImpl: async () => { sent += 1; return { ok: true }; },
  });
  const results = await Promise.all([sender(emailInput), sender(emailInput), sender(emailInput)]);
  assert.equal(sent, 2);
  assert.deepEqual(results.map(({ status }) => status), [DeliveryStatus.SENT, DeliveryStatus.SENT, DeliveryStatus.FAILED]);
  assert.equal(results[2].code, DeliveryCode.RATE_LIMITED);
  assert.deepEqual(delays, [1000]);
  timestamp += 1000;
  assert.equal((await sender(emailInput)).status, DeliveryStatus.SENT);
  assert.equal(sent, 3);
});

test("a missing account or an invalid recipient never calls a provider", async () => {
  const sender = createEmailSender({ loadAccount: async () => ({}), fetchImpl: async () => { assert.fail("provider must not be contacted"); } });
  assert.equal((await sender(emailInput)).status, DeliveryStatus.SKIPPED);
  const configured = createEmailSender({ loadAccount, fetchImpl: async () => { assert.fail("provider must not be contacted"); } });
  for (const toEmail of ["", "not-an-email"]) assert.equal((await configured({ ...emailInput, toEmail })).code, DeliveryCode.INVALID_RECIPIENT, toEmail);
});

test("email errors and rate limits never return raw provider bodies", async () => {
  for (const fetchImpl of [async () => ({ ok: false, status: 429, text: async () => "secret" }), async () => ({ ok: false, status: 500, text: async () => "secret" }), async () => { throw new Error("secret"); }]) {
    const sender = createEmailSender({ loadAccount, fetchImpl });
    const result = await sender(emailInput);
    assert.equal(result.status, DeliveryStatus.FAILED);
    assert.equal(JSON.stringify(result).includes("secret"), false);
  }
});

test("transport failures keep finite diagnostic codes", async () => {
  for (const [fetchImpl, expected] of [
    [async () => ({ ok: false, status: 429 }), DeliveryCode.RATE_LIMITED],
    [async () => ({ ok: false, status: 400 }), DeliveryCode.PROVIDER_REJECTED],
    [async () => { throw new DOMException("private", "TimeoutError"); }, DeliveryCode.TIMEOUT],
    [async () => { throw new Error("private"); }, DeliveryCode.TRANSPORT_FAILED],
  ]) {
    const sender = createEmailSender({ loadAccount, fetchImpl });
    assert.equal((await sender(emailInput)).code, expected);
  }
});

test("WhatsApp parameters come only from mapped fields and never from CPF, contacts or arbitrary request data", async () => {
  const config = { accessToken: "test-token", phoneNumberId: "test-number", templateName: "confirmation", languageCode: "pt_BR" };
  const components = buildBodyComponents(["protocol", "cpf", "phone", "tutor_name"], {
    phone: "(48) 99999-9999", protocol: "1/2026", cpf: "sensitive-cpf", internal_token: "secret-key", privateData: "sensitive-data",
  });
  const result = await sendWhatsappTemplateComponents(config, "(48) 99999-9999", components, { fetchImpl: async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.to, "5548999999999");
    assert.equal(body.template.language.code, "pt_BR");
    assert.deepEqual(body.template.components[0].parameters.map(({ text }) => text), ["1/2026", "não informado", "não informado", "Solicitante"]);
    assert.equal(options.body.includes("sensitive"), false);
    assert.ok(options.signal instanceof AbortSignal);
    return { ok: true };
  } });
  assert.deepEqual(result, { status: DeliveryStatus.SENT, wamid: "" });
});

test("a template accepted by Meta answers the id of the message, so its copy can follow the delivery", async () => {
  const config = { accessToken: "test-token", phoneNumberId: "test-number", templateName: "confirmation", languageCode: "pt_BR" };
  const result = await sendWhatsappTemplateComponents(config, "(48) 99999-9999", [], {
    fetchImpl: async () => ({ ok: true, json: async () => ({ messages: [{ id: "wamid.test-notice" }] }) }),
  });
  assert.deepEqual(result, { status: DeliveryStatus.SENT, wamid: "wamid.test-notice" });
});

test("WhatsApp refuses missing recipient before network and sanitizes network errors", async () => {
  const config = { accessToken: "test-token", phoneNumberId: "test-number", templateName: "confirmation", languageCode: "pt_BR" };
  assert.equal((await sendWhatsappTemplateComponents(config, "123", [], { fetchImpl: async () => assert.fail("no request") })).status, DeliveryStatus.SKIPPED);
  const result = await sendWhatsappTemplateComponents(config, "48999999999", [], { fetchImpl: async () => { throw new Error("secret-token private-number"); } });
  assert.equal(result.status, DeliveryStatus.FAILED);
  assert.equal(JSON.stringify(result).includes("secret-token"), false);
});

test("WhatsApp maps provider template errors to a safe code and reports the template status", async () => {
  const config = { accessToken: "test-token", phoneNumberId: "test-number", templateName: "confirmation", languageCode: "pt_BR" };
  for (const [code, templateStatus] of [[132015, "PAUSED"], [132016, "DISABLED"], [132001, "NOT_FOUND"], [132000, ""]]) {
    const result = await sendWhatsappTemplateComponents(config, "48999999999", [], {
      fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { code, message: "private-provider-details" } }) }),
    });
    assert.equal(result.status, DeliveryStatus.FAILED);
    assert.equal(result.code, DeliveryCode.TEMPLATE_UNAVAILABLE);
    assert.equal(result.templateStatus, templateStatus);
    assert.equal(JSON.stringify(result).includes("private-provider-details"), false);
  }
  const other = await sendWhatsappTemplateComponents(config, "48999999999", [], {
    fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 100 } }) }),
  });
  assert.equal(other.code, DeliveryCode.PROVIDER_REJECTED);
  assert.equal(other.templateStatus, undefined);
});

test("EmailJS sends with the account and the template of the server's variables, always with the private key", async (t) => {
  const bodies = [];
  const fetchImpl = async (_url, options) => { bodies.push(JSON.parse(options.body)); return { ok: true }; };
  await createEmailSender({ loadAccount, fetchImpl })(emailInput);
  useServerCredentials(t, { ...TEST_EMAIL_CREDENTIALS, EMAILJS_SERVICE_ID: "env-service", EMAILJS_TEMPLATE_ID: "env-template" });
  await createEmailSender({ fetchImpl })(emailInput);
  assert.deepEqual([bodies[0].service_id, bodies[0].template_id, bodies[0].user_id, bodies[0].accessToken], ["test-service", "test-template", "test-public", "test-private"]);
  assert.deepEqual([bodies[1].service_id, bodies[1].template_id, bodies[1].user_id, bodies[1].accessToken], ["env-service", "env-template", "test-public", "test-private"]);
});

test("an incomplete account, the private key included, never reaches the provider", async () => {
  const fetchImpl = async () => assert.fail("provider must not be contacted");
  for (const name of Object.keys(emailAccount)) {
    const result = await createEmailSender({ loadAccount: async () => ({ ...emailAccount, [name]: "" }), fetchImpl })(emailInput);
    assert.equal(result.status, DeliveryStatus.SKIPPED);
    assert.equal(result.code, DeliveryCode.NOT_CONFIGURED);
  }
  assert.equal((await createEmailSender({ fetchImpl })(emailInput)).code, DeliveryCode.NOT_CONFIGURED, "no account in the server's variables");
});
