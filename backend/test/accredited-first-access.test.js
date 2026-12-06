import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { AccessRequestStatus, ACCREDITED_ROLES } from "../../shared/access-request-contract.js";
import { AuthPurpose } from "../../shared/auth-contract.js";
import { EMAIL_ACTIVE_USES_CONFIG_KEY } from "../../shared/email-contract.js";
import { EmailVariable } from "../../shared/email-uses-contract.js";
import { AUTH_TEST_MUNICIPALITY, AUTH_TEST_OTHER_MUNICIPALITY, AUTH_TEST_PASSWORD, authHttpFixture, authUser } from "./fixtures/auth-http.js";

test("first access sends a code only to the saved email of an approved accreditation", async (t) => {
  const user = authUser({ role: "protetor", email: "protector@example.test", accreditation_activation_pending: true,
    accreditation_status: AccessRequestStatus.APPROVED, must_change_password: true });
  const { request, messages, challenges } = await authHttpFixture(t, [user], { emailEnabled: true, configs: {
    [`${EMAIL_ACTIVE_USES_CONFIG_KEY}:${AUTH_TEST_MUNICIPALITY}`]: { active: { [AuthPurpose.REQUEST_TRACKING]: true } },
  } });
  const start = (email) => request("/auth/accredited-first-access", { method: "POST", body: { municipalityId: AUTH_TEST_MUNICIPALITY, email } });
  const unknown = await start("unknown@example.test");
  const approved = await start("  PROTECTOR@example.test ");
  assert.equal(unknown.status, 200);
  assert.equal(approved.status, 200);
  assert.deepEqual(Object.keys(unknown.body), Object.keys(approved.body));
  assert.equal(challenges.has(unknown.body.challengeId), false);
  for (let attempt = 0; attempt < 25 && !challenges.get(approved.body.challengeId)?.delivery; attempt += 1) await delay(10);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].template_params[EmailVariable.TO_EMAIL], user.email);
  assert.match(messages[0].template_params[EmailVariable.CODE], /^\d{6}$/);
});

test("approved ONG and protector accounts activate only after a valid, single-use municipal code", async (t) => {
  const usersToActivate = ACCREDITED_ROLES.map((role) => authUser({ role, email: `${role}@example.test`, cpf: null,
    accreditation_activation_pending: true, accreditation_status: AccessRequestStatus.APPROVED, must_change_password: true }));
  const { request, users, challenge } = await authHttpFixture(t, usersToActivate);
  for (const user of usersToActivate) {
    const login = { identifier: user.email, password: AUTH_TEST_PASSWORD };
    assert.equal((await request("/auth/login", { method: "POST", body: login })).status, 401);
    const issued = await challenge(user, AuthPurpose.ACCREDITED_FIRST_ACCESS, user.email);
    const body = { municipalityId: AUTH_TEST_MUNICIPALITY, challengeId: issued.challenge.id, password: "a new selected password", code: issued.code };
    const confirm = (data) => request("/auth/accredited-first-access/confirm", { method: "POST", body: data });
    assert.equal((await confirm({ ...body, municipalityId: AUTH_TEST_OTHER_MUNICIPALITY })).status, 400);
    assert.equal((await confirm({ ...body, code: body.code === "000000" ? "000001" : "000000" })).status, 400);
    const result = await confirm(body);
    assert.equal(result.status, 200);
    assert.equal(result.body.user.role, user.role);
    assert.equal(result.body.user.mustChangePassword, false);
    assert.equal(users.get(user.id).accreditation_activation_pending, false);
    assert.equal((await request("/protected", { token: result.body.token })).status, 200);
    assert.equal((await confirm(body)).status, 400);
  }
});

test("an expired first-access code cannot activate a pending account", async (t) => {
  const user = authUser({ role: "ong", email: "ong@example.test", accreditation_activation_pending: true,
    accreditation_status: AccessRequestStatus.APPROVED, must_change_password: true });
  const { request, challenge, challenges, users } = await authHttpFixture(t, [user]);
  const issued = await challenge(user, AuthPurpose.ACCREDITED_FIRST_ACCESS, user.email);
  challenges.get(issued.challenge.id).expires_at = new Date(0);
  const response = await request("/auth/accredited-first-access/confirm", { method: "POST", body: {
    municipalityId: AUTH_TEST_MUNICIPALITY, challengeId: issued.challenge.id, password: "a new selected password", code: issued.code,
  } });
  assert.equal(response.status, 400);
  assert.equal(users.get(user.id).accreditation_activation_pending, true);
});
