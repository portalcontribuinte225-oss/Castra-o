import React, { useState } from "react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { RequestDoneCard } from "../request-requester/request-done-card";
import { requestAppointment } from "../../../shared/schedule-contract.js";
import { MUNICIPALITY_OPTION, useRequestOptions } from "./use-request-options";
import { useRegisteredContext } from "./use-registered-context";
import type { RegisteredRequestContext } from "./registered-animal-types";
import type { ProcedureIntent } from "./procedure-intent";
import { submissionRequestTypes } from "../../../shared/request-procedure-contract.js";
import { CONFIG_KEYS } from "../../domain";

// The request as the form hands it over when it is done: what the last screen shows and what the request document is made from.
export interface CreatedRequest {
  protocol?: string;
  workflowData?: { followUp?: { enabled: boolean; email?: string; phone?: string } };
  workflow_data?: { followUp?: { enabled: boolean; email?: string; phone?: string } };
}

// Makes the request document (a PDF, as a data URL) of a request, for its municipality.
export type RequirementBuilder = (request: CreatedRequest, municipality: unknown) => Promise<string>;

export interface TutorRequestFormInput {
  options: Record<string, unknown>;
  context?: RegisteredRequestContext;
  contextLoading: boolean;
  requestTypeId: string;
  onRequestTypeChange?: (id: string) => void;
  intent: ProcedureIntent | null;
  onBack: () => void;
  onDone: (request: CreatedRequest) => void;
}

export function RegisteredRequestWorkspace({ animalId, municipalityId, intent, onBack, onComplete, renderForm, createRequirement, backLabel = "Voltar aos meus animais" }: { animalId?: string; municipalityId: string; intent: ProcedureIntent | null; onBack: () => void; onComplete: () => void; renderForm: (input: TutorRequestFormInput) => React.ReactNode; createRequirement: RequirementBuilder; backLabel?: string }) {
  const options = useRequestOptions(municipalityId);
  const [requestedTypeId, setRequestTypeId] = useState(intent?.requestTypeId || "");
  const [created, setCreated] = useState<CreatedRequest | null>(null);
  const configured = options.options[CONFIG_KEYS.requestTypes];
  const requestTypes = submissionRequestTypes(Array.isArray(configured) ? configured : [], municipalityId);
  const requestTypeId = requestTypes.some(({ id }) => id === requestedTypeId) ? requestedTypeId : "";
  const context = useRegisteredContext(options.loading || options.error ? "" : animalId || "", requestTypeId);
  if (created) return <RequestDoneCard protocol={created.protocol || ""} appointment={requestAppointment(created)} followUp={(created.workflow_data || created.workflowData)?.followUp} createRequirement={() => createRequirement(created, options.options[MUNICIPALITY_OPTION])} closeLabel={backLabel} onClose={() => { onComplete(); onBack(); }} />;
  if (options.loading || (!options.error && animalId && !context.context && !context.error)) return <p role="status">Preparando a solicitação...</p>;
  if (options.error || (animalId && context.error && !context.context)) return <Card as="section" className="tw:grid tw:gap-3 tw:p-5">
    <p className="form-error" role="alert">{options.error || context.error}</p>
    <div className="tw:flex tw:flex-wrap tw:gap-2">
      <Button variant="outline" onClick={() => { options.retry(); context.retry(); }}>Tentar novamente</Button>
      <Button variant="outline" onClick={onBack}>{backLabel}</Button>
    </div>
  </Card>;
  return <>
    {context.error && <div>
      <p className="form-error" role="alert">{context.error}</p>
      <Button variant="outline" onClick={context.retry}>Tentar novamente</Button>
    </div>}
    {renderForm({ options: options.options, context: animalId ? context.context || undefined : undefined, contextLoading: Boolean(animalId) && !context.ready, requestTypeId, onRequestTypeChange: animalId ? setRequestTypeId : undefined, intent, onBack, onDone: setCreated })}
  </>;
}
