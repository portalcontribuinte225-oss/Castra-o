import { isRetiredRequest, RequestKind } from "../../../shared/request-contract.js";
import { documentError } from "../services/documents/document-content.js";

export async function listDocumentSources(client, { userId, municipalityId, documentIds }) {
  const { rows } = await client.query(
    `SELECT r.id, r.tutor_id, r.municipality_id, r.request_type, r.animals, r.animal_id,
      (d.document - 'dataUrl' - 'data_url' - 'previewUrl' - 'preview_url' - 'url' - 'content') AS document
     FROM requests r CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.documents, '[]'::jsonb))
       WITH ORDINALITY AS d(document, ordinality)
     WHERE r.tutor_id = $1 AND r.municipality_id = $2 AND d.document->>'documentId' = ANY($3::text[])
       AND r.request_type IS DISTINCT FROM $4
     ORDER BY r.created_at DESC, r.id, d.ordinality LIMIT 80`, [userId, municipalityId, documentIds, RequestKind.COMPLAINT],
  );
  return rows;
}

export async function readDocumentSource(client, { userId, municipalityId, sourceRequestId, attachmentId, lock = false }) {
  if (typeof sourceRequestId !== "string" || typeof attachmentId !== "string" || attachmentId.length > 120) throw documentError("Referência de documento inválida.");
  const { rows } = await client.query(
    `SELECT r.id, r.tutor_id, r.municipality_id, r.request_type, r.animals, r.animal_id, d.document
     FROM requests r CROSS JOIN LATERAL jsonb_array_elements(COALESCE(r.documents, '[]'::jsonb)) AS d(document)
     WHERE r.id::text = $1 AND r.tutor_id = $2 AND r.municipality_id = $3 AND (d.document->>'attachmentId') = $4
     ${lock ? "FOR SHARE OF r" : ""}`, [sourceRequestId, userId, municipalityId, attachmentId],
  );
  if (rows.length !== 1 || isRetiredRequest(rows[0])) throw documentError("Documento indisponível para este acesso.", 404);
  return rows[0];
}
