import { useRef, useState } from "react";
import { DocumentReviewStatus, MAX_REQUEST_DOCUMENTS, MAX_REQUEST_JSON_BYTES } from "../../../shared/document-reuse-contract.js";
import { downloadProcessFile, prepareProcessDocumentPreview } from "./process-document-preview";
import type { AnyRecord } from "../../types";
import { readFileAsDataUrl } from "../../utils";
import { buildDocumentReviewDecision } from "../registered-animals/document-review-decisions";
import type { AttachmentReviewDraft, ReviewStatus } from "../registered-animals/document-review-decisions";
import type { AttachmentRow } from "./attachment-rows";
import type { ProcessActionResult } from "./process-types";

type UpdateDocuments = (request: AnyRecord, patch: AnyRecord, note: string) => Promise<ProcessActionResult>;

// What the attachments tab does with a document: open it, download it, approve it, send it back for correction, attach evidence.
export function useAttachmentActions(request: AnyRecord, municipality: AnyRecord | null, updateDocuments?: UpdateDocuments) {
  const [preview, setPreview] = useState<AnyRecord | null>(null);
  const [busyId, setBusyId] = useState("");
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [error, setError] = useState("");
  const [decisions, setDecisions] = useState<Record<string, AttachmentReviewDraft>>({});
  const active = useRef(false);

  async function run<T>(id: string, task: () => Promise<T>) {
    if (active.current || uploadingEvidence) return;
    active.current = true;
    setBusyId(id);
    setError("");
    try { return await task(); } finally { active.current = false; setBusyId(""); }
  }

  const open = (row: AttachmentRow) => run(row.id, async () => {
    try {
      setPreview(await prepareProcessDocumentPreview(row, request, municipality));
    } catch {
      setPreview({ documentName: "Prévia indisponível", fileName: row.title || "documento", fileType: "", dataUrl: "" });
    }
  });

  const save = (row: AttachmentRow) => run(row.id, async () => {
    try {
      const prepared = await prepareProcessDocumentPreview(row, request, municipality);
      if (!prepared?.dataUrl) throw new Error("Documento indisponível.");
      downloadProcessFile(prepared.dataUrl, prepared.fileName || row.fileName || "documento");
    } catch {
      setError("Não foi possível baixar o documento agora. Tente novamente.");
    }
  });

  async function saveDocuments(patch: AnyRecord, note: string, fallback: string) {
    const result = await updateDocuments?.(request, patch, note);
    if (result?.ok === true) return true;
    setError(result?.message || fallback);
    return false;
  }

  function markDecision(id: string, decision: ReviewStatus) {
    setDecisions((current) => {
      const { [id]: previous, ...rest } = current;
      return previous?.decision === decision ? rest : { ...rest, [id]: { decision, note: "" } };
    });
  }

  function changeDecisionNote(id: string, note: string) {
    setDecisions((current) => current[id] ? { ...current, [id]: { ...current[id], note } } : current);
  }

  function submitReviews(rows: AttachmentRow[], decisionFor: (id: string) => AttachmentReviewDraft) {
    return run("review", async () => {
      try {
        const documentReviews = rows.map((row) => {
          const { decision, note } = decisionFor(row.id);
          return buildDocumentReviewDecision(row.document?.attachmentId, decision, note);
        });
        const saved = await saveDocuments({ documentReviews }, "", "Não foi possível salvar a análise de documentos.");
        if (saved) setDecisions((current) => {
          const remaining = { ...current };
          for (const row of rows) delete remaining[row.id];
          return remaining;
        });
        return saved;
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Não foi possível salvar a análise de documentos.");
        return false;
      }
    });
  }

  const saveReviews = (rows: AttachmentRow[]) => submitReviews(rows, (id) => decisions[id]);
  const approve = (row: AttachmentRow) => submitReviews([row], () => ({ decision: DocumentReviewStatus.APPROVED, note: "" }));

  async function attachEvidence(files: File[]) {
    if (active.current || uploadingEvidence) return;
    if (files.length + (request.documents?.length || 0) > MAX_REQUEST_DOCUMENTS
      || files.reduce((bytes, file) => bytes + Math.ceil(file.size / 3) * 4, 0) >= MAX_REQUEST_JSON_BYTES) {
      setError("Os arquivos ultrapassam o limite de anexos do processo.");
      return;
    }
    setUploadingEvidence(true);
    setError("");
    try {
      const evidence = await Promise.all(files.map(async (file) => ({ documentId: `evidencia-${crypto.randomUUID()}`,
        fileName: file.name, fileType: file.type, dataUrl: await readFileAsDataUrl(file) })));
      await saveDocuments({ documentEvidence: evidence }, `Documentos complementares anexados: ${files.map((file) => file.name).join(", ")}`,
        "Não foi possível anexar os arquivos. Tente novamente.");
    } catch {
      setError("Não foi possível ler os arquivos escolhidos.");
    } finally {
      setUploadingEvidence(false);
    }
  }

  return { preview, closePreview: () => setPreview(null), busyId, uploadingEvidence, error, open, save,
    decisions, markDecision, changeDecisionNote, saveReviews, approve, attachEvidence };
}
