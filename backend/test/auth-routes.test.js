import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { AuthAudience, AuthErrorCode, AuthPurpose } from "../../shared/auth-contract.js";
import { recoveryDestination } from "../src/services/auth/recovery-token.js";
import { authHttpFixture, authUser, AUTH_TEST_MUNICIPALITY as MUNICIPALITY, AUTH_TEST_OTHER_MUNICIPALITY as OTHER,
  AUTH_TEST_PASSWORD as PASSWORD } from "./fixtures/auth-http.js";

test("tutor CPF login is municipal and profile email never promotes an institutional role", async (t) => {
  const tutor = authUser({ profile_email: "staff@example.test" });
  const staff = authUser({ role: "analista", email: "staff@example.test", cpf: null, profile_email: null });
  const { request } = await authHttpFixture(t, [tutor, staff]);
  const result = await request("/auth/login", { method: "POST", body: { audience: AuthAudience.TUTOR, municipalityId: MUNICIPALITY, identifier: tutor.cpf, password: PASSWORD } });
  assert.equal(result.status, 200); assert.equal(result.body.user.role, "tutor"); assert.equal(result.cacheControl, "no-store");
  assert.equal(JSON.stringify(result.body).includes(tutor.password), false);
  const wrongMunicipality = await request("/auth/login", { method: "POST", body: { audience: AuthAudience.TUTOR, municipalityId: OTHER, identifier: tutor.cpf, password: PASSWORD } });
  assert.equal(wrongMunicipality.status, 401);
  assert.notEqual(wrongMunicipality.body.code, AuthErrorCode.SESSION_INVALID);
  const staffLogin = await request("/auth/login", { method: "POST", body: { audience: AuthAudience.STAFF, identifier: staff.email, password: PASSWORD } });
  assert.equal(staffLogin.status, 200); assert.equal(staffLogin.body.user.role, "analista");
});

test("shared, absent and wrong-password tutor email attempts return indistinguishable failures", async (t) => {
  const users = [authUser({ profile_email: "family@example.test" }), authUser({ profile_email: "family@example.test", cpf: "11144477735" }), authUser({ profile_email: "single@example.test" })];
  const { request } = await authHttpFixture(t, users);
  const results = [];
  for (const email of ["family@example.test", "absent@example.test", "single@example.test"]) results.push(await request("/auth/login", {
    method: "POST", body: { audience: AuthAudience.TUTOR, municipalityId: MUNICIPALITY, identifier: email, password: "incorrect password" },
  }));
  assert.equal(results.every(({ status }) => status === 401), true);
  assert.deepEqual(results[0].body, results[1].body); assert.deepEqual(results[1].body, results[2].body);
});

test("first-change ticket can bootstrap and change password but cannot enter protected routes", async (t) => {
  const user = authUser({ must_change_password: true }); const { request, token } = await authHttpFixture(t, [user]);
  const oldToken = token(user);
  assert.equal((await request("/auth/me", { token: oldToken })).body.user.mustChangePassword, true);
  assert.equal((await request("/protected", { token: oldToken })).status, 403);
  const changed = await request("/auth/change-password", { method: "POST", token: oldToken, body: { currentPassword: PASSWORD, password: "new long password for tutor" } });
  assert.equal(changed.status, 200); assert.equal(changed.body.user.mustChangePassword, false);
  const revoked = await request("/protected", { token: oldToken });
  assert.equal(revoked.status, 401);
  assert.equal(revoked.body.code, AuthErrorCode.SESSION_INVALID);
  assert.equal((await request("/protected", { token: changed.body.token })).status, 200);
});

test("only one concurrent reset consumes a code and previous sessions are revoked", async (t) => {
  const user = authUser(); const fixture = await authHttpFixture(t, [user]); const oldToken = fixture.token(user);
  const pending = await fixture.challenge(user, AuthPurpose.PASSWORD_RESET, recoveryDestination("email", user.profile_email));
  const results = await Promise.all([1, 2].map(() => fixture.request("/auth/reset-password", { method: "POST", body: {
    audience: AuthAudience.TUTOR, municipalityId: MUNICIPALITY, challengeId: pending.challenge.id, code: pending.code, password: "new reset password phrase",
  } })));
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 400]);
  assert.equal(fixture.users.get(user.id).session_version, 1);
  assert.equal((await fixture.request("/protected", { token: oldToken })).status, 401);
});

test("a tutor edits the allowed fields of their own profile in the session municipality", async (t) => {
  const tutor = authUser({ address: "Rua Anterior, 10", city: "Test City", state: "SC" });
  const foreign = authUser({ municipality_id: OTHER, name: "Other tutor", address: "Other address" });
  const staff = authUser({ role: "analista", email: "staff@example.test", cpf: null });
  const fixture = await authHttpFixture(t, [tutor, foreign, staff]);
  const path = "/auth/tutor/profile";
  const token = fixture.token(tutor);
  const patch = (body, session = token) => fixture.request(path, { method: "PATCH", token: session, body });
  const read = await fixture.request(path, { token });
  assert.equal(read.status, 200);
  assert.equal(read.cacheControl, "no-store");
  assert.deepEqual([read.body.profile.address, read.body.profile.city, read.body.profile.version], ["Rua Anterior, 10", "Test City", 0]);
  assert.equal((await patch({ version: 0, name: "Novo nome" }, "")).status, 401);
  assert.equal((await patch({ version: 0, name: "Novo nome" }, fixture.token(staff))).status, 403);
  for (const field of ["id", "cpf", "municipalityId", "microchip", "role", "emailVerified", "phoneVerified"]) {
    assert.equal((await patch({ version: 0, [field]: "alteração indevida" })).status, 400, field);
  }
  assert.equal((await patch({ version: 0, cep: "888", state: "sc" })).status, 400);
  assert.equal((await patch({ version: 0, email: "inválido" })).status, 400);
  assert.equal((await patch({ version: 0, phone: "1234" })).status, 400);

  const saved = await patch({ version: 0, name: " Maria Souza ", address: "Rua Nova, 25, ap. 2", cep: "88801-000", city: "Outra cidade", state: "rs" });
  assert.equal(saved.status, 200);
  assert.equal(saved.cacheControl, "no-store");
  assert.equal(saved.body.session, undefined);
  assert.deepEqual(saved.body.profile, { ...read.body.profile, name: "Maria Souza", address: "Rua Nova, 25, ap. 2", cep: "88801000",
    city: "Outra cidade", state: "RS", version: 1 });
  const session = await fixture.request("/auth/me", { token });
  assert.deepEqual([session.body.user.name, session.body.user.city, session.body.user.municipalityId], ["Maria Souza", "Outra cidade", MUNICIPALITY]);
  assert.equal(fixture.users.get(foreign.id).address, "Other address");
  assert.equal((await patch({ version: 0, name: "Versão antiga" })).status, 409);
  const audit = fixture.calls.find(({ sql }) => sql.includes("INSERT INTO audit_logs"));
  assert.deepEqual(audit.values.slice(0, 4), [tutor.id, MUNICIPALITY, "TUTOR_DATA_UPDATE", tutor.id]);
  assert.deepEqual(JSON.parse(audit.values[4]), { fields: ["name", "address", "city", "state", "cep"] });
});

test("the same tutor save updates contacts and only the authorized ongoing notices", async (t) => {
  const tutor = authUser({ profile_phone: "48999990000", email_verified_at: new Date(), phone_verified_at: new Date() });
  const fixture = await authHttpFixture(t, [tutor]);
  const token = fixture.token(tutor);
  const path = "/auth/tutor/profile";
  const request = { tutor_id: tutor.id, municipality_id: MUNICIPALITY, status: "NOVA",
    tutor_email: tutor.profile_email, signed_at: new Date(), workflow_data: { followUp: { enabled: true, email: tutor.profile_email, phone: tutor.profile_phone } } };
  fixture.followUps.push(...[
    request,
    { ...request, workflow_data: { followUp: { ...request.workflow_data.followUp, enabled: false } } },
    structuredClone({ ...request, municipality_id: OTHER }),
    structuredClone({ ...request, tutor_id: "another-user" }),
    structuredClone({ ...request, status: "REALIZADA" }),
  ]);

  const first = await fixture.request(path, { method: "PATCH", token, body: { version: 0, email: " NEW@Example.test " } });
  assert.equal(first.status, 200);
  assert.equal(first.body.profile.email, "new@example.test");
  assert.equal(first.body.profile.emailVerified, false);
  assert.equal(first.body.profile.phoneVerified, true);
  const saved = await fixture.request(path, { method: "PATCH", token, body: { version: 1, phone: "(48) 98888-1234" } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.profile.phone, "48988881234");
  assert.equal(saved.body.profile.phoneVerified, false);
  assert.deepEqual(request.workflow_data.followUp, { enabled: true, email: "new@example.test", phone: "48988881234" });
  assert.equal(request.tutor_email, tutor.profile_email);
  for (const row of fixture.followUps.slice(1)) {
    assert.equal(row.workflow_data.followUp.email, tutor.profile_email);
    assert.equal(row.workflow_data.followUp.phone, tutor.profile_phone);
  }
  const contactCleared = await fixture.request(path, { method: "PATCH", token, body: { version: 2, phone: "" } });
  assert.equal(contactCleared.status, 200);
  assert.equal(contactCleared.body.profile.phone, "");
  assert.equal(request.workflow_data.followUp.phone, "");
  assert.equal(fixture.challenges.size, 0);
});

test("a tutor can save a profile and new password together and continue with a renewed session", async (t) => {
  const tutor = authUser();
  const fixture = await authHttpFixture(t, [tutor]);
  const token = fixture.token(tutor);
  const path = "/auth/tutor/profile";
  const password = "new tutor password";
  const pending = await fixture.challenge(tutor, AuthPurpose.VERIFY_EMAIL, tutor.profile_email);
  const saved = await fixture.request(path, { method: "PATCH", token, body: { version: 0, email: "new@example.test", password } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.profile.email, "new@example.test");
  assert.equal(saved.body.session.user.email, "new@example.test");
  assert.equal(await bcrypt.compare(password, fixture.users.get(tutor.id).password), true);
  assert.ok(fixture.challenges.get(pending.challenge.id).consumed_at);
  assert.equal((await fixture.request(path, { token })).status, 401);
  const current = await fixture.request(path, { token: saved.body.session.token });
  assert.equal(current.status, 200);
  assert.deepEqual(current.body.profile, saved.body.profile);
  const loggedActions = fixture.calls.filter(({ sql }) => sql.includes("INSERT INTO audit_logs"))
    .map(({ values }) => [values[2], JSON.parse(values[4])]);
  assert.deepEqual(loggedActions, [["TUTOR_DATA_UPDATE", { fields: ["email"] }], ["PASSWORD_CHANGE", {}]]);
});

test("a tutor can save a password alone and invalid passwords leave the profile intact", async (t) => {
  const tutor = authUser();
  const fixture = await authHttpFixture(t, [tutor]);
  const token = fixture.token(tutor);
  const path = "/auth/tutor/profile";
  const before = await fixture.request(path, { token });
  for (const password of ["short", PASSWORD]) {
    const rejected = await fixture.request(path, { method: "PATCH", token, body: { version: 0, name: "Uncommitted name", password } });
    assert.equal(rejected.status, 400);
  }
  assert.deepEqual((await fixture.request(path, { token })).body, before.body);
  const saved = await fixture.request(path, { method: "PATCH", token, body: { version: 0, password: "another tutor password" } });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.profile, before.body.profile);
  assert.equal((await fixture.request(path, { token: saved.body.session.token })).status, 200);
  assert.equal((await fixture.request(path, { token })).status, 401);
});

test("a combined profile edit rolls back the new password and profile if the password audit fails", async (t) => {
  const tutor = authUser({ address: "Rua Anterior", cep: "88800000" });
  const fixture = await authHttpFixture(t, [tutor], { failAudit: "PASSWORD_CHANGE" });
  const token = fixture.token(tutor);
  const path = "/auth/tutor/profile";
  const { body: before } = await fixture.request(path, { token });
  const failed = await fixture.request(path, { token, method: "PATCH", body: {
    version: 0, name: "Maria Souza", address: "Rua Nova", email: "new@example.test", password: "new tutor password",
  } });
  assert.equal(failed.status, 500);
  assert.deepEqual((await fixture.request(path, { token })).body, before);
  assert.equal(fixture.users.get(tutor.id).password, tutor.password);
});

test("contact confirmation updates only opted-in active requests owned by this municipal tutor", async (t) => {
  const user = authUser({ email_verified_at: new Date() }); const fixture = await authHttpFixture(t, [user]); const token = fixture.token(user);
  fixture.followUps.push(...[
    { tutor_id: user.id, municipality_id: MUNICIPALITY, status: "NOVA", workflow_data: { followUp: { enabled: true, email: "old@example.test" } } },
    { tutor_id: user.id, municipality_id: MUNICIPALITY, status: "NOVA", workflow_data: { followUp: { enabled: false, email: "refused@example.test" } } },
    { tutor_id: user.id, municipality_id: OTHER, status: "NOVA", workflow_data: { followUp: { enabled: true, email: "other-city@example.test" } } },
    { tutor_id: "another-user", municipality_id: MUNICIPALITY, status: "AGENDADA", workflow_data: { followUp: { enabled: true, email: "other-user@example.test" } } },
    { tutor_id: user.id, municipality_id: MUNICIPALITY, status: "REALIZADA", workflow_data: { followUp: { enabled: true, email: "history@example.test" } } },
  ]);
  const issued = await fixture.request("/auth/tutor/contact-challenges", { method: "POST", token, body: { kind: "email", value: "new@example.test", currentPassword: PASSWORD } });
  assert.equal(issued.status, 200); assert.equal(issued.body.code, undefined);
  assert.equal(fixture.users.get(user.id).profile_email, "tutor@example.test");
  const pending = await fixture.challenge(user, AuthPurpose.VERIFY_EMAIL, "new@example.test");
  const confirmed = await fixture.request(`/auth/tutor/contact-challenges/${pending.challenge.id}/confirm`, { method: "POST", token, body: { code: pending.code } });
  assert.equal(confirmed.status, 200); assert.equal(confirmed.body.profile.emailVerified, true);
  assert.deepEqual(fixture.followUps.map((row) => row.workflow_data.followUp.email), ["new@example.test", "refused@example.test", "other-city@example.test", "other-user@example.test", "history@example.test"]);
  const poolConfig = fixture.calls.findIndex(({ source, sql }) => source === "pool" && sql.startsWith("SELECT value FROM config"));
  assert.equal(fixture.calls.slice(0, poolConfig).some(({ sql }) => sql === "COMMIT"), true);
});

test("existing staff identity cannot be reset by email collision without an explicit authorized ID", async (t) => {
  const admin = authUser({ role: "admin_municipal", email: "admin@example.test", cpf: null });
  const staff = authUser({ role: "analista", email: "staff@example.test", cpf: null });
  const fixture = await authHttpFixture(t, [admin, staff]); const token = fixture.token(admin);
  const payload = { name: "Staff Name", email: staff.email, role: "analista", password: "new staff password phrase" };
  assert.equal((await fixture.request("/auth/users", { method: "PUT", token, body: payload })).status, 409);
  assert.equal(fixture.users.get(staff.id).password, staff.password);
  assert.equal((await fixture.request("/auth/users", { method: "PUT", token, body: { ...payload, id: staff.id } })).status, 200);
  assert.equal(await bcrypt.compare(payload.password, fixture.users.get(staff.id).password), true);
});

test("the master and municipal administrator can edit the administrator without selecting a role or updating a blank CRMV", async (t) => {
  const master = authUser({ role: "master", email: "master@example.test", municipality_id: null, cpf: null });
  const admin = authUser({ role: "admin_municipal", email: "original@example.test", cpf: null, is_default_admin: true });
  const otherTeamUser = { id: authUser().id, name: "Another staff account" };
  const team = { sectorIds: ["office"], matricula: "9999", cargo: "Administrator", permissionGroupId: "managers" };
  const sectors = [{ id: "office", name: "Municipal Office" }];
  const teamsKey = `castragestao:teams:${MUNICIPALITY}`;
  const fixture = await authHttpFixture(t, [master, admin], {
    hasProfessionalRegistry: false,
    configs: {
      [teamsKey]: { sectors, users: [{ id: admin.id, email: admin.email, ...team, defaultMunicipalityUser: true }, otherTeamUser] },
      [`permission_groups:${MUNICIPALITY}`]: [{ id: team.permissionGroupId, name: "Managers", active: true, allowedMenuItems: ["config"], allowedConfigItems: ["users"] }],
    },
  });
  const oldToken = fixture.token(admin);
  const credentials = { email: "reset@example.test", password: "password changed by master" };
  const account = { id: admin.id, name: "Municipal Administrator", active: true, professionalRegistry: "" };
  const putUser = (token, body) => fixture.request("/auth/users", { method: "PUT", token, body: { ...account, ...body } });

  const reset = await putUser(fixture.token(master), { ...credentials, team });
  assert.equal(reset.status, 200);
  assert.equal(reset.body.id, admin.id);
  assert.equal(reset.body.role, admin.role);
  assert.equal(reset.body.municipality_id, admin.municipality_id);
  assert.equal(reset.body.teamUser.email, credentials.email);
  assert.equal(reset.body.session, undefined);
  assert.equal((await fixture.request("/protected", { token: oldToken })).status, 401);

  const login = await fixture.request("/auth/login", { method: "POST", body: {
    audience: AuthAudience.STAFF, identifier: credentials.email, password: credentials.password,
  } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.id, admin.id);
  const token = login.body.token;
  const version = fixture.users.get(admin.id).session_version;
  const passwordHash = fixture.users.get(admin.id).password;

  const updatedTeam = { ...team, matricula: "1000", cargo: "Municipal Office Coordinator" };
  const edited = await putUser(token, { email: credentials.email, name: "Ana Administrator", team: updatedTeam });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.session.user.id, admin.id);
  assert.equal(edited.body.session.user.name, "Ana Administrator");
  assert.equal(edited.body.session.token, undefined);
  assert.equal(edited.body.teamUser.matricula, updatedTeam.matricula);
  assert.equal(edited.body.teamUser.cargo, updatedTeam.cargo);
  assert.equal(fixture.users.get(admin.id).session_version, version);
  assert.equal(fixture.users.get(admin.id).password, passwordHash);
  assert.equal((await fixture.request("/protected", { token })).status, 200);
  const savedTeams = fixture.configs[teamsKey];
  assert.deepEqual(savedTeams.sectors, sectors);
  assert.deepEqual(savedTeams.users.find(({ id }) => id === otherTeamUser.id), otherTeamUser);
  assert.equal(savedTeams.users.find(({ id }) => id === admin.id).defaultMunicipalityUser, true);
  assert.equal(savedTeams.users.find(({ id }) => id === admin.id).matricula, updatedTeam.matricula);

  const newCredentials = { email: "my-new-email@example.test", password: "password changed by administrator" };
  const changed = await putUser(token, { ...newCredentials, name: edited.body.name, team: updatedTeam });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.session.user.email, newCredentials.email);
  assert.equal(changed.body.teamUser.email, newCredentials.email);
  assert.equal(fixture.users.get(admin.id).session_version, version + 1);
  assert.equal(await bcrypt.compare(newCredentials.password, fixture.users.get(admin.id).password), true);
  assert.equal((await fixture.request("/protected", { token })).status, 401);
  assert.equal((await fixture.request("/protected", { token: changed.body.session.token })).status, 200);
  assert.equal(fixture.calls.some(({ sql }) => sql.startsWith("UPDATE users SET professional_registry")), false);

  const missingColumn = await putUser(changed.body.session.token, {
    email: newCredentials.email, name: "Unsaved Name", professionalRegistry: "CRMV-SC 12345",
  });
  assert.equal(missingColumn.status, 503);
  assert.match(missingColumn.body.error, /CRMV/);
  assert.equal(fixture.users.get(admin.id).name, edited.body.name);
});

test("the municipal administrator can save and clear a CRMV when the column is available", async (t) => {
  const admin = authUser({ role: "admin_municipal", email: "admin@example.test", cpf: null, professional_registry: null });
  const fixture = await authHttpFixture(t, [admin]);
  const save = (professionalRegistry) => fixture.request("/auth/users", {
    method: "PUT", token: fixture.token(admin), body: { id: admin.id, name: admin.name, email: admin.email, professionalRegistry },
  });

  const saved = await save(" crmv-sc 12345 ");
  assert.equal(saved.status, 200);
  assert.equal(saved.body.session.user.professionalRegistry, "CRMV-SC 12345");
  const cleared = await save("");
  assert.equal(cleared.status, 200);
  assert.equal(fixture.users.get(admin.id).professional_registry, null);
  assert.equal(cleared.body.session.user.professionalRegistry, undefined);
});

test("municipal user edits reject an existing e-mail and cannot target another municipality", async (t) => {
  const admin = authUser({ role: "admin_municipal", email: "admin@example.test", cpf: null });
  const foreign = authUser({ role: "admin_municipal", email: "foreign@example.test", municipality_id: OTHER, cpf: null });
  const fixture = await authHttpFixture(t, [admin, foreign]);
  const token = fixture.token(admin);
  const body = { id: admin.id, name: admin.name, role: admin.role, email: foreign.email.toUpperCase() };
  const duplicateEmail = await fixture.request("/auth/users", { method: "PUT", token, body });
  assert.equal(duplicateEmail.status, 409);

  const foreignId = await fixture.request("/auth/users", {
    method: "PUT", token, body: { ...body, id: foreign.id, email: foreign.email, municipalityId: OTHER },
  });
  assert.equal(foreignId.status, 404);
  assert.deepEqual(fixture.users.get(admin.id), admin);
  assert.deepEqual(fixture.users.get(foreign.id), foreign);
});

test("staff identity and team details roll back together when audit fails", async (t) => {
  const admin = authUser({ role: "admin_municipal", email: "admin@example.test", cpf: null });
  const teamsKey = `castragestao:teams:${MUNICIPALITY}`;
  const teams = { sectors: [], users: [{ id: admin.id, email: admin.email, matricula: "1" }] };
  const fixture = await authHttpFixture(t, [admin], { failAudit: true, configs: { [teamsKey]: teams } });
  const result = await fixture.request("/auth/users", { method: "PUT", token: fixture.token(admin), body: {
    id: admin.id, name: "Updated Name", email: admin.email, role: admin.role,
    team: { sectorIds: [], matricula: "2", cargo: "", permissionGroupId: "" },
  } });
  assert.equal(result.status, 500);
  assert.deepEqual(fixture.users.get(admin.id), admin);
  assert.deepEqual(fixture.configs[teamsKey], teams);
  assert.equal(fixture.calls.some(({ sql }) => sql === "ROLLBACK"), true);
});

test("recovery without available transports returns no options and never creates challenges", async (t) => {
  const user = authUser(); const fixture = await authHttpFixture(t, [user]);
  const results = await Promise.all([user.cpf, "11144477735"].map((identifier) => fixture.request("/auth/recovery-options", {
    method: "POST", body: { audience: AuthAudience.TUTOR, municipalityId: MUNICIPALITY, identifier },
  })));
  for (const result of results) {
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { recoveryToken: "", options: [] });
  }
  assert.equal(fixture.challenges.size, 0);
});
