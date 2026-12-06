import { useId, useRef, useState } from "react";
import { Check, Download, Eye, FileText, Paperclip } from "lucide-react";
import { COMPLEMENTARY_DOCUMENT_NAME, DocumentReviewStatus, MAX_DOCUMENT_REVIEW_NOTE, isComplementaryDocument } from "../../../shared/document-reuse-contract.js";
import { AiAnalysisDetails } from "../document-analysis/ai-analysis-details";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import type { AttachmentReviewDraft, ReviewStatus } from "../registered-animals/document-review-decisions";
import type { AttachmentRow } from "./attachment-rows";
import {
  attachmentDescription, attachmentStateClasses, attachmentStateLabels, canReviewAttachment, isBlockingAttachment,
  AttachmentKind, AttachmentState,
} from "./attachment-rows";

const STYLED_ROW_STATES = new Set([AttachmentState.APPROVED, AttachmentState.REJECTED, AttachmentState.MISSING]);

interface AttachmentsTabProps {
  rows: AttachmentRow[];
  reviewRequired: boolean;
  canReview: boolean;
  hasAssignedUser: boolean;
  canAttach: boolean;
  busy: boolean;
  uploadingEvidence: boolean;
  error: string;
  onPreview: (row: AttachmentRow, trigger: HTMLButtonElement) => void;
  onDownload: (row: AttachmentRow) => void;
  onApprove?: (row: AttachmentRow) => void;
  decisions: Record<string, AttachmentReviewDraft>;
  onDecision: (id: string, decision: ReviewStatus) => void;
  onDecisionNote: (id: string, note: string) => void;
  onSaveReviews: (rows: AttachmentRow[]) => void;
  onEvidence: (files: File[]) => void;
}

export function AttachmentsTab({ rows, reviewRequired, canReview, hasAssignedUser, canAttach, busy, uploadingEvidence, error,
  decisions, onPreview, onDownload, onApprove, onDecision, onDecisionNote, onSaveReviews, onEvidence }: AttachmentsTabProps) {
  const blocking = rows.filter(isBlockingAttachment);
  const assignmentNoteId = useId();
  const reviewable = reviewRequired && canReview ? rows.filter(canReviewAttachment) : [];
  const marked = reviewable.filter((row) => Boolean(decisions[row.id]));
  const incomplete = marked.some((row) => {
    const { decision, note } = decisions[row.id];
    return decision === DocumentReviewStatus.REJECTED ? !note.trim() : !hasAssignedUser;
  });
  const showAssignmentNote = !hasAssignedUser && reviewable.length > 0;
  const evidenceInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const requestDocument = rows.find((row) => row.kind === AttachmentKind.REQUEST_DOCUMENT);
  const complementary = rows.filter(({ document }) => isComplementaryDocument(document));
  const regular = rows.filter((row) => row !== requestDocument && !complementary.includes(row));

  function rowView(row: AttachmentRow, isComplementary = false) {
    const state = !reviewRequired && row.state === AttachmentState.PENDING ? AttachmentState.INFO : row.state;
    const stateClass = attachmentStateClasses[state];
    const rowStateClass = STYLED_ROW_STATES.has(state) ? ` process-attachment-row--${stateClass}` : "";
    const pendingReview = reviewable.includes(row);
    const draft = decisions[row.id];
    return (
      <Card as="article" key={`${row.kind}-${row.id}`} className={`process-attachment-row${rowStateClass}`}>
        <div className="process-attachment-main">
          <span className="process-attachment-icon-box">{isComplementary ? <Paperclip size={15} /> : <FileText size={15} />}</span>
          <div className="process-attachment-info">
            <div className="process-attachment-heading">
              <strong>{isComplementary ? row.fileName : row.title}</strong>
              {!isComplementary && <span className={`attachment-status attachment-status--${stateClass}`}>{attachmentStateLabels[state]}</span>}
            </div>
            <p className="attachment-ai-message">{isComplementary ? COMPLEMENTARY_DOCUMENT_NAME : attachmentDescription(row)}</p>
            {!!row.document?.provider && !row.document.error && (
              <div className="attachment-ai-details">
                <AiAnalysisDetails criteriaResults={row.document.criteriaResults} />
              </div>
            )}
          </div>
        </div>
        <div className="process-attachment-actions">
          {row.available && <div className="process-attachment-file-actions" aria-label={`Arquivo de ${row.title}`}>
            <Button variant="icon" aria-label={`Visualizar ${row.fileName || row.title}`} title="Visualizar" disabled={busy}
              onClick={(event) => onPreview(row, event.currentTarget)}><Eye size={16} aria-hidden="true" /></Button>
            <Button variant="icon" aria-label={`Baixar ${row.fileName || row.title}`} title="Baixar" disabled={busy}
              onClick={() => onDownload(row)}><Download size={16} aria-hidden="true" /></Button>
          </div>}
          {pendingReview && <div className="prm-review-columns">
            {onApprove ? <Button variant="icon" data-tone="positive" title="Deferir" aria-label={`Deferir ${row.title}`}
              aria-describedby={showAssignmentNote ? assignmentNoteId : undefined} disabled={busy || !hasAssignedUser}
              onClick={() => onApprove(row)}><Check size={18} aria-hidden="true" /></Button> : <label className="prm-review-choice" data-tone="positive">
              <input type="checkbox" aria-label={`Deferir ${row.title}`} checked={draft?.decision === DocumentReviewStatus.APPROVED}
                aria-describedby={showAssignmentNote ? assignmentNoteId : undefined} disabled={busy || !hasAssignedUser}
                onChange={() => onDecision(row.id, DocumentReviewStatus.APPROVED)} />
            </label>}
            <label className="prm-review-choice" data-tone="negative">
              <input type="checkbox" aria-label={`Indeferir ${row.title}`} checked={draft?.decision === DocumentReviewStatus.REJECTED}
                disabled={busy} onChange={() => onDecision(row.id, DocumentReviewStatus.REJECTED)} />
            </label>
          </div>}
        </div>
        {pendingReview && draft?.decision === DocumentReviewStatus.REJECTED && <label className="prm-field prm-review-note">
          <span>Justificativa do indeferimento</span>
          <textarea data-ui-input="" className="tw:focus:outline-hidden" aria-label={`Justificativa de ${row.title}`} required
            value={draft.note} maxLength={MAX_DOCUMENT_REVIEW_NOTE} disabled={busy} rows={2}
            onChange={(event) => onDecisionNote(row.id, event.target.value)} />
        </label>}
      </Card>
    );
  }

  return (
    <div className="prm-attachments">
      {error && <p className="form-error-msg" role="alert">{error}</p>}
      {!onApprove && <h3 className="prm-section-title">Conferência de documentos</h3>}
      {showAssignmentNote && <p className="prm-muted-note" id={assignmentNoteId}>Atribua um usuário ao processo antes de deferir documentos.</p>}
      <div className="process-attachments-list">
        {requestDocument && rowView(requestDocument)}
        {reviewable.length > 0 && (
          <div className="prm-review-columns prm-review-headings" aria-hidden="true">
            <span data-tone="positive">DEFERIR</span>
            <span data-tone="negative">INDEFERIR</span>
          </div>
        )}
        {regular.map((row) => rowView(row))}
      </div>
      {blocking.length > 0 && <p className="prm-documents-warning"><strong>Pendência documental.</strong> A confirmação de agendamentos fica disponível após o deferimento de: {blocking.map((row) => row.title).join(", ")}.</p>}
      {(onApprove ? marked.length > 0 : reviewable.length > 0) && <div className="tw:mt-3 tw:flex tw:justify-end">
        <Button disabled={busy || !marked.length || incomplete} onClick={() => onSaveReviews(marked)}>{onApprove ? "Confirmar indeferimento" : "Salvar"}</Button>
      </div>}
      {(canAttach || complementary.length > 0) && <div className="process-attachments-list prm-complementary">
        {complementary.map((row) => rowView(row, true))}
        {canAttach && <>
          <input ref={evidenceInput} type="file" hidden multiple accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={(event) => {
            const files = Array.from(event.target.files || []);
            event.target.value = "";
            if (files.length) onEvidence(files);
          }} />
          <Card as="button" aria-label="Adicionar documentos complementares" aria-busy={uploadingEvidence || undefined}
            className="prm-evidence-drop" data-dragging={dragging} disabled={busy} onClick={() => evidenceInput.current?.click()}
            onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              if (!busy && event.dataTransfer.files.length) onEvidence(Array.from(event.dataTransfer.files));
            }}>
            <span className="process-attachment-icon-box"><Paperclip size={16} aria-hidden="true" /></span>
            <strong>{uploadingEvidence ? "Anexando..." : "Documentos complementares"}</strong>
          </Card>
        </>}
      </div>}
    </div>
  );
}
