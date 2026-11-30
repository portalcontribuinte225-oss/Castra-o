import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { FlowHealthCheck, checkFlowHealth, registerFlowKey } from "../src/services/whatsapp-flow/flow-health.js";
import { clearServerCredentials } from "./fixtures/server-credentials.js";

clearServerCredentials();

const MUNICIPALITY_ID = "11111111-1111-4111-8111-111111111111";
const PHONE_NUMBER_ID = "100000000000001";
const WABA_ID = "100000000000002";
const FLOW_ID = "100000000000003";
const APP_ID = "100000000000004";
const TOKEN = "fake-whatsapp-token";
const APP_SECRET = "flow-health-tests-app-secret";
const PUBLIC_URL = "https://protecao.example.test";
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const PUBLIC_PEM = publicKey.export({ type: "spki", format: "pem" });
const OTHER_PEM = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ type: "spki", format: "pem" });
const ENV = {
  WHATSAPP_TOKEN_TEST: TOKEN, WHATSAPP_APP_SECRET: APP_SECRET, APP_PUBLIC_URL: PUBLIC_URL,
  WHATSAPP_FLOW_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "\\n"),
};

function database(value = { phoneNumberId: PHONE_NUMBER_ID, wabaId: WABA_ID, tokenVariable: "WHATSAPP_TOKEN_TEST", start: { flowId: FLOW_ID } }) {
  return { async query(sql, values) {
    assert.match(sql, /FROM config/);
    assert.deepEqual(values, ["whatsapp", MUNICIPALITY_ID]);
    return { rows: [{ value }] };
  } };
}

const healthyFlow = {
  id: FLOW_ID, status: "PUBLISHED", endpoint_uri: `${PUBLIC_URL}/api/whatsapp/flow`, validation_errors: [],
  health_status: { can_send_message: "AVAILABLE" }, application: { id: APP_ID }, whatsapp_business_account: { id: WABA_ID },
};

// A Graph API that answers the number's key, the Flow and the token's app, and records every call.
function meta({ numberKey = PUBLIC_PEM, flow = healthyFlow, appSecretAccepted = true, down = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const target = new URL(url);
    calls.push({ target, options });
    assert.equal(options.headers.Authorization, `Bearer ${TOKEN}`);
    if (down) throw new TypeError("network down");
    if (target.pathname.endsWith("/whatsapp_business_encryption")) {
      return options.method === "POST" ? Response.json({ success: true }) : Response.json({ data: numberKey ? [{ business_public_key: numberKey }] : [] });
    }
    if (target.pathname.endsWith("/app")) {
      const proof = crypto.createHmac("sha256", APP_SECRET).update(TOKEN).digest("hex");
      return appSecretAccepted && target.searchParams.get("appsecret_proof") === proof
        ? Response.json({ id: APP_ID }) : Response.json({ error: { message: "Invalid appsecret_proof" } }, { status: 400 });
    }
    if (target.pathname.endsWith(`/${FLOW_ID}`)) return flow ? Response.json(flow) : Response.json({ error: {} }, { status: 404 });
    throw new Error(`Unexpected call ${target.pathname}`);
  };
  return { calls, fetchImpl };
}

const byCheck = (result) => Object.fromEntries(result.items.map(({ check, ok }) => [check, ok]));

test("a published Flow with the server's key on the number, the system's endpoint and the same app passes every line", async () => {
  const { fetchImpl } = meta();
  const result = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: ENV, fetchImpl });
  assert.deepEqual(byCheck(result), {
    [FlowHealthCheck.SERVER]: true, [FlowHealthCheck.NUMBER_KEY]: true, [FlowHealthCheck.FLOW]: true, [FlowHealthCheck.PUBLISHED]: true,
    [FlowHealthCheck.VALID]: true, [FlowHealthCheck.ENDPOINT]: true, [FlowHealthCheck.SENDING]: true, [FlowHealthCheck.APP]: true,
  });
  assert.equal(result.canRegisterKey, false);
});

test("each problem becomes a line to fix, and a key that is not the server's can be registered", async () => {
  const flow = { ...healthyFlow, status: "DRAFT", endpoint_uri: "https://other.example.test/flow", validation_errors: [{ error: "x" }],
    health_status: { can_send_message: "BLOCKED" }, application: { id: "999" }, whatsapp_business_account: { id: "888" } };
  const { fetchImpl } = meta({ numberKey: OTHER_PEM, flow });
  const result = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: ENV, fetchImpl });
  const checks = byCheck(result);
  for (const check of [FlowHealthCheck.NUMBER_KEY, FlowHealthCheck.FLOW, FlowHealthCheck.PUBLISHED, FlowHealthCheck.VALID, FlowHealthCheck.ENDPOINT,
    FlowHealthCheck.SENDING, FlowHealthCheck.APP]) assert.equal(checks[check], false, check);
  assert.equal(result.canRegisterKey, true);
  assert.match(result.items.find(({ check }) => check === FlowHealthCheck.ENDPOINT).message, /protecao\.example\.test\/api\/whatsapp\/flow/);
  const wrongSecret = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: ENV, fetchImpl: meta({ appSecretAccepted: false }).fetchImpl });
  assert.match(wrongSecret.items.find(({ check }) => check === FlowHealthCheck.APP).message, /App Secret/);
});

test("without the Meta nothing is said to be right, and without the WhatsApp of the municipality nothing is asked", async () => {
  const offline = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: ENV, fetchImpl: meta({ down: true }).fetchImpl });
  assert.equal(byCheck(offline)[FlowHealthCheck.NUMBER_KEY], null);
  assert.equal(byCheck(offline)[FlowHealthCheck.FLOW], false);
  assert.equal(offline.canRegisterKey, false);
  const unused = meta();
  const unconfigured = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID }, { database: database({}), env: ENV, fetchImpl: unused.fetchImpl });
  assert.deepEqual(byCheck(unconfigured), { [FlowHealthCheck.SERVER]: true, [FlowHealthCheck.ACCOUNT]: false });
  assert.equal(unused.calls.length, 0);
  const noKeys = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: { ...ENV, WHATSAPP_FLOW_PRIVATE_KEY: "" }, fetchImpl: meta().fetchImpl });
  assert.equal(byCheck(noKeys)[FlowHealthCheck.SERVER], false);
  assert.equal(noKeys.canRegisterKey, false);
});

test("the Flow being configured on the screen is checked instead of the saved one, and no answer of the Meta reaches the result", async () => {
  const { calls, fetchImpl } = meta({ flow: { ...healthyFlow, id: "100000000000099" } });
  const result = await checkFlowHealth({ municipalityId: MUNICIPALITY_ID, flowId: "100000000000099" }, { database: database(), env: ENV, fetchImpl });
  assert.ok(calls.some(({ target }) => target.pathname.endsWith("/100000000000099")));
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
  assert.equal(JSON.stringify(result).includes(APP_SECRET), false);
});

test("registering the key sends the public half of the server's private key to the number", async () => {
  const { calls, fetchImpl } = meta();
  assert.deepEqual(await registerFlowKey({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: ENV, fetchImpl }), { phoneNumberId: PHONE_NUMBER_ID });
  const post = calls.find(({ options }) => options.method === "POST");
  assert.ok(post.target.pathname.endsWith(`/${PHONE_NUMBER_ID}/whatsapp_business_encryption`));
  assert.equal(new URLSearchParams(post.options.body).get("business_public_key"), PUBLIC_PEM);
  await assert.rejects(registerFlowKey({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: { ...ENV, WHATSAPP_FLOW_PRIVATE_KEY: "" }, fetchImpl }), { status: 409 });
  await assert.rejects(registerFlowKey({ municipalityId: MUNICIPALITY_ID }, { database: database(), env: ENV, fetchImpl: meta({ down: true }).fetchImpl }), { status: 502 });
});
