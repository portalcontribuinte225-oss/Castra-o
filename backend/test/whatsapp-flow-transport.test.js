import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import { createFlowEndpoint } from "../src/services/whatsapp-flow/flow-endpoint.js";
import { decryptFlowRequest, deriveFlowPublicKey, encryptFlowResponse, readFlowCredentials, verifyFlowSignature } from "../src/services/whatsapp-flow/flow-crypto.js";
import { FlowMediaIssue, flowFileAsUpload, readFlowMedia } from "../src/services/whatsapp-flow/flow-media.js";
import { createFlowSession, flowSessionPhone, hashFlowToken } from "../src/services/whatsapp-flow/flow-session.js";
import { FlowHttpStatus, FlowRefusal } from "../src/services/whatsapp-flow/flow-contract.js";
import { PHOTO_DEFINITION } from "../src/services/documents/document-policy.js";
import { MUNICIPALITY_ID, PNG, SESSION_PHONE, encryptFlowMedia, fakeFetch, fakeSessionDatabase, openFlowResponse, sealFlowRequest } from "./fixtures/whatsapp-flow.js";

const APP_SECRET = "flow-tests-app-secret-value";
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const PRIVATE_PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const PUBLIC_PEM = publicKey.export({ type: "spki", format: "pem" });
const ENV = { WHATSAPP_APP_SECRET: APP_SECRET, WHATSAPP_FLOW_PRIVATE_KEY: PRIVATE_PEM.replace(/\n/g, "\\n") };
const asBase64 = (pem) => Buffer.from(pem, "utf8").toString("base64");
const sign = (raw, secret = APP_SECRET) => `sha256=${crypto.createHmac("sha256", secret).update(raw).digest("hex")}`;

test("the private key accepts PEM with real or escaped line breaks and Base64 of a PEM file, and the public key comes from it", () => {
  const formats = [
    { encode: (pem) => `  ${pem}  `, expected: (pem) => pem.trim() },
    { encode: (pem) => pem.replace(/\n/g, "\\n"), expected: (pem) => pem },
    { encode: asBase64, expected: (pem) => pem },
  ];
  for (const { encode, expected } of formats) {
    const credentials = readFlowCredentials({ ...ENV, WHATSAPP_FLOW_PRIVATE_KEY: encode(PRIVATE_PEM) });
    assert.equal(credentials.privateKey, expected(PRIVATE_PEM));
    assert.equal(deriveFlowPublicKey(credentials), PUBLIC_PEM);
  }
  assert.equal(deriveFlowPublicKey({ privateKey: "", passphrase: "" }), "");
});

test("invalid Flow keys are rejected without logging their contents", (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const invalid = "test-invalid-flow-key";
  const credentials = readFlowCredentials({ ...ENV, WHATSAPP_FLOW_PRIVATE_KEY: asBase64(invalid) });
  assert.equal(credentials.privateKey, "");
  const warnings = JSON.stringify(warn.mock.calls.map(({ arguments: args }) => args));
  assert.equal(warn.mock.callCount(), 1);
  assert.ok(!warnings.includes(invalid));
  assert.ok(!warnings.includes(asBase64(invalid)));
});

test("a Flow request opens with the private key and its answer closes with the flipped IV", () => {
  const credentials = readFlowCredentials(ENV);
  assert.equal(credentials.privateKey, PRIVATE_PEM);
  const sealed = sealFlowRequest({ action: "ping", version: "3.0" }, publicKey);
  const opened = decryptFlowRequest(sealed.body, credentials);
  assert.deepEqual(opened.payload, { action: "ping", version: "3.0" });
  const answer = encryptFlowResponse({ data: { status: "active" } }, opened);
  assert.deepEqual(openFlowResponse(answer, sealed), { data: { status: "active" } });
  const other = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey;
  assert.throws(() => decryptFlowRequest(sealFlowRequest({ action: "ping" }, other).body, credentials), (error) => error.status === FlowHttpStatus.DECRYPTION_FAILED);
});

test("the signature is the HMAC of the raw body with the App Secret", () => {
  const raw = Buffer.from('{"a":1}');
  assert.equal(verifyFlowSignature(raw, sign(raw), APP_SECRET), true);
  assert.equal(verifyFlowSignature(raw, sign(raw, "another-secret-value"), APP_SECRET), false);
  assert.equal(verifyFlowSignature(raw, "", APP_SECRET), false);
  assert.equal(verifyFlowSignature(raw, sign(raw), ""), false);
});

test("a file of the Flow is checked and opened, and only the types the document accepts become attachments", async () => {
  const media = encryptFlowMedia(PNG);
  const fetchImpl = fakeFetch(new Map([[media.item.cdn_url, media.file]]));
  const file = await readFlowMedia(media.item, { fetchImpl });
  assert.deepEqual(file.bytes, PNG);
  const { upload } = flowFileAsUpload(file, PHOTO_DEFINITION);
  assert.equal(upload.fileType, "image/png");
  assert.match(upload.dataUrl, /^data:image\/png;base64,/);
  assert.match(flowFileAsUpload(file, { id: "residence", name: "Comprovante", accept: ["application/pdf"], maxSizeMb: 5 }).error, /formato permitido/);

  const tampered = { ...media.item, encryption_metadata: { ...media.item.encryption_metadata, plaintext_hash: "x" } };
  await assert.rejects(readFlowMedia(tampered, { fetchImpl }), (error) => error.issue === FlowMediaIssue.INVALID);
  await assert.rejects(readFlowMedia({ ...media.item, cdn_url: "https://cdn.example.test/missing" }, { fetchImpl }), (error) => error.issue === FlowMediaIssue.UNAVAILABLE);
  await assert.rejects(readFlowMedia({ ...media.item, cdn_url: "http://cdn.example.test/media/1" }, { fetchImpl }), (error) => error.issue === FlowMediaIssue.INVALID);
});

test("the conversation's phone is kept as 11 digits, without the country code", () => {
  assert.equal(flowSessionPhone(`55${SESSION_PHONE}`), SESSION_PHONE);
  assert.equal(flowSessionPhone(`(11) 98765-4321`), SESSION_PHONE);
  assert.equal(flowSessionPhone("1133334444"), "");
});

async function serve(t, endpoint) {
  const app = express();
  app.post("/flow", express.raw({ type: () => true }), endpoint);
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${server.address().port}/flow`;
}

test("the endpoint refuses a bad signature (432), what it cannot open (421) and an unknown token (427), and answers sealed", async (t) => {
  const database = fakeSessionDatabase({ token_hash: hashFlowToken("known"), municipality_id: MUNICIPALITY_ID, phone: SESSION_PHONE, progress: {},
    screen: null, request_id: "33333333-3333-4333-8333-333333333333", protocol: "000009/2026", expires_at: new Date(Date.now() + 3600_000) });
  const env = { ...ENV, WHATSAPP_FLOW_PRIVATE_KEY: asBase64(PRIVATE_PEM) };
  const warnings = [];
  const logger = { warn: (...args) => warnings.push(args), error: () => {} };
  const url = await serve(t, createFlowEndpoint({ database, logger, loadCatalog: async () => { throw new Error("not reached"); } }, env));
  const post = (body, signature) => fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": signature }, body });

  const ping = sealFlowRequest({ action: "ping", version: "3.0" }, publicKey);
  const pingRaw = JSON.stringify(ping.body);
  assert.equal((await post(pingRaw, sign(pingRaw, "wrong-secret-value-123"))).status, FlowHttpStatus.INVALID_SIGNATURE);
  assert.equal((await post("not json", sign("not json"))).status, FlowHttpStatus.DECRYPTION_FAILED);
  const pong = await post(pingRaw, sign(pingRaw));
  assert.equal(pong.status, 200);
  assert.deepEqual(openFlowResponse(await pong.text(), ping), { data: { status: "active" } });

  const unknown = JSON.stringify(sealFlowRequest({ action: "INIT", flow_token: "unknown", data: {} }, publicKey).body);
  assert.equal((await post(unknown, sign(unknown))).status, FlowHttpStatus.INVALID_TOKEN);
  // Each refusal leaves only its reason and status in the log: no token, no body, nothing about the person. (The test client may send a
  // refused request twice on a reused connection, so the reasons are compared once each.)
  const logged = [...new Map(warnings.map(([, details]) => [details.reason, details])).values()];
  assert.deepEqual(logged, [
    { reason: FlowRefusal.SIGNATURE_INVALID, status: FlowHttpStatus.INVALID_SIGNATURE },
    { reason: FlowRefusal.DECRYPTION_FAILED, status: FlowHttpStatus.DECRYPTION_FAILED },
    { reason: FlowRefusal.TOKEN_UNKNOWN, status: FlowHttpStatus.INVALID_TOKEN },
  ]);
  assert.ok(warnings.every(([, details]) => Object.keys(details).sort().join() === "reason,status"));

  // A session that already registered its request answers its protocol again.
  const known = sealFlowRequest({ action: "INIT", flow_token: "known", data: {} }, publicKey);
  const knownRaw = JSON.stringify(known.body);
  const done = await post(knownRaw, sign(knownRaw));
  assert.deepEqual(openFlowResponse(await done.text(), known), { screen: "CONCLUIDO", data: { protocolo: "000009/2026", protocolo_texto: "Protocolo oficial: 000009/2026" } });

  const withoutKeys = await serve(t, createFlowEndpoint({ database, logger }, {}));
  assert.equal((await fetch(withoutKeys, { method: "POST", body: pingRaw })).status, 500);
});

test("a session belongs to an active municipality and one valid phone, and only the hash of its token is stored", async () => {
  const queries = [];
  const database = { async query(sql, params) {
    queries.push({ sql: sql.trim(), params });
    if (sql.includes("FROM municipalities")) return { rows: params[0] === MUNICIPALITY_ID ? [{ id: MUNICIPALITY_ID, name: "Cidade Teste" }] : [] };
    return { rows: [] };
  } };
  const now = new Date("2026-12-01T12:00:00Z");
  const { token, expiresAt } = await createFlowSession({ municipalityId: MUNICIPALITY_ID, phone: `55${SESSION_PHONE}`, database, now });
  const insert = queries.find((query) => query.sql.startsWith("INSERT INTO whatsapp_flow_sessions"));
  assert.deepEqual(insert.params.slice(0, 3), [hashFlowToken(token), MUNICIPALITY_ID, SESSION_PHONE]);
  assert.ok(!JSON.stringify(insert.params).includes(token));
  assert.equal(expiresAt.toISOString(), "2026-12-04T12:00:00.000Z");
  assert.ok(queries.some((query) => query.sql.startsWith("DELETE FROM whatsapp_flow_sessions")));
  await assert.rejects(createFlowSession({ municipalityId: MUNICIPALITY_ID, phone: "1133334444", database, now }), /celular completo/);
  await assert.rejects(createFlowSession({ municipalityId: "22222222-2222-4222-8222-222222222222", phone: SESSION_PHONE, database, now }), /município ativo/);
});
