import test from "node:test";
import assert from "node:assert/strict";
import {
  ATTENDANCE_PERMISSIONS, AttendancePermission, AttendanceStatus, effectiveAttendancePermissions,
} from "../../shared/whatsapp-attendance-contract.js";
import { attendanceAbilities, loadAttendanceActor, transferTarget, visibilityScope } from "../src/services/whatsapp-attendance/attendance-access.js";
import { countDeskOptions, readDeskFilters } from "../src/services/whatsapp-attendance/attendance-queries.js";
import { readTransfer } from "../src/services/whatsapp-attendance/attendance-actions.js";
import { readAttendanceAttachment } from "../src/services/whatsapp-attendance/attendance-attachments.js";
import { decodeCursor, encodeCursor, messageView, serviceWindow } from "../src/services/whatsapp-attendance/attendance-views.js";
import { renderTemplateBody } from "../src/services/notifications/whatsapp-template-parameters.js";

const MUNICIPALITY = "11111111-1111-4111-8111-111111111111";
const OTHER_MUNICIPALITY = "22222222-2222-4222-8222-222222222222";
const ME = "33333333-3333-4333-8333-333333333333";
const COLLEAGUE = "44444444-4444-4444-8444-444444444444";
const OUTSIDER = "55555555-5555-4555-8555-555555555555";
const ATTENDANCE = "66666666-6666-4666-8666-666666666666";
const P = AttendancePermission;

function actorWith(permissions, extra = {}) {
  return {
    userId: ME, municipalityId: MUNICIPALITY, permissions: new Set(effectiveAttendancePermissions(permissions)), sectorIds: ["desk"],
    sectors: [{ id: "desk", name: "Balcão", color: "#1F7A5C", active: true }, { id: "old", name: "Antigo", color: null, active: false }],
    assignees: [{ id: ME, name: "Eu", sectorIds: ["desk"] }, { id: COLLEAGUE, name: "Colega", sectorIds: ["desk"] }],
    ...extra,
  };
}

const attendance = (status, assignee = null) => ({ id: ATTENDANCE, status, assignee_id: assignee });

test("a permission whose requirement is missing grants nothing", () => {
  assert.deepEqual(effectiveAttendancePermissions([P.ASSIGN]), []);
  assert.deepEqual(effectiveAttendancePermissions([P.ACCESS, P.MANAGE_OTHERS]), [P.ACCESS]);
  assert.deepEqual(effectiveAttendancePermissions([P.ACCESS, P.VIEW_OTHERS, P.MANAGE_OTHERS, "admin"]), [P.ACCESS, P.VIEW_OTHERS, P.MANAGE_OTHERS]);
  assert.deepEqual(effectiveAttendancePermissions("attendance_access"), []);
});

test("the person sees the triage queue and their sectors, nobody's and their own attendances, unless the permissions widen it", () => {
  assert.deepEqual(visibilityScope(actorWith([P.ACCESS])), { userId: ME, sectorIds: ["desk"], viewOthers: false });
  assert.deepEqual(visibilityScope(actorWith([P.ACCESS, P.VIEW_ALL_SECTORS, P.VIEW_OTHERS])), { userId: ME, sectorIds: null, viewOthers: true });
});

test("taking an attendance needs it waiting, or the permission to manage other people's attendances", () => {
  const agent = actorWith([P.ACCESS, P.ASSIGN, P.TRANSFER, P.CLOSE_REOPEN]);
  assert.equal(attendanceAbilities(agent, attendance(AttendanceStatus.WAITING)).assign, true);
  const takenByColleague = attendance(AttendanceStatus.IN_PROGRESS, COLLEAGUE);
  assert.deepEqual(attendanceAbilities(agent, takenByColleague), {
    assign: false, transfer: false, close: false, reopen: false, tag: false, reply: false, sendTemplate: false, viewRequests: false,
  });
  const manager = actorWith([...ATTENDANCE_PERMISSIONS]);
  assert.deepEqual(attendanceAbilities(manager, takenByColleague), {
    assign: true, transfer: true, close: true, reopen: false, tag: true, reply: false, sendTemplate: false, viewRequests: true,
  });
  assert.equal(attendanceAbilities(actorWith([P.ACCESS]), attendance(AttendanceStatus.WAITING)).assign, false);
});

test("only the person responsible answers, and the template also needs its permission", () => {
  const mine = attendance(AttendanceStatus.IN_PROGRESS, ME);
  assert.deepEqual(attendanceAbilities(actorWith([P.ACCESS, P.ASSIGN]), mine), {
    assign: false, transfer: false, close: false, reopen: false, tag: true, reply: true, sendTemplate: false, viewRequests: false,
  });
  assert.equal(attendanceAbilities(actorWith([P.ACCESS, P.SEND_TEMPLATE]), mine).sendTemplate, true);
  assert.equal(attendanceAbilities(actorWith([...ATTENDANCE_PERMISSIONS]), attendance(AttendanceStatus.WAITING)).reply, false);
});

test("a closed attendance can only be reopened, by who may close it", () => {
  const closed = attendance(AttendanceStatus.CLOSED, ME);
  const can = attendanceAbilities(actorWith([P.ACCESS, P.ASSIGN, P.TRANSFER, P.CLOSE_REOPEN]), closed);
  assert.deepEqual([can.assign, can.transfer, can.close, can.reopen, can.reply], [false, false, false, true, false]);
  assert.equal(attendanceAbilities(actorWith([P.ACCESS, P.CLOSE_REOPEN]), attendance(AttendanceStatus.CLOSED, COLLEAGUE)).reopen, false);
});

test("the tags change only while the attendance is open, by who reaches it", () => {
  const agent = actorWith([P.ACCESS]);
  assert.equal(attendanceAbilities(agent, attendance(AttendanceStatus.WAITING)).tag, true);
  assert.equal(attendanceAbilities(agent, attendance(AttendanceStatus.CLOSED, ME)).tag, false);
  assert.equal(attendanceAbilities(agent, attendance(AttendanceStatus.IN_PROGRESS, COLLEAGUE)).tag, false);
  assert.equal(attendanceAbilities(actorWith([P.ACCESS, P.VIEW_OTHERS, P.MANAGE_OTHERS]), attendance(AttendanceStatus.IN_PROGRESS, COLLEAGUE)).tag, true);
});

test("a transfer goes to an active sector or the triage queue, and to a person of that sector who may take attendances", () => {
  const actor = actorWith([...ATTENDANCE_PERMISSIONS]);
  assert.deepEqual(transferTarget(actor, { sectorId: null, assigneeId: null }), { sectorId: null, assigneeId: null });
  assert.deepEqual(transferTarget(actor, { sectorId: "desk", assigneeId: COLLEAGUE }), { sectorId: "desk", assigneeId: COLLEAGUE });
  assert.deepEqual(transferTarget(actor, { sectorId: null, assigneeId: COLLEAGUE }), { sectorId: null, assigneeId: COLLEAGUE });
  assert.ok(transferTarget(actor, { sectorId: "old", assigneeId: null }).error);
  assert.ok(transferTarget(actor, { sectorId: "missing", assigneeId: null }).error);
  assert.ok(transferTarget(actor, { sectorId: "desk", assigneeId: OUTSIDER }).error);
});

test("the transfer request is read strictly and its reason has a limit", () => {
  assert.deepEqual(readTransfer({ sectorId: "", assigneeId: null, reason: "  Pedido de agenda  " }), { sectorId: null, assigneeId: null, reason: "Pedido de agenda" });
  assert.ok(readTransfer({ sectorId: 5 }).error);
  assert.ok(readTransfer({ sectorId: "desk", assigneeId: "someone" }).error);
  assert.ok(readTransfer({ sectorId: "desk", reason: { text: "x" } }).error);
  assert.ok(readTransfer({ sectorId: "desk", reason: "x".repeat(501) }).error);
});

test("the queue filters keep only known values, and other people only for who may see their attendances", () => {
  const query = { status: "waiting,closed,deleted", assignee: ["mine", "none", COLLEAGUE, "x"], unread: "1", q: `  ${"a".repeat(100)} ` };
  const limited = readDeskFilters(actorWith([P.ACCESS]), query);
  assert.deepEqual(limited, {
    userId: ME, statuses: ["waiting", "closed"], mine: true, unassigned: true, assigneeIds: [], tags: [], unread: true, text: "a".repeat(80),
  });
  assert.deepEqual(readDeskFilters(actorWith([P.ACCESS, P.VIEW_OTHERS]), query).assigneeIds, [COLLEAGUE]);
  assert.deepEqual(readDeskFilters(actorWith([P.ACCESS]), {}), {
    userId: ME, statuses: [], mine: false, unassigned: false, assigneeIds: [], tags: [], unread: false, text: "",
  });
});

test("the tag filter comes as a JSON list of names, which may hold commas; anything else is dropped", () => {
  const read = (tags) => readDeskFilters(actorWith([P.ACCESS]), { tags }).tags;
  assert.deepEqual(read(JSON.stringify([" Castração, vacina ", "Adoção", "Adoção", 5, "", "x".repeat(25)])), ["Castração, vacina", "Adoção"]);
  assert.deepEqual(read("Castração,Adoção"), []);
  assert.deepEqual(read(JSON.stringify({ tag: "Adoção" })), []);
  assert.deepEqual(read(["Adoção"]), []);
});

test("each option counts attendances with the other filters applied: options of one filter add up, filters combine", () => {
  const groups = [
    { status: "waiting", assignee_id: null, unread: true, tags: [], total: 3 },
    { status: "waiting", assignee_id: null, unread: false, tags: [], total: 1 },
    { status: "in_progress", assignee_id: ME, unread: true, tags: [], total: 2 },
    { status: "in_progress", assignee_id: COLLEAGUE, unread: false, tags: [], total: 4 },
    { status: "closed", assignee_id: ME, unread: false, tags: [], total: 5 },
  ];
  const none = readDeskFilters(actorWith([P.ACCESS, P.VIEW_OTHERS]), {});
  assert.deepEqual(countDeskOptions(groups, none), {
    status: { waiting: 4, in_progress: 6, awaiting_citizen: 0, closed: 5 }, unread: 5, assignee: { mine: 7, none: 4, people: { [ME]: 7, [COLLEAGUE]: 4 } }, tag: {},
  });
  const filtered = readDeskFilters(actorWith([P.ACCESS, P.VIEW_OTHERS]), { status: "in_progress", assignee: "mine", unread: "1" });
  assert.deepEqual(countDeskOptions(groups, filtered), {
    status: { waiting: 0, in_progress: 2, awaiting_citizen: 0, closed: 0 }, unread: 2, assignee: { mine: 2, none: 0, people: { [ME]: 2 } }, tag: {},
  });
});

test("each tag counts the attendances that carry it, and the tag filter narrows the other counts", () => {
  const groups = [
    { status: "waiting", assignee_id: null, unread: true, tags: ["Castração"], total: 3 },
    { status: "waiting", assignee_id: null, unread: false, tags: ["Castração", "Adoção"], total: 1 },
    { status: "closed", assignee_id: ME, unread: false, tags: [], total: 5 },
  ];
  const none = readDeskFilters(actorWith([P.ACCESS, P.VIEW_OTHERS]), {});
  assert.deepEqual(countDeskOptions(groups, none).tag, { Castração: 4, Adoção: 1 });
  const adoption = readDeskFilters(actorWith([P.ACCESS, P.VIEW_OTHERS]), { tags: JSON.stringify(["Adoção"]) });
  const counts = countDeskOptions(groups, adoption);
  assert.deepEqual(counts.status, { waiting: 1, in_progress: 0, awaiting_citizen: 0, closed: 0 });
  assert.deepEqual(counts.tag, { Castração: 4, Adoção: 1 }, "the tags themselves add up, like the options of one filter");
  assert.equal(counts.unread, 0);
});

test("the desk follows the account's group, the manager without a group, and the global administration", async () => {
  const teams = {
    sectors: [{ id: "desk", name: "Balcão", color: "#1f7a5c" }],
    users: [
      { id: ME, name: "Eu", sectorIds: ["desk"], permissionGroupId: "agents", role: "analista" },
      { id: COLLEAGUE, name: "Colega", sectorIds: ["desk"], role: "admin_municipal" },
      { id: OUTSIDER, name: "Outra cidade", sectorIds: ["desk"], permissionGroupId: "agents", role: "analista" },
      { id: "not-an-id", name: "Inválido", permissionGroupId: "agents" },
    ],
  };
  const groups = [{ id: "agents", active: true, allowedAttendanceItems: [P.ACCESS, P.ASSIGN, P.MANAGE_OTHERS] }];
  const queries = [];
  const database = {
    async query(sql, values) {
      queries.push(values);
      if (sql.includes("FROM config")) return { rows: values[0] === "castragestao:teams" ? [{ value: teams }] : [{ value: groups }] };
      if (sql.includes("FROM users")) return { rows: values[0].filter((id) => id !== OUTSIDER).map((id) => ({ id })) };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const agent = await loadAttendanceActor({ id: ME, role: "analista", municipalityId: MUNICIPALITY }, MUNICIPALITY, { database });
  assert.deepEqual([...agent.permissions], [P.ACCESS, P.ASSIGN]);
  assert.deepEqual(agent.sectorIds, ["desk"]);
  assert.deepEqual(agent.sectors, [{ id: "desk", name: "Balcão", color: "#1F7A5C", active: true }]);
  assert.deepEqual(agent.assignees.map(({ id }) => id), [ME, COLLEAGUE]);
  assert.ok(queries.some((values) => values[1] === MUNICIPALITY && values[0].includes(OUTSIDER)));
  const manager = await loadAttendanceActor({ id: COLLEAGUE, role: "admin_municipal", municipalityId: MUNICIPALITY }, MUNICIPALITY, { database });
  assert.deepEqual([...manager.permissions], ATTENDANCE_PERMISSIONS);
  const analystWithoutGroup = await loadAttendanceActor({ id: "77777777-7777-4777-8777-777777777777", role: "analista", municipalityId: MUNICIPALITY }, MUNICIPALITY, { database });
  assert.equal(analystWithoutGroup.permissions.size, 0);
  const master = await loadAttendanceActor({ id: "88888888-8888-4888-8888-888888888888", role: "master" }, OTHER_MUNICIPALITY, { database });
  assert.deepEqual([...master.permissions], ATTENDANCE_PERMISSIONS);
  assert.equal(await loadAttendanceActor({ id: ME, role: "analista", municipalityId: MUNICIPALITY }, OTHER_MUNICIPALITY, { database }), null);
  assert.equal(await loadAttendanceActor({ id: ME, role: "tutor", municipalityId: MUNICIPALITY }, MUNICIPALITY, { database }), null);
});

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

test("a file from the desk is a JPG, PNG or PDF whose content matches its type, up to 5 MB, with a clean name", () => {
  const file = readAttendanceAttachment({ mimeType: "image/png", data: `data:image/png;base64,${PNG.toString("base64")}`, filename: "../../pasta/foto\u0007.png", caption: " Veja " });
  assert.deepEqual({ ...file, buffer: file.buffer.equals(PNG) }, { kind: "image", mimeType: "image/png", buffer: true, filename: "foto.png", caption: "Veja" });
  assert.equal(readAttendanceAttachment({ mimeType: "application/pdf", data: Buffer.from("%PDF-1.7").toString("base64") }).filename, "documento.pdf");
  assert.match(readAttendanceAttachment({ mimeType: "text/html", data: PNG.toString("base64") }).error, /JPG/);
  assert.match(readAttendanceAttachment({ mimeType: "image/jpeg", data: PNG.toString("base64") }).error, /não corresponde/);
  assert.match(readAttendanceAttachment({ mimeType: "image/png", data: "not base64!" }).error, /5 MB/);
  const large = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]).toString("base64");
  assert.match(readAttendanceAttachment({ mimeType: "image/png", data: large }).error, /5 MB/);
});

test("the service window closes 24 hours after the citizen's last message", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  assert.deepEqual(serviceWindow("2026-11-29T12:30:00Z", now), { expiresAt: "2026-11-30T12:30:00.000Z", open: true });
  assert.equal(serviceWindow("2026-11-29T11:59:00Z", now).open, false);
  assert.deepEqual(serviceWindow(null, now), { expiresAt: null, open: false });
});

test("list positions are opaque and only valid positions are read back", () => {
  const cursor = encodeCursor("2026-11-30T12:00:00Z", ATTENDANCE);
  assert.deepEqual(decodeCursor(cursor), { time: "2026-11-30T12:00:00.000Z", id: ATTENDANCE });
  for (const invalid of ["", "x", Buffer.from(JSON.stringify(["yesterday", ATTENDANCE])).toString("base64url"), Buffer.from("[1]").toString("base64url")]) {
    assert.equal(decodeCursor(invalid), null);
  }
});

test("a failed message from the desk says why and may go again; a notice never does", () => {
  const failed = { id: "m", direction: "outbound", origin: "agent", message_type: "text", text_body: "Olá", status: "failed", error_code: "timeout", wamid: null };
  assert.deepEqual([messageView(failed).retryable, messageView(failed).error], [true, "O prazo disponível para envio foi excedido."]);
  assert.equal(messageView({ ...failed, origin: "notification" }).retryable, false);
  assert.equal(messageView({ ...failed, message_type: "image", media_id: null }).retryable, false);
  assert.equal(messageView({ ...failed, direction: "inbound", origin: "citizen", status: null }).status, null);
});

test("the text kept for a template is its approved body with the parameters that were sent", () => {
  const components = [{ type: "body", parameters: [{ type: "text", text: "Ana" }, { type: "text", text: "Içara" }] }];
  assert.equal(renderTemplateBody("Olá, {{1}}. Aqui é a equipe de {{2}}. {{3}}", components), "Olá, Ana. Aqui é a equipe de Içara. {{3}}");
  assert.equal(renderTemplateBody("", components), "");
});
