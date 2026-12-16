import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AttendancePermission as P } from "../../../shared/whatsapp-attendance-contract.js";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { AttendanceCard } from "./attendance-card";
import { AttendanceComposer, composerLock, sendsOnEnter } from "./attendance-composer";
import { AttendanceDetailsContent } from "./attendance-details";
import { AttendanceFilters } from "./attendance-filters";
import { attendancePlaceLabel, canOpenAttendanceDesk, eventText, formatPhone, initialsOf, previewText, windowRemaining } from "./attendance-format";
import type { AttendanceCard as Card, AttendanceDetails, AttendanceMessage } from "./attendance-types";
import { EMPTY_DESK_FILTERS, deskQuery, mergeCards } from "./use-attendance-desk";
import { mergeMessages } from "./use-attendance-chat";

const noop = () => undefined;
const can = { assign: false, transfer: false, close: false, reopen: false, tag: false, reply: false, sendTemplate: false, viewRequests: false };

function card(overrides: Partial<Card> = {}): Card {
  return {
    id: "a1", protocol: "000123/2026", status: "waiting", sector: null, assignee: null, contact: { name: "Ana Souza", phone: "5548999990000" },
    lastMessageAt: "2026-11-30T12:00:00.000Z", unreadCount: 2, tags: [], preview: { text: "Oi", type: "text", direction: "inbound", origin: "citizen" },
    can, ...overrides,
  };
}

function details(overrides: Partial<AttendanceDetails> = {}): AttendanceDetails {
  return {
    ...card({ status: "in_progress", assignee: { id: "me", name: "Eu" }, can: { ...can, reply: true } }),
    window: { expiresAt: "2999-01-01T00:00:00.000Z", open: true }, openedAt: null, closedAt: null, otherOpenAttendance: false,
    resumeTemplateReady: false, tagOptions: ["Castração", "Adoção"], events: [], requests: null, ...overrides,
  };
}

it("shows the wait commands only to the responsible attendant", () => {
  const wait = { enabled: true, allowPause: true, paused: false, cycleId: "one" };
  const render = (record: AttendanceDetails) => renderToStaticMarkup(<AttendanceDetailsContent details={record}
    busy={false} onWait={noop} onReopen={noop} onOpenRequest={noop} onTagsChange={noop} />);
  expect(render(details({ wait: { ...wait, cycleId: null } }))).toContain("Aguardar cidadão");
  expect(render(details({ wait, status: "awaiting_citizen" }))).toContain("Pausar prazo");
  expect(render(details({ wait: { ...wait, paused: true } }))).toContain("Retomar prazo");
  expect(render(details({ wait, can }))).not.toContain("Pausar prazo");
});

describe("who opens the desk", () => {
  it("follows the group, the manager without a group and the global administration", () => {
    expect(canOpenAttendanceDesk({ role: "master" }, null)).toBe(true);
    expect(canOpenAttendanceDesk({ role: "analista" }, { allowedAttendanceItems: [P.ACCESS] })).toBe(true);
    expect(canOpenAttendanceDesk({ role: "admin_municipal" }, { allowedAttendanceItems: [] })).toBe(true);
    expect(canOpenAttendanceDesk({ role: "analista" }, { allowedAttendanceItems: [P.ASSIGN] })).toBe(false);
    expect(canOpenAttendanceDesk({ role: "admin_municipal" }, null)).toBe(true);
    expect(canOpenAttendanceDesk({ role: "analista" }, null)).toBe(false);
    expect(canOpenAttendanceDesk(null, null)).toBe(false);
  });
});

describe("the attendance card", () => {
  it("shows the triage strip, the contact, the unread count and the four actions in order", () => {
    const html = renderToStaticMarkup(<AttendanceCard card={card({ can: { ...can, assign: true } })} selected={false} busy={false} onOpen={noop} onAction={noop} />);
    expect(html).toContain('title="Triagem"');
    expect(html).toContain("Ana Souza");
    expect(html).toContain(">2<");
    const actions = [...html.matchAll(/aria-label="([^"]+) atendimento de Ana Souza"/g)].map((match) => match[1]);
    expect(actions).toEqual(["Assumir", "Transferir", "Pré-visualizar", "Encerrar"]);
    expect(html).toMatch(/aria-label="Transferir atendimento de Ana Souza" aria-disabled="true"/);
    expect(html).not.toMatch(/aria-label="Assumir atendimento de Ana Souza" aria-disabled/);
    expect(html).not.toMatch(/aria-label="Pré-visualizar atendimento de Ana Souza" aria-disabled/);
  });

  it("shows the sector of the attendance on its strip, in its color", () => {
    const html = renderToStaticMarkup(<AttendanceCard card={card({ sector: { id: "desk", name: "Balcão", color: "#1F7A5C" } })} selected busy={false} onOpen={noop} onAction={noop} />);
    expect(html).toContain('title="Balcão"');
    expect(html.toLowerCase()).toContain("border-left-color:#1f7a5c");
    expect(html).toContain("is-selected");
  });

  it("shows the tags of the attendance and reads them to screen readers", () => {
    const html = renderToStaticMarkup(<AttendanceCard card={card({ tags: ["Castração", "Adoção"] })} selected={false} busy={false} onOpen={noop} onAction={noop} />);
    expect(html).toContain(">Castração<");
    expect(html).toContain(">Adoção<");
    expect(html).toContain("etiquetas: Castração, Adoção");
  });

  it("tells the last message apart: the citizen's, the team's and the automatic notices", () => {
    expect(previewText(null)).toBe("Sem mensagens ainda.");
    expect(previewText({ text: "", type: "image", direction: "inbound", origin: "citizen" })).toBe("Imagem");
    expect(previewText({ text: "Olá", type: "text", direction: "outbound", origin: "agent" })).toBe("Você: Olá");
    expect(previewText({ text: "Confirmado", type: "template", direction: "outbound", origin: "notification" })).toBe("Aviso automático: Confirmado");
  });
});

describe("the queue filters", () => {
  it("show only how many options are chosen and count attendances per option", () => {
    const counts = { status: { waiting: 4, in_progress: 1, closed: 7 }, unread: 3, assignee: { mine: 1, none: 4, people: { p1: 2 } }, tag: { Adoção: 2 } };
    const html = renderToStaticMarkup(<AttendanceFilters filters={{ ...EMPTY_DESK_FILTERS, statuses: ["waiting"], unread: true, tags: ["Adoção"] }} counts={counts}
      people={[{ id: "p1", name: "Colega" }]} tags={["Castração", "Adoção"]} onChange={noop} />);
    expect(html).toContain("Situação (2)");
    expect(html).toContain(">Responsável<");
    expect(html).toContain("Etiqueta (1)");
  });

  it("turn into the query of the queue, nothing chosen meaning everything", () => {
    expect(deskQuery(EMPTY_DESK_FILTERS)).toEqual({});
    expect(deskQuery({ statuses: ["waiting", "closed"], unread: true, assignees: ["mine", "none"], tags: ["Castração, vacina"], search: "  ana " }, "next")).toEqual({
      status: "waiting,closed", assignee: "mine,none", tags: JSON.stringify(["Castração, vacina"]), unread: "1", q: "ana", cursor: "next",
    });
  });

  it("offer a way to clear the choice of one filter", () => {
    const html = renderToStaticMarkup(<MultiSelectDropdown label="Situação" placeholder="Situação" summary="Situação (1)" items={[{ id: "a", label: "A" }]}
      selectedIds={["a"]} emptyText="" onChange={noop} onClear={noop} />);
    expect(html).toContain("Situação (1)");
    expect(html).not.toContain(">A<");
  });
});

describe("the tags in the details", () => {
  const props = { busy: false, onReopen: noop, onOpenRequest: noop, onTagsChange: noop };

  it("lets who may change them choose among the menu options, keeping a tag of an option that left the menu", () => {
    const html = renderToStaticMarkup(<AttendanceDetailsContent {...props} details={details({ tags: ["Antiga"], can: { ...can, reply: true, tag: true } })} />);
    expect(html).toContain('aria-label="Etiquetas"');
    expect(html).toContain("Antiga");
    expect(html).toContain("multi-select");
  });

  it("only shows them to who may not change them", () => {
    const html = renderToStaticMarkup(<AttendanceDetailsContent {...props} details={details({ tags: ["Castração"] })} />);
    expect(html).toContain(">Castração<");
    expect(html).not.toContain("multi-select");
    expect(renderToStaticMarkup(<AttendanceDetailsContent {...props} details={details()} />)).toContain("Sem etiquetas");
  });
});

describe("refreshing the queue", () => {
  const at = (id: string, time: string) => card({ id, lastMessageAt: time });
  it("replaces everything when the first page is the whole queue", () => {
    expect(mergeCards([at("b", "2026-11-30T10:00:00Z")], true, [at("a", "2026-11-30T09:00:00Z")]).map(({ id }) => id)).toEqual(["b"]);
  });

  it("keeps the older pages already loaded and drops a card that left the first page's range", () => {
    const fresh = [at("new", "2026-11-30T12:00:00Z"), at("mid", "2026-11-30T11:00:00Z")];
    const loaded = [at("gone", "2026-11-30T11:30:00Z"), at("mid", "2026-11-30T11:00:00Z"), at("old", "2026-11-30T08:00:00Z")];
    expect(mergeCards(fresh, false, loaded).map(({ id }) => id)).toEqual(["new", "mid", "old"]);
  });
});

describe("the chat", () => {
  const message = (id: string, occurredAt: string, status: string | null = null): AttendanceMessage => ({
    id, direction: "outbound", origin: "agent", type: "text", text: id, mimeType: "", filename: "", hasMedia: false, status, error: "",
    retryable: false, occurredAt, sender: null, attendance: null, linkedToRequest: false,
  });

  it("keeps one copy of each message, in order, with the newest delivery status", () => {
    const merged = mergeMessages([message("b", "2026-11-30T10:01:00Z", "sent"), message("a", "2026-11-30T10:00:00Z")],
      [message("b", "2026-11-30T10:01:00Z", "read"), message("c", "2026-11-30T10:02:00Z")]);
    expect(merged.map(({ id, status }) => [id, status])).toEqual([["a", null], ["b", "read"], ["c", null]]);
  });

  it("sends on Enter, breaks the line on Shift+Enter and waits while a character is being composed", () => {
    expect(sendsOnEnter({ key: "Enter", shiftKey: false, isComposing: false })).toBe(true);
    expect(sendsOnEnter({ key: "Enter", shiftKey: true, isComposing: false })).toBe(false);
    expect(sendsOnEnter({ key: "Enter", shiftKey: false, isComposing: true })).toBe(false);
    expect(sendsOnEnter({ key: "a", shiftKey: false, isComposing: false })).toBe(false);
  });

  it("lets only the person responsible write, and says why otherwise", () => {
    expect(composerLock(details())).toBe("");
    expect(composerLock(details({ status: "closed", can }))).toMatch(/encerrado/);
    expect(composerLock(details({ can, assignee: { id: "other", name: "Colega" } }))).toBe("Atendimento com Colega.");
    expect(composerLock(details({ status: "waiting", can, assignee: null }))).toBe("Assuma o atendimento para responder.");
  });

  it("outside the service window offers only the approved template, for who may send it", () => {
    const closed = { window: { expiresAt: null, open: false } };
    const ready = renderToStaticMarkup(<AttendanceComposer details={details({ ...closed, resumeTemplateReady: true, can: { ...can, reply: true, sendTemplate: true } })}
      draft="" onDraft={noop} onSend={async () => true} onResume={async () => true} />);
    expect(ready).toContain("Enviar modelo para retomar");
    expect(ready).not.toContain('aria-label="Mensagem"');
    const missing = renderToStaticMarkup(<AttendanceComposer details={details({ ...closed, can: { ...can, reply: true, sendTemplate: true } })}
      draft="" onDraft={noop} onSend={async () => true} onResume={async () => true} />);
    expect(missing).toContain("ainda não está aprovado");
    const open = renderToStaticMarkup(<AttendanceComposer details={details()} draft="Olá" onDraft={noop} onSend={async () => true} onResume={async () => true} />);
    expect(open).toContain('aria-label="Mensagem"');
    expect(open).toContain(">Olá</textarea>");
  });
});

describe("the words of the desk", () => {
  it("formats phones, initials, the service window and the history", () => {
    expect(formatPhone("5548999990000")).toBe("+55 (48) 99999-0000");
    expect(initialsOf("Ana Maria Souza")).toBe("AS");
    expect(initialsOf("")).toBe("?");
    const now = new Date("2026-11-30T12:00:00Z");
    expect(windowRemaining("2026-11-30T15:20:00Z", now)).toEqual({ open: true, text: "3 h 20 min" });
    expect(windowRemaining("2026-11-30T11:00:00Z", now)).toEqual({ open: false, text: "Janela encerrada" });
    const transfer = { id: "1", action: "transferred", actor: "Eu", fromSector: null, toSector: null, fromAssignee: "", toAssignee: "", reason: "", createdAt: null };
    expect(eventText(transfer)).toBe("Eu transferiu para Triagem · fila do setor");
    const desk = { id: "desk", name: "Balcão", color: null };
    const assigned = { ...transfer, action: "assigned", fromSector: null, toSector: desk };
    expect(eventText(assigned)).toBe("Eu assumiu o atendimento · Balcão");
    expect(eventText({ ...assigned, fromSector: desk, fromAssignee: "Colega" })).toBe("Eu assumiu (estava com Colega)");
    expect(eventText({ ...assigned, toSector: null })).toBe("Eu assumiu o atendimento");
  });

  it("tells the triage queue, an attendance with nobody's sector and a sector apart", () => {
    const person = { id: "p1", name: "Gestora" };
    expect(attendancePlaceLabel({ sector: null, assignee: null })).toBe("Triagem");
    expect(attendancePlaceLabel({ sector: null, assignee: person })).toBe("Sem setor");
    expect(attendancePlaceLabel({ sector: { id: "desk", name: "Balcão", color: null }, assignee: person })).toBe("Balcão");
  });
});
