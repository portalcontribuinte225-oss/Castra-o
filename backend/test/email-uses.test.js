import test from "node:test";
import assert from "node:assert/strict";
import { listEmailUses, resolveEmailUse, setEmailUseActive } from "../src/services/email-uses.js";
import { EMAIL_ACTIVE_USES_CONFIG_KEY, isEmailUseActive, normalizeEmailActiveUses } from "../../shared/email-contract.js";
import { EmailUseKind, EmailVariable, emailUses, getEmailUse } from "../../shared/email-uses-contract.js";
import { ServerCredential } from "../../shared/server-credential-contract.js";
import { AuthPurpose } from "../../shared/auth-contract.js";
import { DeliveryCode, NotificationEvent } from "../../shared/notification-contract.js";
import { fakeEmailDatabase } from "./fixtures/email-config-db.js";
import { clearServerCredentials, replaceServerCredentials, TEST_EMAIL_CREDENTIALS } from "./fixtures/server-credentials.js";

// The platform account and its template come from the server's variables; these tests use a fake one.
clearServerCredentials();
Object.assign(process.env, TEST_EMAIL_CREDENTIALS);

const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const municipalities = { [MUNICIPALITY]: { name: "Test Town" }, [OTHER]: { name: "Other Town" } };
const RESET = AuthPurpose.PASSWORD_RESET;
const CONFIRMED = NotificationEvent.SCHEDULE_CONFIRMED;
const COMPLETED = NotificationEvent.COMPLETED;
const switchesOf = (municipalityId) => `${EMAIL_ACTIVE_USES_CONFIG_KEY}:${municipalityId}`;
const withoutTemplate = { ...TEST_EMAIL_CREDENTIALS, [ServerCredential.EMAILJS_TEMPLATE_ID]: "" };

test("there are eight active notice types and five account messages", () => {
  assert.equal(emailUses.length, 13);
  assert.equal(emailUses.filter(({ kind }) => kind === EmailUseKind.NOTICE).length, 8);
  assert.equal(emailUses.filter(({ kind }) => kind === EmailUseKind.ACCESS).length, 5);
  assert.equal(getEmailUse("initial_password"), null);
  assert.equal(new Set(emailUses.map(({ key }) => key)).size, emailUses.length);
  for (const event of Object.values(NotificationEvent)) assert.ok(getEmailUse(event), event);
  assert.equal(getEmailUse(AuthPurpose.VERIFY_PHONE), null);
  assert.deepEqual(emailUses.filter(({ defaultActive }) => defaultActive).map(({ key }) => key), [RESET]);
});

test("every e-mail fills the same variables of the single template, and no message keeps a list of its own", () => {
  assert.deepEqual(Object.values(EmailVariable), ["to_email", "subject", "sender_name", "title", "greeting", "paragraphs", "has_details", "details", "code",
    "action_url", "action_label", "municipality_name", "municipality_brasao_url", "department_name", "department_logo_url", "municipality_contact",
    "municipality_email"]);
  for (const use of emailUses) assert.deepEqual(Object.keys(use).sort(), ["defaultActive", "key", "kind", "label"], use.key);
});

test("stored switches keep only known uses, and an explicit false survives the password default", () => {
  assert.deepEqual(normalizeEmailActiveUses({ active: { [RESET]: false, [CONFIRMED]: true, unknown: true, [AuthPurpose.VERIFY_EMAIL]: "yes" } }), { [RESET]: false, [CONFIRMED]: true });
  assert.equal(isEmailUseActive({}, RESET), true);
  assert.equal(isEmailUseActive({ [RESET]: false }, RESET), false);
  assert.equal(isEmailUseActive({}, CONFIRMED), false);
});

test("each row says which message it is and whether the municipality turned it on, and nothing of a template", async () => {
  const database = fakeEmailDatabase({ municipalities, configs: { [switchesOf(MUNICIPALITY)]: { active: { [CONFIRMED]: true } } } });
  const rows = await listEmailUses({ municipalityId: MUNICIPALITY, database });
  assert.equal(rows.length, emailUses.length);
  for (const row of rows) assert.deepEqual(Object.keys(row), ["key", "kind", "label", "active"], row.key);
  const inListOrder = (keys) => emailUses.map(({ key }) => key).filter((key) => keys.includes(key));
  assert.deepEqual(rows.filter(({ active }) => active).map(({ key }) => key), inListOrder([CONFIRMED, RESET]));
  assert.equal((await listEmailUses({ municipalityId: null, database })).some(({ active }) => active), false);
});

test("a use can only be turned on with the account and its template integrated; turning off is always allowed", async () => {
  const database = fakeEmailDatabase({ municipalities });
  for (const env of [{}, withoutTemplate]) {
    await assert.rejects(setEmailUseActive({ municipalityId: MUNICIPALITY, use: CONFIRMED, active: true, database, env }), { status: 400 });
  }
  await setEmailUseActive({ municipalityId: MUNICIPALITY, use: CONFIRMED, active: false, database, env: {} });
  assert.deepEqual(database.store.get(switchesOf(MUNICIPALITY)), { active: { [CONFIRMED]: false } });
  await setEmailUseActive({ municipalityId: MUNICIPALITY, use: COMPLETED, active: true, database });
  assert.deepEqual(database.store.get(switchesOf(MUNICIPALITY)), { active: { [CONFIRMED]: false, [COMPLETED]: true } });
});

test("turning a use on is stored and audited for that municipality only", async () => {
  const database = fakeEmailDatabase({ municipalities });
  await setEmailUseActive({ municipalityId: MUNICIPALITY, use: CONFIRMED, active: true, audit: { userId: "admin-1", municipalityId: OTHER }, database });
  assert.deepEqual(database.store.get(switchesOf(MUNICIPALITY)), { active: { [CONFIRMED]: true } });
  assert.equal(database.store.has(switchesOf(OTHER)), false);
  assert.deepEqual([database.audits[0].action, database.audits[0].municipalityId, database.audits[0].changes], ["EMAIL_USE_UPDATE", MUNICIPALITY, { use: CONFIRMED, active: true }]);
  await setEmailUseActive({ municipalityId: MUNICIPALITY, use: RESET, active: false, database });
  assert.deepEqual(database.store.get(switchesOf(MUNICIPALITY)), { active: { [CONFIRMED]: true, [RESET]: false } });
});

test("the switch request is validated: known use, real boolean, existing municipality", async () => {
  const database = fakeEmailDatabase({ municipalities });
  for (const body of [{ use: "unknown", active: true }, { use: AuthPurpose.VERIFY_PHONE, active: true }, { use: CONFIRMED, active: "true" }, { use: CONFIRMED }]) {
    await assert.rejects(setEmailUseActive({ municipalityId: MUNICIPALITY, ...body, database }), { status: 400 }, JSON.stringify(body));
  }
  await assert.rejects(setEmailUseActive({ municipalityId: "33333333-3333-4333-8333-333333333333", use: CONFIRMED, active: true, database }), { status: 404 });
  await assert.rejects(setEmailUseActive({ municipalityId: null, use: CONFIRMED, active: true, database }), { status: 400 });
});

test("resolving a use answers whether it may be sent: on for the municipality first, then the account", async () => {
  const database = fakeEmailDatabase({ municipalities });
  assert.deepEqual(await resolveEmailUse({ municipalityId: MUNICIPALITY, use: RESET, database }), { ok: true });
  assert.deepEqual(await resolveEmailUse({ municipalityId: MUNICIPALITY, use: CONFIRMED, database }), { ok: false, code: DeliveryCode.CHANNEL_DISABLED });
  await setEmailUseActive({ municipalityId: MUNICIPALITY, use: CONFIRMED, active: true, database });
  assert.deepEqual(await resolveEmailUse({ municipalityId: MUNICIPALITY, use: CONFIRMED, database }), { ok: true });
  assert.equal((await resolveEmailUse({ municipalityId: OTHER, use: CONFIRMED, database })).code, DeliveryCode.CHANNEL_DISABLED);
  const gap = fakeEmailDatabase({ municipalities, configs: { [switchesOf(MUNICIPALITY)]: { active: { [COMPLETED]: true } } } });
  assert.deepEqual(await resolveEmailUse({ municipalityId: MUNICIPALITY, use: COMPLETED, database: gap, env: withoutTemplate }), { ok: false, code: DeliveryCode.NOT_CONFIGURED });
});

test("an explicit off beats the password-recovery default, and the platform (no municipality) has no switch", async () => {
  const database = fakeEmailDatabase({ municipalities, configs: { [switchesOf(MUNICIPALITY)]: { active: { [RESET]: false } } } });
  assert.equal((await resolveEmailUse({ municipalityId: MUNICIPALITY, use: RESET, database })).code, DeliveryCode.CHANNEL_DISABLED);
  assert.deepEqual(await resolveEmailUse({ municipalityId: null, use: RESET, database }), { ok: true });
  assert.equal((await resolveEmailUse({ municipalityId: null, use: CONFIRMED, database })).ok, true);
  assert.equal((await resolveEmailUse({ municipalityId: null, use: AuthPurpose.VERIFY_PHONE, database })).code, DeliveryCode.NOT_CONFIGURED);
});

test("an account without its template makes every use unavailable, even the platform recovery", async (t) => {
  t.after(replaceServerCredentials(withoutTemplate));
  const database = fakeEmailDatabase({ municipalities });
  assert.equal((await resolveEmailUse({ municipalityId: null, use: RESET, database })).code, DeliveryCode.NOT_CONFIGURED);
  assert.equal((await resolveEmailUse({ municipalityId: MUNICIPALITY, use: RESET, database })).code, DeliveryCode.NOT_CONFIGURED);
});
