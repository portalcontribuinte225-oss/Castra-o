import test from "node:test";
import assert from "node:assert/strict";
import { DeliveryCode } from "../../shared/notification-contract.js";
import { getRuntimeConfig, postWhatsappServiceMessage, sendWhatsappTemplateComponents } from "../src/services/whatsapp.js";
import { fetchGraphTemplates } from "../src/services/whatsapp-graph-templates.js";
import { readFlow } from "../src/services/whatsapp-flow/flow-meta.js";
import { sendWhatsappMedia, uploadWhatsappMedia, markWhatsappRead } from "../src/services/whatsapp-cloud-messages.js";
import { confidentialTemplate, maskNumbers } from "../src/services/whatsapp-chat/sensitive-content.js";
import { PHONE_ID, CITIZEN } from "./fixtures/whatsapp-webhook.js";

function setup(slug, wabaId = "1128752859860519") {
  const config = { phoneNumberId: PHONE_ID, tokenVariable: "WHATSAPP_TOKEN_LOCAL", wabaId, slug: "padrao", pilot: true };
  return { ...getRuntimeConfig(config, { WHATSAPP_TOKEN_LOCAL: "test-only" }, slug), templateName: "demo", languageCode: "pt_BR" };
}

const components = text => [{ type: "body", parameters: [{ type: "text", text }] }];
const pilot = setup("padrao");

test("all Graph transports switch together for the pilot only, ignoring stored pilot and slug", async () => {
  for (const [runtime, version] of [[pilot, "v27.0"], [setup("other"), "v21.0"], [setup("padrao", "123"), "v21.0"], [setup(undefined), "v21.0"]]) {
    const calls = [];
    const options = { fetchImpl: async url => {
      calls.push(url);
      return Response.json({ data: [], id: "demo", messages: [{ id: "fake" }] });
    } };
    await fetchGraphTemplates(runtime, options);
    await readFlow(runtime, "demo", options);
    await uploadWhatsappMedia(runtime, { buffer: new Uint8Array(), mimeType: "image/png", filename: "photo.png" }, options);
    await markWhatsappRead(runtime, "0000000000000", options);
    await sendWhatsappTemplateComponents(runtime, CITIZEN, components("Protocolo 1234567/2026 · 21/12/2026"), options);
    await postWhatsappServiceMessage(runtime, CITIZEN, { type: "interactive", interactive: {
      action: { parameters: { flow_id: PHONE_ID, flow_token: CITIZEN }, sections: [{ rows: [{ id: PHONE_ID, title: "Centro" }] }] },
    } }, options);
    assert.equal(calls.length, 6);
    assert.ok(calls.every(url => url.startsWith("https://graph.facebook.com/" + version + "/")));
  }
});

test("pilot blocks confidential content at the last transport boundary without a network call", async () => {
  let calls = 0;
  const options = { fetchImpl: async () => { calls++; return Response.json({ messages: [{ id: "fake" }] }); } };
  for (const text of ["000.000.000-00", "00000000000", "00.000.000/0000-00", "RG: 1234567",
    "0000 0000 0000 0000", "Conta corrente 12345-6", "00000\u200B000000", "senha: oculta", "00.000.000-X"]) {
    assert.notEqual(maskNumbers(text), text, text);
    const result = await sendWhatsappTemplateComponents(pilot, CITIZEN, components(text), options);
    assert.equal(result.code, DeliveryCode.WHATSAPP_PRIVATE_DATA, text);
  }
  assert.ok(confidentialTemplate({ bodyText: "RG {{1}}" }, components("1234567")));
  for (const body of [
    { type: "text", text: { body: "CPF 000.000.000-00" } },
    { type: "interactive", interactive: { action: { parameters: { url: "https://example.org/?cpf=000%2E000%2E000-00" } } } },
    { type: "interactive", interactive: { action: { sections: [{ rows: [{ description: "RG 1234567" }] }] } } },
  ]) assert.equal((await postWhatsappServiceMessage(pilot, CITIZEN, body, options)).transportCode, DeliveryCode.WHATSAPP_PRIVATE_DATA);
  const media = { kind: "document", filename: "000.000.000-00.pdf", mediaId: PHONE_ID };
  assert.equal((await sendWhatsappMedia(pilot, CITIZEN, media, options)).code, DeliveryCode.WHATSAPP_PRIVATE_DATA);
  assert.equal((await uploadWhatsappMedia(pilot, media, options)).code, DeliveryCode.WHATSAPP_PRIVATE_DATA);
  assert.equal(calls, 0);
  await sendWhatsappTemplateComponents(setup("other"), CITIZEN, components("000.000.000-00"), options);
  assert.equal(calls, 1);
});
