export enum RequestStep {
  TUTOR = 0,
  ANIMAL = 1,
  SCHEDULE = 2,
  DOCUMENTS = 3,
}

export const requestStepLabels: Record<RequestStep, string> = {
  [RequestStep.TUTOR]: "Você",
  [RequestStep.ANIMAL]: "Animal",
  [RequestStep.SCHEDULE]: "Agenda",
  [RequestStep.DOCUMENTS]: "Documentos",
};

export interface RequestStepItem {
  step: RequestStep;
  label: string;
}

export const requestSteps: readonly RequestStepItem[] = Object.freeze(
  [RequestStep.TUTOR, RequestStep.ANIMAL, RequestStep.SCHEDULE, RequestStep.DOCUMENTS].map((step) => ({ step, label: requestStepLabels[step] })),
);

const publicSteps = [
  { step: RequestStep.SCHEDULE, label: requestStepLabels[RequestStep.SCHEDULE] },
  { step: RequestStep.ANIMAL, label: "Animais" },
  { step: RequestStep.TUTOR, label: "Tutor" },
];

export const publicRequestSteps = Object.freeze([
  ...publicSteps, { step: RequestStep.DOCUMENTS, label: "Envio" },
]);

export const publicRequestStepsWithDocuments = Object.freeze([
  ...publicSteps, { step: RequestStep.DOCUMENTS, label: requestStepLabels[RequestStep.DOCUMENTS] },
]);
