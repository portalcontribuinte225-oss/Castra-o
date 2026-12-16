import { receptionIntake } from "../../../../shared/request-reception-contract.js";
import { DocumentReviewStatus, RequestDocumentStage } from "../../../../shared/document-reuse-contract.js";
import { RequestOrigin, RequestStatus, isProcedureRequest } from "../../../../shared/request-contract.js";
import { openProcedureSelections, resolveRequestProcedures } from "../../../../shared/request-procedure-contract.js";
import { documentError } from "./document-content.js";
import { isReviewableRequestDocument, requestDocumentDefinitions } from "./document-policy.js";
import { decorateRequestDocuments } from "./document-reviews.js";

// A document type created after the request was made is not asked of it.
function configuredBefore(definition, request) {
  const created = Date.parse(definition.createdAt || definition.created_at || "");
  const requested = Date.parse(request.created_at || "");
  return !Number.isFinite(created) || !Number.isFinite(requested) || created <= requested;
}

function requiredDocumentReviews(settings, request, animals, reviewedDocuments) {
  const definitions = requestDocumentDefinitions(settings, { animals: openProcedureSelections(animals) })
    .filter((definition) => definition.required && configuredBefore(definition, request));
  if (!definitions.length) return [];
  const documents = (reviewedDocuments || decorateRequestDocuments(request, settings).documents).filter(isReviewableRequestDocument);
  return definitions.map((definition) => {
    const byId = documents.filter((item) => item.documentId === definition.id);
    const matches = byId.length ? byId : documents.filter((item) => item.documentName === definition.name);
    const status = [DocumentReviewStatus.APPROVED, DocumentReviewStatus.REJECTED].find((decision) => matches.some((item) => item.status === decision));
    return { name: definition.name || "Documento", status: status || DocumentReviewStatus.ATTACHED };
  });
}

export function assertRequiredDocumentsApproved(settings, request, animals) {
  if (request.origin === RequestOrigin.INTERNAL || receptionIntake(request)) return;
  const pending = requiredDocumentReviews(settings, request, animals ?? resolveRequestProcedures(request, settings.requestTypes))
    .filter(({ status }) => status !== DocumentReviewStatus.APPROVED).map(({ name }) => name);
  if (pending.length) throw documentError(`Resolva os documentos obrigatórios antes de confirmar a agenda: ${pending.join(", ")}.`, 409);
}

function hasDocumentStage(request) {
  return !receptionIntake(request) && request.origin !== RequestOrigin.INTERNAL && request.status === RequestStatus.NEW && isProcedureRequest(request.request_type);
}

export function needsDocumentReviewSettings(request) {
  return hasDocumentStage(request) || Boolean(request.documents?.length);
}

export function requestDocumentStage(settings = {}, request, reviewedDocuments) {
  if (!hasDocumentStage(request)) return undefined;
  const required = requiredDocumentReviews(settings, request, resolveRequestProcedures(request, settings.requestTypes), reviewedDocuments);
  if (!required.length) return undefined;
  if (required.some(({ status }) => status === DocumentReviewStatus.REJECTED)) return RequestDocumentStage.CORRECTION;
  return required.every(({ status }) => status === DocumentReviewStatus.APPROVED) ? RequestDocumentStage.APPROVED : RequestDocumentStage.PENDING;
}

export function withDocumentReviewState(request, settings, options) {
  const decorated = decorateRequestDocuments(request, settings, options);
  return { ...decorated, documentStage: requestDocumentStage(settings, request, decorated.documents) };
}
