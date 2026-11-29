import { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { getItemMunicipalityId, initialAiSettings, normalizeDocumentType } from "../../domain";
import type { AnyRecord } from "../../types";
import { getDataUrlMimeType, readFileAsDataUrl } from "../../utils";
import { DocumentReviewStatus } from "../../../shared/document-reuse-contract.js";
import { removeReusedDocument } from "../registered-animals/document-selection";
import type { RegisteredRequestContext, ReusableDocumentCandidate } from "../registered-animals/registered-animal-types";
import { pickReusableDocuments } from "../registered-animals/registered-request-data";
import { mergeProcedureDocuments } from "../request-procedures/request-procedures";

interface AttachmentOptions {
  requestTypes: AnyRecord[];
  documentTypes: AnyRecord[];
  registeredContext?: RegisteredRequestContext | null;
  contextLoading: boolean;
  aiSettings: AnyRecord;
  municipalityId: string;
  onPhotoError: (message: string) => void;
}

export function useProcedureRequestAttachments({
  requestTypes, documentTypes, registeredContext, contextLoading, aiSettings, municipalityId, onPhotoError,
}: AttachmentOptions) {
  const [accepted, setAccepted] = useState(false);
  const [documentUploads, setDocumentUploads] = useState<AnyRecord>({});
  const currentUploads = useRef(new Map<string, symbol>()).current;
  const [animalPhotoLoading, setAnimalPhotoLoading] = useState(false);
  useEffect(() => () => currentUploads.clear(), [currentUploads]);
  const [reusedDocuments, setReusedDocuments] = useState<Record<string, ReusableDocumentCandidate>>({});
  const [reusedPreview, setReusedPreview] = useState<ReusableDocumentCandidate | null>(null);
  const [previewDocument, setPreviewDocument] = useState<AnyRecord | null>(null);
  const [declarationOpen, setDeclarationOpen] = useState(false);

  useEffect(() => {
    setReusedDocuments(registeredContext && !contextLoading ? pickReusableDocuments(registeredContext.documents) : {});
    setReusedPreview(null);
  }, [registeredContext?.documents, contextLoading]);

  const selectedTypeDocuments = mergeProcedureDocuments(requestTypes.map((type) => (type.documents || [])
    .map((document) => resolveConfiguredDocument(document, documentTypes))
    .map(normalizeDocumentType)
    .filter((document) => document.active !== false)));
  const acceptableUploadStatuses = [DocumentReviewStatus.APPROVED, DocumentReviewStatus.ATTACHED];
  const requiredDocsApproved = selectedTypeDocuments
    .filter((document) => document.required)
    .every((document) => Boolean(reusedDocuments[document.id]?.eligible) || acceptableUploadStatuses.includes(documentUploads[document.id]?.status));
  const hasUploadNeedingReplacement = Object.values(documentUploads)
    .some((upload: AnyRecord) => upload?.status === "attached" && upload?.aiVerdict === "rejected");
  // The staff's documents are optional, but one still being analysed or refused cannot be sent: it would be left out without a word.
  const hasUnsendableDocument = selectedTypeDocuments.some((document) => documentUploads[document.id] && !acceptableUploadStatuses.includes(documentUploads[document.id].status));
  // What goes with the request: the documents the types ask for that were accepted, and the animal's photo.
  const uploadedDocumentsToSend = [
    ...selectedTypeDocuments.map((document) => documentUploads[document.id]).filter((upload) => upload && acceptableUploadStatuses.includes(upload.status)),
    ...(documentUploads.animal_photo ? [documentUploads.animal_photo] : []),
  ];

  function startUpload(documentId: string) {
    const upload = Symbol();
    currentUploads.set(documentId, upload);
    return () => currentUploads.get(documentId) === upload;
  }

  function saveUpload(documentId: string, upload: AnyRecord) {
    setDocumentUploads((current) => ({ ...current, [documentId]: upload }));
  }

  async function handleDocumentFile(document: AnyRecord, file?: File) {
    if (!file) return;
    const documentId = document.id;
    const isCurrentUpload = startUpload(documentId);
    const upload = {
      documentId,
      documentName: document.name,
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
    };
    setReusedDocuments((current) => removeReusedDocument(current, documentId));
    saveUpload(documentId, { ...upload, status: "checking", message: "Lendo arquivo..." });

    try {
      const normalizedDocument = normalizeDocumentType(document);
      const documentUsesAi = normalizedDocument.analysisRules?.useAi !== false;
      const shouldAnalyzeWithAi = aiSettings.active && documentUsesAi;
      const dataUrl = await readFileAsDataUrl(file);
      if (!isCurrentUpload()) return;
      saveUpload(documentId, {
        ...upload,
        dataUrl,
        status: "checking",
        message: shouldAnalyzeWithAi ? "Analisando documento e critérios cadastrados..." : "Arquivo anexado...",
      });
      const result = await validateDocumentWithAI(normalizedDocument, file, aiSettings, dataUrl, municipalityId);
      if (isCurrentUpload()) saveUpload(documentId, { ...upload, dataUrl, ...result });
    } catch {
      if (!isCurrentUpload()) return;
      saveUpload(documentId, {
        ...upload,
        status: DocumentReviewStatus.REJECTED,
        message: "Não foi possível ler este arquivo. Selecione-o novamente.",
      });
    }
  }

  async function handleAnimalPhotoFile(file?: File) {
    if (!file) return;
    setReusedDocuments((current) => removeReusedDocument(current, "animal_photo"));
    removeDocumentFile("animal_photo");
    const isCurrentPhoto = startUpload("animal_photo");
    setAnimalPhotoLoading(true);
    onPhotoError("");
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (!isCurrentPhoto()) return;
      saveUpload("animal_photo", {
        documentId: "animal_photo",
        documentName: "Foto de registro animal",
        fileName: file.name || `foto-animal-${Date.now()}.jpg`,
        fileType: file.type || getDataUrlMimeType(dataUrl) || "image/jpeg",
        fileSize: file.size || 0,
        status: DocumentReviewStatus.ATTACHED,
        message: "Foto opcional anexada ao cadastro do animal.",
        dataUrl,
      });
    } catch {
      if (isCurrentPhoto()) onPhotoError("Não foi possível anexar a foto do animal. Selecione o arquivo novamente ou envie sem a foto opcional.");
    } finally {
      if (isCurrentPhoto()) setAnimalPhotoLoading(false);
    }
  }

  function removeDocumentFile(documentId: string) {
    currentUploads.delete(documentId);
    if (documentId === "animal_photo") setAnimalPhotoLoading(false);
    setDocumentUploads((current) => {
      const next = { ...current };
      delete next[documentId];
      return next;
    });
  }

  function resetForProcedureChange() {
    currentUploads.clear();
    setAnimalPhotoLoading(false);
    setReusedDocuments({});
    setDocumentUploads({});
    setAccepted(false);
  }

  function selectReusableDocument(documentId: string, candidate: ReusableDocumentCandidate) {
    removeDocumentFile(documentId);
    setReusedDocuments((current) => ({ ...current, [documentId]: candidate }));
  }

  function removeReusableDocument(documentId: string) {
    setReusedDocuments((current) => removeReusedDocument(current, documentId));
  }

  return {
    accepted, setAccepted, animalPhotoLoading, documentUploads, reusedDocuments,
    previewDocument, setPreviewDocument, declarationOpen, setDeclarationOpen, reusedPreview, setReusedPreview,
    selectedTypeDocuments, requiredDocsApproved, hasUploadNeedingReplacement, hasUnsendableDocument, uploadedDocumentsToSend,
    handleDocumentFile, handleAnimalPhotoFile, removeDocumentFile, selectReusableDocument, removeReusableDocument, resetForProcedureChange,
  };
}

function resolveConfiguredDocument(document: AnyRecord = {}, documentTypes: AnyRecord[] = []): AnyRecord {
  const documentMunicipalityId = getItemMunicipalityId(document);
  const configured = (Array.isArray(documentTypes) ? documentTypes : []).find((item) => (
    item.id === document.id
    && (!documentMunicipalityId || getItemMunicipalityId(item) === documentMunicipalityId)
  ));
  return configured ? { ...document, ...configured } : document;
}

async function validateDocumentWithAI(document: AnyRecord, file: File, aiSettings: AnyRecord = initialAiSettings, dataUrl = "", municipalityId = ""): Promise<AnyRecord> {
  const localResult = await validateDocumentLocally(document, file);
  if (localResult.status === "rejected" || !aiSettings?.active || document.analysisRules?.useAi === false) return localResult;

  try {
    return await api.validateDocument({
      document: {
        id: document.id,
        name: document.name,
        analysisRules: document.analysisRules,
      },
      file: {
        name: file.name,
        type: file.type,
        size: file.size,
        dataUrl,
      },
      aiSettings: {
        active: Boolean(aiSettings.active),
        provider: aiSettings.provider,
        model: aiSettings.model,
      },
      municipalityId,
    });
  } catch (err) {
    console.error("Erro ao validar documento com IA externa:", err);
    return {
      status: "attached",
      message: "Arquivo anexado para conferência manual.",
      confidence: null,
      provider: aiSettings.provider || "IA externa",
      error: true,
    };
  }
}

function validateDocumentLocally(document: AnyRecord, file: File): Promise<AnyRecord> {
  return new Promise((resolve) => {
    const safeDocument = normalizeDocumentType(document);
    const maxBytes = safeDocument.maxSizeMb * 1024 * 1024;

    if (!safeDocument.accept.includes(file.type)) {
      resolve({
        status: "rejected",
        message: "Recusado: tipo de arquivo diferente do solicitado.",
        confidence: 0.28,
      });
      return;
    }

    if (file.size > maxBytes) {
      resolve({
        status: "rejected",
        message: `Recusado: arquivo maior que ${safeDocument.maxSizeMb}MB.`,
        confidence: 0.35,
      });
      return;
    }

    resolve({
      status: "attached",
      message: "Arquivo anexado para conferência manual conforme critérios configurados.",
      confidence: 0,
    });
  });
}
