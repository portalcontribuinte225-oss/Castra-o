import { useRef, useState } from "react";
import type { SetStateAction } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { ScheduleKind } from "../../../shared/schedule-contract.js";
import { RequestStep } from "../request-steps/request-steps";
import { useCampaignSchedule } from "../schedule-picker/use-campaign-schedule";
import type { PublicScheduleSelection } from "../registered-animals/procedure-intent";
import { useScheduleAvailability } from "../registered-animals/use-schedule-availability";
import { useProcedureRequestDraft } from "./use-procedure-request-draft";
import type { ProcedureRequestFormProps } from "./procedure-request-form-props";

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: vi.fn(), useRef: vi.fn(), useState: vi.fn(), useCallback: <T>(callback: T) => callback,
}));
vi.mock("../public-navigation/use-back-layer", () => ({ useBackLayer: vi.fn() }));
vi.mock("../schedule-picker/use-campaign-schedule", () => ({ useCampaignSchedule: vi.fn() }));
vi.mock("../registered-animals/use-schedule-availability", async (importOriginal) => ({
  ...await importOriginal<typeof import("../registered-animals/use-schedule-availability")>(),
  useScheduleAvailability: vi.fn(),
}));
vi.mock("../../utils", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../utils")>(),
  readFileAsDataUrl: async () => "data:image/png;base64,dGVzdA==",
}));

const selection = { date: "05/06/2099", occurrenceKey: "stop", time: "10:00", kind: ScheduleKind.CAMPAIGN };
const stop = {
  id: "stop", date: selection.date, occurrenceKey: selection.occurrenceKey, kind: ScheduleKind.CAMPAIGN,
  active: true, locationName: "Centro", vacancies: 4, remaining: 4,
  slots: [
    { time: "08:00", endTime: "10:00", vacancies: 3, remaining: 3 },
    { time: "10:00", endTime: "12:00", vacancies: 1, remaining: 1 },
  ],
};
const refresh = vi.fn();
const regular = { ...stop, id: "regular", occurrenceKey: "regular", kind: ScheduleKind.REGULAR, locationName: "Unidade fixa" };
const regularSelection = { ...selection, occurrenceKey: regular.occurrenceKey, kind: ScheduleKind.REGULAR };

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  vi.mocked(useCampaignSchedule).mockReturnValue({ days: [stop], loading: false, error: undefined, refresh });
  vi.mocked(useScheduleAvailability).mockReturnValue({ days: [regular, stop], from: "2099-06-01", ready: true, loading: false, error: "", refresh });
});
afterEach(() => vi.useRealTimers());

function setup(initialScheduleSelection?: PublicScheduleSelection, options?: Partial<ProcedureRequestFormProps>) {
  const states: unknown[] = [];
  const refs: { current: unknown }[] = [];
  let stateIndex = 0;
  let refIndex = 0;
  vi.mocked(useState).mockImplementation((initial?: unknown): [unknown, (update: SetStateAction<unknown>) => void] => {
    const index = stateIndex++;
    if (states.length === index) states.push(typeof initial === "function" ? initial() : initial);
    return [states[index], (update) => {
      states[index] = typeof update === "function" ? update(states[index]) : update;
    }];
  });
  vi.mocked(useRef).mockImplementation((initial) => {
    const index = refIndex++;
    if (refs.length === index) refs.push({ current: initial });
    return refs[index];
  });
  const createRequest = vi.fn();
  const render = () => {
    stateIndex = 0;
    refIndex = 0;
    return useProcedureRequestDraft({
      initialScheduleSelection, createRequest, selectedMunicipalityId: "town-a",
      currentUser: { role: "guest", name: "" },
      requestTypes: [{ id: "castration", name: "Castração" }],
      ...options,
    });
  };
  function fillAnimalDraft(neighborhood = "Bela Vista") {
    render().animalDraft.changeProcedures(0, ["castration"]);
    for (const [field, value] of Object.entries({ name: "Bidu", species: "Canino", sex: "Macho", breedType: "Indefinida", neighborhood })) {
      render().animalDraft.updateAnimal(0, field, value);
    }
  }
  function fillTutor(neighborhood = "", withTutor = false) {
    render().requester.updateRequestField("tutorship", withTutor ? AnimalTutorship.WITH_TUTOR : AnimalTutorship.WITHOUT_TUTOR);
    render().requester.setFollowUp({ enabled: false });
    for (const [field, value] of Object.entries({ tutor: "Ana Maria", cpf: "52998224725", email: "ana@example.com", phone: "48999991234", neighborhood })) {
      render().requester.updateRequestField(field, value);
    }
  }
  return { render, fillAnimalDraft, fillTutor, createRequest };
}

it.each([selection, regularSelection])("uses the exact $kind selection after signing in and keeps the draft when it fills", async (appointment) => {
  const { render, fillAnimalDraft, fillTutor, createRequest } = setup(appointment);
  expect(render().requester.requestData.neighborhood).toBe("");
  expect(render().steps.formStep).toBe(RequestStep.ANIMAL);
  expect(render().steps.steps.map(({ step }) => step)).toEqual([RequestStep.SCHEDULE, RequestStep.ANIMAL, RequestStep.TUTOR, RequestStep.DOCUMENTS]);
  fillAnimalDraft();
  render().steps.navigateToStep(RequestStep.TUTOR);
  fillTutor();
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
  render().attachments.setAccepted(true);
  await render().attachments.handleAnimalPhotoFile(new File(["test"], "bidu.png", { type: "image/png" }));

  createRequest.mockRejectedValueOnce(Object.assign(new Error("As vagas desse horário se esgotaram. Escolha outro horário."), { status: 409 }));
  await render().submission.submit();

  expect(createRequest).toHaveBeenCalledWith(expect.objectContaining({
    municipalityId: "town-a",
    workflowData: expect.objectContaining({ scheduleOccurrenceKey: appointment.occurrenceKey, scheduleSlotTime: "10:00" }),
  }));
  expect(refresh).toHaveBeenCalledOnce();
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  expect(render().calendar.selectedSlot).toBeNull();
  expect(render().calendar.scheduleKind).toBe(appointment.kind);
  expect(render().animalDraft.animals[0].name).toBe("Bidu");
  expect(render().attachments.documentUploads.animal_photo?.fileName).toBe("bidu.png");
  expect(render().attachments.accepted).toBe(true);
  render().calendar.continueWithSchedule(appointment.date, appointment.occurrenceKey, "08:00");
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
  expect(render().requester.requestData.tutor).toBe("Ana Maria");
  expect(render().attachments.documentUploads.animal_photo?.fileName).toBe("bidu.png");
});

it.each([ScheduleKind.REGULAR, ScheduleKind.CAMPAIGN])("opens the %s calendar first and restores the tutor step for a group", (kind) => {
  const appointment = kind === ScheduleKind.CAMPAIGN ? selection : regularSelection;
  const { render, fillAnimalDraft } = setup(undefined, { initialScheduleKind: kind });
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  expect(render().calendar.canChooseScheduleKind).toBe(false);
  render().calendar.selectSchedule(appointment.date, appointment.occurrenceKey, appointment.time);
  render().steps.navigateToStep(RequestStep.ANIMAL);
  expect(render().steps.formStep).toBe(RequestStep.ANIMAL);
  fillAnimalDraft();
  render().animalDraft.duplicatePreviousAnimal();
  render().animalDraft.updateAnimal(1, "sex", "Fêmea");
  render().steps.navigateToStep(RequestStep.TUTOR);
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  expect(render().calendar.selectedSlot).toBeNull();
  expect(render().submission.submissionError).toContain("2 animais e o horário escolhido tem 1 vaga");
  expect(render().calendar.animalCount).toBe(2);
  render().calendar.continueWithSchedule(appointment.date, appointment.occurrenceKey, "10:00");
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  render().calendar.continueWithSchedule(appointment.date, appointment.occurrenceKey, "08:00");
  expect(render().steps.formStep).toBe(RequestStep.TUTOR);
  expect(render().animalDraft.animals.map((animal) => animal.sex)).toEqual(["Macho", "Fêmea"]);
});

it.each([selection, regularSelection])("passes the exact $kind appointment to the registered animal entry", (appointment) => {
  const onRegisteredAnimal = vi.fn();
  const { render } = setup(undefined, { initialScheduleKind: appointment.kind, onRegisteredAnimal });
  render().calendar.selectSchedule(appointment.date, appointment.occurrenceKey);
  render().steps.navigateToStep(RequestStep.ANIMAL);
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  render().calendar.continueWithSchedule(appointment.date, appointment.occurrenceKey, appointment.time);
  render().requester.useRegisteredAnimal();
  expect(onRegisteredAnimal).toHaveBeenCalledWith(appointment);
  render().steps.navigateToStep(RequestStep.TUTOR);
  expect(render().steps.formStep).toBe(RequestStep.ANIMAL);
  expect(render().steps.stepInvalid).toBe(true);
});

it("inherits the tutor neighborhood once provided and asks for the animal neighborhood if there is no tutor", () => {
  const { render, fillAnimalDraft, fillTutor } = setup(regularSelection);
  fillAnimalDraft("");
  render().steps.navigateToStep(RequestStep.TUTOR);
  expect(render().steps.formStep).toBe(RequestStep.TUTOR);
  fillTutor("Centro", true);
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
  expect(render().animalDraft.animals[0].neighborhood).toBe("Centro");
  render().steps.navigateToStep(RequestStep.TUTOR);
  fillTutor("Centro");
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.ANIMAL);
  expect(render().animalDraft.neighborhoodRequired).toBe(true);
  expect(render().animalDraft.animals[0].neighborhood).toBe("");
});

it("keeps the internal form starting at the tutor and using the first available slot", () => {
  const { render, fillAnimalDraft, fillTutor } = setup(undefined, { internalSimple: true });
  expect(render().steps.formStep).toBe(RequestStep.TUTOR);
  fillTutor();
  render().steps.navigateToStep(RequestStep.ANIMAL);
  fillAnimalDraft();
  render().steps.navigateToStep(RequestStep.SCHEDULE);
  render().calendar.selectSchedule(regular.date, regular.occurrenceKey);
  expect(render().calendar.selectedSlot?.time).toBe("08:00");
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
});

it.each([false, true])("adds the Documents label only for a configured required document (%s)", (required) => {
  const document = { id: "identity", name: "Identidade", active: true, required };
  const { render, fillAnimalDraft } = setup(regularSelection, {
    requestTypes: [{ id: "castration", name: "Castração", documents: [document] }], documentTypes: [document],
  });
  fillAnimalDraft();
  expect(render().attachments.selectedTypeDocuments).toHaveLength(1);
  expect(render().steps.steps.find((item) => item.step === RequestStep.DOCUMENTS)?.label).toBe(required ? "Documentos" : "Envio");
});
