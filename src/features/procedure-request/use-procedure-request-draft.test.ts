import { useRef, useState } from "react";
import type { SetStateAction } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { ScheduleKind } from "../../../shared/schedule-contract.js";
import { RequestStep } from "../request-steps/request-steps";
import { useCampaignSchedule } from "../schedule-picker/use-campaign-schedule";
import { useProcedureRequestDraft } from "./use-procedure-request-draft";

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: vi.fn(), useRef: vi.fn(), useState: vi.fn(), useCallback: <T>(callback: T) => callback,
}));
vi.mock("../public-navigation/use-back-layer", () => ({ useBackLayer: vi.fn() }));
vi.mock("../schedule-picker/use-campaign-schedule", () => ({ useCampaignSchedule: vi.fn() }));
vi.mock("../../utils", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../utils")>(),
  readFileAsDataUrl: async () => "data:image/png;base64,dGVzdA==",
}));

const selection = { date: "05/06/2099", occurrenceKey: "stop", time: "10:00" };
const stop = {
  id: "stop", date: selection.date, occurrenceKey: selection.occurrenceKey, kind: ScheduleKind.CAMPAIGN,
  active: true, locationName: "Centro", vacancies: 4, remaining: 4,
  slots: [
    { time: "08:00", endTime: "10:00", vacancies: 3, remaining: 3 },
    { time: "10:00", endTime: "12:00", vacancies: 1, remaining: 1 },
  ],
};
const refresh = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  vi.mocked(useCampaignSchedule).mockReturnValue({ days: [stop], loading: false, error: undefined, refresh });
});
afterEach(() => vi.useRealTimers());

function setup(campaignSelection?: typeof selection) {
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
      campaignSelection, createRequest, selectedMunicipalityId: "town-a",
      currentUser: { role: "guest", name: "" },
      requestTypes: [{ id: "castration", name: "Castração" }],
    });
  };
  function fillAnimalDraft() {
    render().requester.updateRequestField("tutorship", AnimalTutorship.WITHOUT_TUTOR);
    render().requester.setFollowUp({ enabled: false });
    render().steps.navigateToStep(RequestStep.ANIMAL);
    render().animalDraft.changeProcedures(0, ["castration"]);
    for (const [field, value] of Object.entries({ name: "Bidu", species: "Canino", sex: "Macho", breedType: "Indefinida", neighborhood: "Bela Vista" })) {
      render().animalDraft.updateAnimal(0, field, value);
    }
  }
  return { render, fillAnimalDraft, createRequest };
}

it("uses the exact home selection and recovers the draft and its attachment when the slot fills", async () => {
  const { render, fillAnimalDraft, createRequest } = setup(selection);
  expect(render().requester.requestData.neighborhood).toBe("");
  expect(render().steps.steps.map(({ step }) => step)).toEqual([RequestStep.TUTOR, RequestStep.ANIMAL, RequestStep.DOCUMENTS]);
  fillAnimalDraft();
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
  render().attachments.setAccepted(true);
  await render().attachments.handleAnimalPhotoFile(new File(["test"], "bidu.png", { type: "image/png" }));

  createRequest.mockRejectedValueOnce(Object.assign(new Error("As vagas desse horário se esgotaram. Escolha outro horário."), { status: 409 }));
  await render().submission.submit();

  expect(createRequest).toHaveBeenCalledWith(expect.objectContaining({
    municipalityId: "town-a",
    workflowData: expect.objectContaining({ scheduleOccurrenceKey: "stop", scheduleSlotTime: "10:00" }),
  }));
  expect(refresh).toHaveBeenCalledOnce();
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  expect(render().calendar.selectedSlot).toBeNull();
  expect(render().animalDraft.animals[0].name).toBe("Bidu");
  expect(render().attachments.documentUploads.animal_photo?.fileName).toBe("bidu.png");
  expect(render().attachments.accepted).toBe(true);
});

it("requires the scheduling step if the selected range is too small for the animals added", () => {
  const { render, fillAnimalDraft } = setup(selection);
  fillAnimalDraft();
  render().animalDraft.duplicatePreviousAnimal();
  render().animalDraft.updateAnimal(1, "sex", "Fêmea");
  expect(render().steps.steps.map(({ step }) => step)).toContain(RequestStep.SCHEDULE);
  render().steps.navigateToStep(RequestStep.SCHEDULE);
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  expect(render().calendar.selectedSlot).toBeNull();
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  render().calendar.selectSchedule(stop.date, stop.occurrenceKey, "08:00");
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
});

it("requires a specific range after choosing a campaign date from the regular entry point", () => {
  const { render, fillAnimalDraft } = setup();
  fillAnimalDraft();
  render().steps.navigateToStep(RequestStep.SCHEDULE);
  render().calendar.chooseScheduleKind(ScheduleKind.CAMPAIGN);
  expect(render().requester.requestData.schedule).toBe("");
  render().calendar.selectSchedule(stop.date, stop.occurrenceKey);
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.SCHEDULE);
  render().calendar.selectSchedule(stop.date, stop.occurrenceKey, "10:00");
  render().steps.navigateToStep(RequestStep.DOCUMENTS);
  expect(render().steps.formStep).toBe(RequestStep.DOCUMENTS);
  expect(render().calendar.selectedSlot?.time).toBe("10:00");
});
