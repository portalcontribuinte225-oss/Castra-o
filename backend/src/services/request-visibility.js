import { requestStatusOf, withoutRequestContactCpf } from "../../../shared/request-contract.js";
import { documentsVisibleToUser } from "./documents/document-policy.js";

export function visibleRequest(row, user) {
  return {
    ...row,
    status: requestStatusOf(row),
    workflow_data: withoutRequestContactCpf(row.workflow_data),
    documents: documentsVisibleToUser(row.documents, user),
  };
}
