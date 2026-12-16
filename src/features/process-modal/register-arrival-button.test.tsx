import type { ComponentProps, MouseEvent, MouseEventHandler } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RequestDocumentStage } from "../../../shared/document-reuse-contract.js";
import { RequestKind, RequestOrigin, RequestStatus } from "../../../shared/request-contract.js";
import { ProcedureAction, ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { WHATSAPP_INTAKE_KEY, RECEPTION_WORKFLOW_KEY, receptionSlotKey } from "../../../shared/request-reception-contract.js";
import type { AnyRecord } from "../../types";
import type { ReceiveAction } from "./process-types";
import { useWhatsappIntake } from "./whatsapp-intake";
import { RegisterArrivalButton } from "./register-arrival-button";

const captureClick = vi.fn<(handler: MouseEventHandler<HTMLButtonElement> | undefined) => void>();
vi.mock("../../components/button", async (importOriginal) => {
  const { Button } = await importOriginal<typeof import("../../components/button")>();
  return { Button: (props: ComponentProps<typeof Button>) => {
    captureClick(props.onClick);
    return <Button {...props} />;
  } };
});

const today = "2026-12-05";
const schedule = { date: today, occurrenceKey: "day:unit", slotTime: "08:00" };
const slotKey = receptionSlotKey(schedule);
const procedure = { requestTypeId: "castration", status: ProcedureStatus.SCHEDULED, schedule };
const animal = { id: "animal-1", name: "Bidu", procedures: [procedure] };
const request = {
  id: "request-1", origin: RequestOrigin.INTERNAL, request_type: RequestKind.PROCEDURE,
  status: RequestStatus.SCHEDULED, animals: [animal],
};

function renderArrival(row: AnyRecord, onSave = vi.fn<ReceiveAction>().mockResolvedValue({ ok: true })) {
  captureClick.mockClear();
  const onChooseVisit = vi.fn();
  const onError = vi.fn();
  const markup = renderToStaticMarkup(<RegisterArrivalButton request={row} requestTypes={[]} today={today}
    onChooseVisit={onChooseVisit} onSave={onSave} onError={onError} />);
  const event: Pick<MouseEvent<HTMLButtonElement>, "stopPropagation"> = { stopPropagation: vi.fn() };
  const handler = captureClick.mock.lastCall?.[0];
  return {
    markup, onChooseVisit, onSave, onError, stopPropagation: event.stopPropagation,
    click: () => {
      if (!handler) throw new Error("Expected the arrival button to be available.");
      return handler(event as MouseEvent<HTMLButtonElement>);
    },
  };
}

it("registers the eligible visit without opening the row or resubmitting while pending", async () => {
  const onSave = vi.fn<ReceiveAction>().mockResolvedValue({ ok: true });
  const view = renderArrival(request, onSave);

  expect(view.markup).toMatch(/aria-label="Registrar chegada"[^>]*><svg/);
  const firstClick = view.click();
  await view.click();
  await firstClick;

  expect(view.stopPropagation).toHaveBeenCalledTimes(2);
  expect(onSave).toHaveBeenCalledOnce();
  expect(onSave).toHaveBeenCalledWith(request, {
    action: ProcedureAction.REGISTER_ARRIVAL, data: { animalIndex: 0, slotKey },
  }, "Chegada registrada");
  expect(view.onChooseVisit).not.toHaveBeenCalled();
  expect(view.onError).not.toHaveBeenCalled();
});

it("opens the existing visit selection for a protocol with multiple pending arrivals", async () => {
  const view = renderArrival({ ...request, animals: [animal, { ...animal, id: "animal-2" }] });
  expect(view.markup).toContain('aria-haspopup="dialog"');
  await view.click();
  expect(view.stopPropagation).toHaveBeenCalledOnce();
  expect(view.onChooseVisit).toHaveBeenCalledOnce();
  expect(view.onSave).not.toHaveBeenCalled();
});

it("reports a conflict through the caller and permits another attempt", async () => {
  const onSave = vi.fn<ReceiveAction>().mockResolvedValue({ ok: false, message: "O processo foi atualizado." });
  const view = renderArrival(request, onSave);
  await view.click();
  await view.click();
  expect(onSave).toHaveBeenCalledTimes(2);
  expect(view.onError).toHaveBeenCalledWith("O processo foi atualizado.");
});

it.each([
  ["already received", { workflow_data: { [RECEPTION_WORKFLOW_KEY]: [{ animalId: animal.id, slotKey, arrivedAt: "2026-12-05T11:00:00Z" }] } }],
  ["another day", { animals: [{ ...animal, procedures: [{ ...procedure, schedule: { ...schedule, date: "2026-12-06" } }] }] }],
  ["awaiting confirmation", { status: RequestStatus.NEW, animals: [{ ...animal, procedures: [{ ...procedure, status: ProcedureStatus.WAITING }] }] }],
  ["closed", { status: RequestStatus.COMPLETED }],
  ["pending documents", { documentStage: RequestDocumentStage.PENDING }],
  ["missing a required assignee", { origin: RequestOrigin.PUBLIC }],
  ["missing an animal link", { animals: [{ ...animal, id: "" }] }],
])("renders an empty cell for %s", (_reason, patch) => {
  expect(renderArrival({ ...request, ...patch }).markup).toBe("");
});

it("opens the reception checks even for a single pending WhatsApp visit", async () => {
  const row = { ...request, origin: RequestOrigin.WHATSAPP, municipalityId: "pilot", tutor: "Maria", workflowData: {
    assignedSectorId: "desk", assignedUserId: "staff",
    [WHATSAPP_INTAKE_KEY]: { municipalityId: "pilot", needsCpf: true, acknowledgedAt: today, documents: ["Comprovante de residência"] },
  } };
  const view = renderArrival(row);
  await view.click();
  expect(view.onChooseVisit).toHaveBeenCalledOnce();
  expect(view.onSave).not.toHaveBeenCalled();
  function Fields() { return useWhatsappIntake(row).fields(true); }
  const markup = renderToStaticMarkup(<Fields />);
  expect(markup).toContain("CPF de Maria");
  expect(markup).toContain("Comprovante de residência");
  expect(markup).toContain("Confirmei com o tutor");
});
