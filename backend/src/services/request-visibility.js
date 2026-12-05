import { requestStatusOf, withoutRequestContactCpf } from "../../../shared/request-contract.js";
import { RECEPTION_WORKFLOW_KEY } from "../../../shared/request-reception-contract.js";
import { RequestHistoryEvent } from "../../../shared/request-history-contract.js";
import { isInternalUser } from "../tenant.js";
import { documentsVisibleToUser } from "./documents/document-policy.js";

export function visibleRequest(row, user, { reception = true } = {}) {
  const mayReadReception = reception && isInternalUser(user);
  const workflow = withoutRequestContactCpf(row.workflow_data);
  const { [RECEPTION_WORKFLOW_KEY]: _reception, ...publicWorkflow } = workflow || {};
  return {
    ...row,
    status: requestStatusOf(row),
    workflow_data: !mayReadReception && workflow && Object.hasOwn(workflow, RECEPTION_WORKFLOW_KEY) ? publicWorkflow : workflow,
    history: !mayReadReception && Array.isArray(row.history) ? row.history.filter((event) => event?.event !== RequestHistoryEvent.ARRIVAL_REGISTERED
      && event?.event !== RequestHistoryEvent.WEIGHT_RECORDED) : row.history,
    documents: documentsVisibleToUser(row.documents, user),
  };
}
