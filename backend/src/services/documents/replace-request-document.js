import { isComplaintPhotoId } from "../../../../shared/complaint-photo-contract.js";
import { DocumentReviewStatus } from "../../../../shared/document-reuse-contract.js";
import { RequestDocumentHistoryTitle, RequestHistoryCategory } from "../../../../shared/request-history-contract.js";
import { isClosedRequest } from "../../../../shared/request-procedure-contract.js";
import { pool } from "../../db/index.js";
import { sourceRequest } from "../../repositories/registered-animals.js";
import { loadRequestSettings } from "../../repositories/request-settings.js";
import { requestDocumentStage } from "../procedure-actions/procedure-documents.js";
import { assertMaterializedRequestSize, documentError } from "./document-content.js";
import { isExcludedDocument } from "./document-policy.js";
import { decorateRequestDocuments, reviewDocumentDefinition } from "./document-reviews.js";
import { createReceivedDocument, definitionsForRequest } from "./request-documents.js";

export async function replaceRequestDocument(requestId, attachmentId, upload, user, { database = pool, now = new Date() } = {}) {
  if (user?.role !== "tutor" || !user.municipalityId) throw documentError("Entre na conta responsável pela solicitação.", 403);
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const request = await sourceRequest(client, { requestId, userId: user.id, municipalityId: user.municipalityId, lock: true });
    if (isClosedRequest(request)) throw documentError("Esta solicitação já foi encerrada.", 409);
    const settings = await loadRequestSettings(request.municipality_id, client);
    const reviewed = decorateRequestDocuments(request, settings).documents;
    const index = reviewed.findIndex((document) => document?.attachmentId === attachmentId && document.status === DocumentReviewStatus.REJECTED
      && !isExcludedDocument(document) && !isComplaintPhotoId(document.documentId));
    if (index === -1) throw documentError("O documento já foi atualizado ou não está disponível para correção.", 409);

    const previous = reviewed[index];
    const definition = reviewDocumentDefinition(previous, definitionsForRequest(settings, request));
    const replacement = createReceivedDocument({ fileName: upload?.fileName, dataUrl: upload?.dataUrl }, definition, {
      requestId: request.id, ownerUserId: request.tutor_id, municipalityId: request.municipality_id,
      animalIds: previous.animalId ? [previous.animalId] : [], now,
    });
    const documents = [...request.documents];
    documents[index] = replacement;
    reviewed[index] = replacement;
    const documentStage = requestDocumentStage(settings, request, reviewed);
    const movement = {
      status: request.status, category: RequestHistoryCategory.DOCUMENTS, title: RequestDocumentHistoryTitle.REPLACED,
      by: user.id, at: now, notes: replacement.documentName, documentStage,
      replacedAttachmentId: previous.attachmentId, replacementAttachmentId: replacement.attachmentId, previousReview: previous.review,
    };
    assertMaterializedRequestSize({ ...request, documents, history: [...(Array.isArray(request.history) ? request.history : []), movement] });
    const { rows } = await client.query(
      `UPDATE requests SET documents = $1::jsonb, history = COALESCE(history, '[]'::jsonb) || $2::jsonb, updated_at = NOW()
       WHERE id = $3 AND tutor_id = $4 AND municipality_id = $5 RETURNING updated_at`,
      [JSON.stringify(documents), JSON.stringify([movement]), requestId, user.id, user.municipalityId],
    );
    if (!rows.length) throw documentError("Solicitação indisponível para esta conta.", 404);
    await client.query("COMMIT");
    return { document: replacement, documentStage: documentStage || null, updated_at: rows[0].updated_at };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
