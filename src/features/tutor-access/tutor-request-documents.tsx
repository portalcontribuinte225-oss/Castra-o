import { useState } from "react";
import { isComplaintPhotoId } from "../../../shared/complaint-photo-contract.js";
import { DocumentReviewStatus } from "../../../shared/document-reuse-contract.js";
import type { DocumentReplacementResult } from "../../api";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import { ProcessDialog } from "../process-modal/process-dialog";
import { useDocumentReplacement } from "./use-document-replacement";

const documentLabels = {
  [DocumentReviewStatus.ATTACHED]: "Pendente de análise",
  [DocumentReviewStatus.APPROVED]: "Aprovado",
  [DocumentReviewStatus.REJECTED]: "Precisa de correção",
};

function DocumentReplacementDialog({ requestId, document, onClose, onSaved }: {
  requestId: string; document: AnyRecord; onClose: () => void; onSaved: (result: DocumentReplacementResult) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const { busy, error, send, clearError } = useDocumentReplacement(requestId, document.attachmentId);
  return <ProcessDialog title="Enviar documento corrigido" busy={busy} onClose={onClose}
    actions={<Button disabled={busy || !file} onClick={async () => {
      if (!file) return;
      const result = await send(file);
      if (result) onSaved(result);
    }}>{busy ? "Enviando..." : "Enviar"}</Button>}>
    <p className="prm-dialog-description"><strong>{document.documentName || "Documento"}</strong></p>
    {document.review?.note && <p className="prm-dialog-description">{document.review.note}</p>}
    <label className="prm-field">
      <span>Arquivo corrigido</span>
      <input type="file" accept="application/pdf,image/jpeg,image/png,image/gif,image/webp" disabled={busy} onChange={(event) => {
        setFile(event.target.files?.[0] || null);
        clearError();
      }} />
    </label>
    {error && <p className="form-error-msg" role="alert">{error}</p>}
  </ProcessDialog>;
}

export function TutorRequestDocuments({ requestId, documents, canReplace, onReplaced }: {
  requestId: string; documents: AnyRecord[]; canReplace: boolean; onReplaced: (attachmentId: string, result: DocumentReplacementResult) => void;
}) {
  const [selected, setSelected] = useState<AnyRecord | null>(null);
  const [sent, setSent] = useState(false);
  const visible = documents.filter((document) => document?.attachmentId && Object.prototype.hasOwnProperty.call(documentLabels, document.status)
    && !document.internalEvidence && !/^(evidencia-|requerimento-)/.test(document.documentId || "") && !isComplaintPhotoId(document.documentId));
  if (!visible.length) return null;
  return <div className="prontuario-section">
    <span className="prontuario-section-label">Documentos</span>
    {sent && <p className="form-success-msg" role="status">Documento enviado para análise.</p>}
    <ul className="tw:m-0 tw:grid tw:list-none tw:gap-2 tw:p-0">
      {visible.map((document) => <li key={document.attachmentId} className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <span><strong>{document.documentName || "Documento"}</strong> · {documentLabels[document.status as keyof typeof documentLabels]}</span>
        {canReplace && document.status === DocumentReviewStatus.REJECTED && <Button variant="outline"
          aria-label={`Enviar documento corrigido · ${document.documentName || "Documento"}`}
          onClick={() => { setSent(false); setSelected(document); }}>Enviar documento corrigido</Button>}
      </li>)}
    </ul>
    {selected && <DocumentReplacementDialog key={selected.attachmentId} requestId={requestId} document={selected}
      onClose={() => setSelected(null)} onSaved={(result) => {
        onReplaced(selected.attachmentId, result);
        setSelected(null);
        setSent(true);
      }} />}
  </div>;
}
