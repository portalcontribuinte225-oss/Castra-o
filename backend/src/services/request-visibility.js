import { requestStatusOf, withoutRequestContactCpf } from "../../../shared/request-contract.js";
import { RECEPTION_WORKFLOW_KEY, WHATSAPP_INTAKE_KEY, receptionIntake } from "../../../shared/request-reception-contract.js";
import { attendanceWeight } from "../../../shared/quick-attendance-contract.js";
import { RequestHistoryEvent } from "../../../shared/request-history-contract.js";
import { isInternalUser } from "../tenant.js";
import { documentsVisibleToUser } from "./documents/document-policy.js";
import { withoutAnimalSize } from "./registered-animals/animal-data.js";

export function visibleRequest(row, user, { reception = true } = {}) {
  const { animals, ...request } = withoutAnimalSize(row);
  const mayReadReception = reception && isInternalUser(user);
  const workflow = withoutRequestContactCpf(row.workflow_data);
  const { [RECEPTION_WORKFLOW_KEY]: _reception, ...publicWorkflow } = workflow || {};
  if (!mayReadReception && receptionIntake(row)) {
    const { checkedBy: _staff, ...details } = workflow[WHATSAPP_INTAKE_KEY];
    publicWorkflow[WHATSAPP_INTAKE_KEY] = details;
  }
  return {
    ...request,
    animals: Array.isArray(animals) ? animals.map(withoutAnimalSize) : animals,
    status: requestStatusOf(row),
    workflow_data: !mayReadReception && workflow ? publicWorkflow : workflow,
    history: !mayReadReception && Array.isArray(row.history) ? row.history.filter((event) => event?.event !== RequestHistoryEvent.ARRIVAL_REGISTERED
      && event?.event !== RequestHistoryEvent.WEIGHT_RECORDED) : row.history,
    documents: documentsVisibleToUser(row.documents, user),
  };
}

export function requestWeightMeasurements(request, clinical = []) {
  const history = Array.isArray(request.history) ? request.history : [];
  const reception = request.workflow_data?.[RECEPTION_WORKFLOW_KEY];
  const weighed = history.filter((entry) => entry?.event === RequestHistoryEvent.WEIGHT_RECORDED).map((entry) => entry.weightMeasurement);
  const measurements = new Map();
  for (const record of [...(Array.isArray(reception) ? reception : []), ...clinical, ...weighed]) {
    const weight = attendanceWeight(record?.weight);
    if (!record?.animalId || !weight || typeof record.weighedAt !== "string" || !Number.isFinite(Date.parse(record.weighedAt))) continue;
    measurements.set(JSON.stringify([record.animalId, record.weighedAt]), {
      animalId: record.animalId, weight, weighedAt: record.weighedAt,
    });
  }
  return [...measurements.values()];
}
