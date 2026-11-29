import { requestDocumentDefinitions } from "../documents/document-policy.js";
import { distinctRequestTypeIds } from "../../../../shared/request-types-contract.js";
import { DocumentReviewStatus } from "../../../../shared/document-reuse-contract.js";

// What the person answered so far, kept in the session between the screens of the Flow:
//   tutorship, tutor {…}, notify, contacts {phone, email}, animals [request animals], form {index, animal},
//   schedule {month, date}, booking {…the chosen occurrence}, photo, documents {id: upload}, skipped [ids],
//   documentsSignature (the procedures the documents were asked for), declarationAccepted.

export const PROCEDURES_CHANGED_NOTICE = "Os procedimentos mudaram. Os documentos e a declaração precisarão ser refeitos.";
const SENDABLE = new Set([DocumentReviewStatus.APPROVED, DocumentReviewStatus.ATTACHED]);

export const procedureSignature = (animals) => [...distinctRequestTypeIds(animals)].sort().join("|");

// As on the site, a change of the procedures of the request drops what was attached for the old requirements and the acceptance.
// Answers whether something was dropped.
export function syncDocumentsWithProcedures(progress, animals = progress.animals) {
  if (!progress.documentsSignature || procedureSignature(animals) === progress.documentsSignature) return false;
  progress.photo = null;
  progress.documents = {};
  progress.skipped = [];
  progress.declarationAccepted = false;
  progress.documentsSignature = "";
  return true;
}

// The documents the procedures of the request ask for (each once, required if any procedure requires it), in their order.
export function documentDefinitions(catalog, progress) {
  return requestDocumentDefinitions(catalog.settings, { animals: progress.animals || [] }).filter((definition) => definition.active);
}

export const isSendable = (upload) => Boolean(upload) && SENDABLE.has(upload.status) && upload.aiVerdict !== DocumentReviewStatus.REJECTED;

// The first document still to answer: neither sent nor (when optional) skipped.
export function pendingDocument(definitions, progress) {
  const skipped = new Set(progress.skipped || []);
  return definitions.find((definition) => !isSendable(progress.documents?.[definition.id]) && !skipped.has(definition.id)) || null;
}

export const missingRequiredDocuments = (definitions, progress) =>
  definitions.filter((definition) => definition.required && !isSendable(progress.documents?.[definition.id]));
