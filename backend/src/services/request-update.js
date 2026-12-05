import { isProcedureRequest, RequestOrigin, RequestStatus, requestStatusOf } from "../../../shared/request-contract.js";
import { isClosedRequest } from "../../../shared/request-procedure-contract.js";
import { pool } from "../db/index.js";
import { appendRequestHistory } from "../repositories/request-history.js";
import { loadRequestSettings } from "../repositories/request-settings.js";
import { updateRequestRow } from "../repositories/request-updates.js";
import { isGlobalUser } from "../tenant.js";
import { assertMaterializedRequestSize } from "./documents/document-content.js";
import { assertRequiredDocumentsApproved, requestDocumentStage, withDocumentReviewState } from "./documents/document-review-state.js";
import { applyRequestDocumentChanges } from "./documents/document-reviews.js";
import { lockRequestForUpdate } from "./locked-request.js";
import { assertProcedurePatchPreservesState, protectStoredProcedures } from "./procedure-actions/procedure-request-state.js";
import { applyAnimalRequestTransition } from "./registered-animals/animal-transitions.js";
import { validateRequestAnimalLink } from "./request-animal-link.js";
import { resolveRequestAssignment } from "./request-assignment.js";
import { notifyRequestChanges } from "./request-change-notifications.js";
import { buildRequestUpdateHistory } from "./request-history.js";
import { mergeRequestTags, parseRequestUpdate, parseRequestWorkflow } from "./request-input.js";
import { updateRequestProcedures } from "./request-procedures.js";
import { mergeProtectedWorkflow } from "./request-submission.js";
import { visibleRequest } from "./request-visibility.js";
import { bookingChanged, REQUEST_SCHEDULE_COLUMNS, reserveRequestSchedule } from "./schedule/schedule-booking.js";
import { recordRequestAssignmentNotification } from "./staff-notification-events.js";

const assignmentFields = new Set(["assignedSectorId", "assignedUserId", "expectedUpdatedAt", "tags", "history_note", "historyNote"]);

function requestUpdateError(message, status) {
  return Object.assign(new Error(message), { status });
}

async function persistRequestUpdate(client, previous, patch, user, { columns, workflowPatch, historyNote, changesDocuments }) {
  const municipalityId = previous.municipality_id;
  const currentWorkflow = parseRequestWorkflow(previous.workflow_data);
  const incomingWorkflow = { ...workflowPatch, ...parseRequestWorkflow(columns.get("workflow_data")) };
  let workflow = mergeProtectedWorkflow(currentWorkflow, incomingWorkflow);
  const assignmentRequested = Object.hasOwn(workflowPatch, "assignedSectorId") || Object.hasOwn(workflowPatch, "assignedUserId");
  if (assignmentRequested && patch.expectedUpdatedAt !== undefined
    && (typeof patch.expectedUpdatedAt !== "string" || patch.expectedUpdatedAt !== (previous.updated_at ? new Date(previous.updated_at).toISOString() : ""))) {
    throw requestUpdateError("O processo foi atualizado. Reabra para conferir a situação atual.", 409);
  }
  const assignment = await resolveRequestAssignment(client, previous, workflowPatch);
  if (assignment) Object.assign(workflow, assignment);
  if (!assignment && assignmentRequested && Object.keys(patch).every((key) => assignmentFields.has(key))) {
    throw requestUpdateError("O setor e o responsável já estão definidos assim.", 409);
  }

  if (columns.has("schedule_date") && columns.get("schedule_date") !== previous.schedule_date && !incomingWorkflow.scheduleOccurrenceKey) {
    delete workflow.scheduleOccurrenceKey;
    delete workflow.scheduleSlotTime;
    delete workflow.scheduleTime;
  }
  if (Object.hasOwn(incomingWorkflow, "scheduleTime") && incomingWorkflow.scheduleTime !== currentWorkflow.scheduleTime
    && (!Object.hasOwn(incomingWorkflow, "scheduleSlotTime") || incomingWorkflow.scheduleSlotTime === currentWorkflow.scheduleSlotTime)) {
    workflow.scheduleSlotTime = incomingWorkflow.scheduleTime;
  } else if (Object.hasOwn(incomingWorkflow, "scheduleSlotTime")) {
    workflow.scheduleTime = incomingWorkflow.scheduleSlotTime;
  }

  let next = { ...previous, ...Object.fromEntries(columns), workflow_data: workflow };
  const statusChanged = next.status !== previous.status;
  if (statusChanged && next.status === RequestStatus.COMPLETED && isProcedureRequest(previous.request_type)) {
    throw requestUpdateError("Finalize os procedimentos na área de atendimento.", 409);
  }
  const rejected = statusChanged && next.status === RequestStatus.REJECTED;
  if (statusChanged && (requestStatusOf(previous) === RequestStatus.REJECTED || (rejected && isClosedRequest(previous)))) {
    throw requestUpdateError("Esta solicitação já foi encerrada.", 409);
  }
  if (rejected) delete workflow.cancelReason;
  if (columns.has("animals")) {
    next = protectStoredProcedures(previous, next);
    columns.set("animals", next.animals);
  }
  assertProcedurePatchPreservesState(previous, next);
  if (columns.has("animals") || columns.has("animal_id")) {
    await validateRequestAnimalLink(client, { body: next, user, municipalityId });
  }
  const settings = await loadRequestSettings(municipalityId, client);
  const procedureUpdate = columns.has("animals") ? updateRequestProcedures({
    previousAnimals: previous.animals, nextAnimals: next.animals, workflow, municipalityId, settings,
  }) : null;
  if (procedureUpdate) {
    workflow = procedureUpdate.workflow;
    next = { ...next, animals: procedureUpdate.animals, request_type: procedureUpdate.requestType, workflow_data: workflow };
    columns.set("animals", next.animals);
    columns.set("request_type", next.request_type);
  }

  const documentUpdate = changesDocuments ? applyRequestDocumentChanges({
    previous, patch, user, municipalityId, settings, assignedUserId: workflow.assignedUserId,
  }) : undefined;
  if (documentUpdate) {
    next.documents = documentUpdate.documents;
    columns.set("documents", next.documents);
  }
  if (statusChanged && next.status === RequestStatus.SCHEDULED && isProcedureRequest(next.request_type)) {
    assertRequiredDocumentsApproved(settings, next);
  }
  const changesBooking = bookingChanged(previous, next);
  if (changesBooking) {
    next = await reserveRequestSchedule(client, {
      body: next, user, internal: previous.origin === RequestOrigin.INTERNAL, municipalityId, excludeId: previous.id,
    });
    workflow = next.workflow_data;
    for (const column of REQUEST_SCHEDULE_COLUMNS) columns.set(column, next[column]);
  }

  for (const [column, value] of columns) {
    if (column === "animals" || column === "documents") columns.set(column, JSON.stringify(Array.isArray(value) ? value : []));
    if (column === "tags") columns.set(column, JSON.stringify(mergeRequestTags(previous.tags, value)));
  }
  if (columns.has("workflow_data") || assignment || Object.keys(workflowPatch).length || procedureUpdate || changesBooking) {
    columns.set("workflow_data", JSON.stringify(workflow));
  }

  const reviewedDocuments = documentUpdate?.reviewedDocuments ?? [];
  const documentStage = reviewedDocuments.length ? requestDocumentStage(settings, next, next.documents) : undefined;
  const history = buildRequestUpdateHistory({
    status: next.status, previousStatus: previous.status, actorId: user.id, historyNote, changesDocuments, reviewedDocuments, documentStage,
  });
  const request = await updateRequestRow(client, {
    requestId: previous.id, municipalityId: isGlobalUser(user) ? undefined : user.municipalityId, columns, history,
  });
  assertMaterializedRequestSize(request);
  await applyAnimalRequestTransition(client, { previous, request, user });
  await recordRequestAssignmentNotification(client, { previous, request, actor: user });
  return { request, settings, reviewedDocuments };
}

export async function updateRequest(requestId, patch, user) {
  const input = parseRequestUpdate(patch);
  const client = await pool.connect();
  let previous;
  let saved;
  try {
    await client.query("BEGIN");
    previous = await lockRequestForUpdate(client, { id: requestId, user });
    if (!previous) throw requestUpdateError("Não encontrado", 404);
    saved = await persistRequestUpdate(client, previous, patch, user, input);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  const { request, settings, reviewedDocuments } = saved;
  let response = request;
  try {
    response = withDocumentReviewState(request, settings);
    const feedback = await notifyRequestChanges(previous, response, { appendHistory: appendRequestHistory, reviewedDocuments });
    return { ...visibleRequest(response, user), ...feedback };
  } catch {
    return { ...visibleRequest(response, user), notificationResults: [], notificationDispatchFailed: true };
  }
}
