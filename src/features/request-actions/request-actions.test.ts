import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DeliveryStatus, NotificationChannel } from "../../../shared/notification-contract.js";
import { RequestStatus, RequestTag } from "../../../shared/request-contract.js";
import { ProcedureAction } from "../../../shared/request-procedure-contract.js";
import { ApiError } from "../../api";
import { canEditRequests, useRequestActions } from "./request-actions";

describe("request operation visibility", () => {
  it("allows only global and internal municipal roles to edit requests", () => {
    for (const role of ["master", "suporte", "admin_municipal", "analista", "servidor_publico"]) {
      expect(canEditRequests(role)).toBe(true);
    }
    for (const role of ["tutor", "ong", "protetor", "", "coordenador"]) {
      expect(canEditRequests(role)).toBe(false);
    }
  });
});

function captureActions(options: Parameters<typeof useRequestActions>[0]) {
  let actions: ReturnType<typeof useRequestActions>;
  function Probe() {
    actions = useRequestActions(options);
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return actions;
}

it("shows only one notice for the saved action and its partial delivery", async () => {
  const showToast = vi.fn();
  const request = { id: "request", status: "AGENDADA" };
  const actions = captureActions({ currentUser: {}, showToast, runProcedureAction: async () => ({
    ...request, notificationResults: [
      { channel: NotificationChannel.EMAIL, status: DeliveryStatus.SENT },
      { channel: NotificationChannel.WHATSAPP, status: DeliveryStatus.SKIPPED },
    ],
  }) });
  await actions.applyProcedureAction(request, { action: ProcedureAction.CONFIRM_SCHEDULE }, "Agendamento confirmado");
  expect(showToast).toHaveBeenCalledTimes(1);
  expect(showToast).toHaveBeenCalledWith({
    title: "Agendamento confirmado", tone: "warning", detail: "Envio aceito por e-mail. Envio indisponível por WhatsApp.",
  });
});

it("returns errors for the modal without creating a second message", async () => {
  const showToast = vi.fn();
  const request = { id: "request" };
  const actions = captureActions({ currentUser: {}, showToast, patchRequest: async () => {
    throw new ApiError("O documento já foi analisado.", 409);
  } });
  await expect(actions.updateDocuments(request, {}, "")).resolves.toMatchObject({
    ok: false, message: "O documento já foi analisado.",
  });
  expect(showToast).not.toHaveBeenCalled();
});

it("describes who receives the process after assigning it", async () => {
  const showToast = vi.fn();
  const request = { id: "request" };
  const teams = { sectors: [{ id: "sector", name: "Atendimento" }], users: [{ id: "me" }, { id: "other" }] };
  const actions = captureActions({ currentUser: { id: "me" }, teams, showToast, patchRequest: async () => request });
  for (const userId of ["me", "other", ""]) await actions.assignFromPreview(request, { sectorId: "sector", userId });
  expect(showToast.mock.calls.map(([notice]) => notice.title)).toEqual([
    "Processo assumido", "Responsável definido", "Processo enviado à fila do setor",
  ]);
});

it("offers self-assignment for new requests in the user's active municipal sector", async () => {
  const currentUser = { id: "operator", municipalityId: "town", name: "Joana" };
  const request = { id: "request", municipalityId: "town", status: RequestStatus.NEW, updatedAt: "2026-12-05T12:00:00Z", tags: [] };
  const patchRequest = vi.fn(async () => ({ ...request, assignedUserId: currentUser.id }));
  const teams = {
    sectors: [{ id: "desk", name: "Atendimento" }, { id: "archive", name: "Arquivo", active: false }, { id: "other", name: "Outro setor" }],
    users: [{ ...currentUser, sectorId: "archive", sectorIds: ["archive", "desk"] }],
  };
  const actions = captureActions({ currentUser, teams, patchRequest });

  const assignment = actions.selfAssignmentFor(request);
  expect(assignment).toEqual({ sectorId: "desk", userId: "operator" });
  expect(actions.selfAssignmentFor({ ...request, municipalityId: "other-town" })).toBeNull();
  expect(actions.selfAssignmentFor({ ...request, tags: [RequestTag.ASSIGNED] })).toBeNull();
  expect(actions.selfAssignmentFor({ ...request, assignedUserId: "other" })).toBeNull();
  expect(actions.selfAssignmentFor({ ...request, assignedSectorId: "other" })).toBeNull();
  expect(actions.selfAssignmentFor({ ...request, status: RequestStatus.SCHEDULED })).toBeNull();

  await expect(actions.assignFromPreview(request, assignment ?? {}, true)).resolves.toEqual({ ok: true });
  expect(patchRequest).toHaveBeenCalledWith("request", {
    assignedSectorId: "desk", assignedUserId: "operator", expectedUpdatedAt: request.updatedAt, tags: [RequestTag.ASSIGNED],
  }, "Atendimento assumido · Atendimento · Joana", request.municipalityId);
});

it("lets the master assume a request in the selected municipality using its assigned or default sector", async () => {
  const currentUser = { id: "master", role: "master", name: "Admin Global" };
  const request = { id: "request", municipalityId: "town", status: RequestStatus.NEW, tags: ["TESTE"] };
  const patchRequest = vi.fn(async () => ({ ...request, assignedUserId: currentUser.id }));
  const teams = { users: [], sectors: [
    { id: "clinic", name: "Clínica", municipalityId: "town" },
    { id: "default", name: "Gestão Municipal", municipalityId: "town", defaultMunicipalitySector: true },
    { id: "elsewhere", name: "Outro município", municipalityId: "other" },
  ] };
  const actions = captureActions({ currentUser, selectedMunicipalityId: "town", teams, patchRequest });
  const assignment = actions.selfAssignmentFor(request);

  expect(assignment).toEqual({ sectorId: "default", userId: "master" });
  expect(actions.selfAssignmentFor({ ...request, assignedSectorId: "clinic" })).toEqual({ sectorId: "clinic", userId: "master" });
  expect(actions.selfAssignmentFor({ ...request, assignedSectorId: "elsewhere" })).toBeNull();
  expect(actions.selfAssignmentFor({ ...request, municipalityId: "other" })).toBeNull();
  expect(actions.selfAssignmentFor({ ...request, assignedUserId: "operator" })).toBeNull();
  expect(captureActions({ currentUser: { ...currentUser, role: "suporte" }, selectedMunicipalityId: "town", teams })
    .selfAssignmentFor(request)).toBeNull();

  await expect(actions.assignFromPreview(request, assignment ?? {}, true)).resolves.toEqual({ ok: true });
  expect(patchRequest).toHaveBeenCalledWith("request",
    expect.objectContaining({ assignedSectorId: "default", assignedUserId: "master", tags: [RequestTag.ASSIGNED] }),
    "Atendimento assumido · Gestão Municipal · Admin Global", "town");
});
