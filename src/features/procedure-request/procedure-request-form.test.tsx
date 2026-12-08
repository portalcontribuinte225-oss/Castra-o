import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { blankAnimal } from "../request-procedures/request-procedures";
import { RequestStep, publicRequestSteps, requestSteps } from "../request-steps/request-steps";
import { ProcedureRequestForm } from "./procedure-request-form";
import type { ProcedureRequestFormProps } from "./procedure-request-form-props";

vi.mock("./use-procedure-request-draft", () => ({
  useProcedureRequestDraft: ({ internalSimple }: ProcedureRequestFormProps) => ({
    steps: { steps: internalSimple ? requestSteps : publicRequestSteps, currentStepIndex: 1, formStep: RequestStep.ANIMAL },
    requester: { firstRequest: true, neighborhoodList: ["Centro"] },
    animalDraft: {
      animals: [{ ...blankAnimal(), requestTypeIds: ["castration"] }],
      configuredRequestTypes: [{ id: "castration", name: "Castração" }],
      breedContext: { requestTypes: [], breeds: [], speciesOptions: [] },
      neighborhoodRequired: internalSimple,
    },
    calendar: {},
    attachments: { documentUploads: {} },
    submission: {},
  }),
}));

it.each([
  { internalSimple: false, nextLabel: "Continuar para dados do tutor" },
  { internalSimple: true, nextLabel: "Continuar para a agenda" },
])("uses the shared animal form and separates animal actions from $nextLabel", ({ internalSimple, nextLabel }) => {
  const html = renderToStaticMarkup(<ProcedureRequestForm internalSimple={internalSimple} currentUser={{}} createRequest={vi.fn()} />);
  const [body, navigation] = html.split('aria-label="Navegação da solicitação"');

  expect(body).toContain("Identifique o animal");
  expect(body).toContain("Já tem microchip");
  expect(body).toContain("Castração");
  expect(body).toMatch(/aria-label="Ações das fichas dos animais".*Adicionar outro animal.*Repetir os dados do anterior/);
  expect(navigation).toContain(nextLabel);
  expect(navigation).not.toMatch(/Adicionar outro animal|Repetir os dados do anterior/);
});
