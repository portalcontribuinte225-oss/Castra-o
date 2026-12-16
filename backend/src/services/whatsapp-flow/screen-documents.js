import { PHOTO_DEFINITION } from "../documents/document-policy.js";
import { DocumentReviewStatus, MAX_REQUEST_DOCUMENTS } from "../../../../shared/document-reuse-contract.js";
import { FlowScreen, MAX_DOCUMENT_TITLE } from "./flow-contract.js";
import { flowOptions } from "./flow-catalog.js";
import { FlowMediaIssue, flowFileAsUpload, readFlowMedia } from "./flow-media.js";
import { NEXT_BUTTON, notice, retryOptions, screen, shownText, text } from "./flow-response.js";
import { documentDefinitions, isSendable, missingRequiredDocuments, pendingDocument, procedureSignature } from "./flow-progress.js";

const FORMAT_NAMES = Object.freeze({ "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "image/gif": "GIF", "image/webp": "WEBP" });
const SERVER_MAX_MB = 12;
const REPLACE_NOTICE = "Não parece ser este documento. Envie de novo.";
const REFUSED_NOTICE = "Não atende ao que foi pedido. Envie de novo.";

const firstFile = (value) => (Array.isArray(value) && value.length ? value[0] : null);
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

function describe(definition) {
  const formats = [...new Set(definition.accept.map((type) => FORMAT_NAMES[type]).filter(Boolean))].join(", ");
  return `${definition.required ? "Obrigatório" : "Opcional"}. ${formats}, até ${Math.min(definition.maxSizeMb, SERVER_MAX_MB)} MB.`;
}

export function renderPhoto(_ctx, { message = "", button = NEXT_BUTTON } = {}) {
  return screen(FlowScreen.PHOTO, { ...notice(message), botao: button });
}

function renderDocument(ctx, definition, { message = "", error = "", button = NEXT_BUTTON } = {}) {
  const definitions = documentDefinitions(ctx.catalog, ctx.progress);
  ctx.progress.currentDocId = definition.id;
  const position = definitions.findIndex((item) => item.id === definition.id) + 1;
  return screen(FlowScreen.DOCUMENT, {
    ...notice(message), botao: button, doc_id: definition.id,
    doc_titulo: clip(`Documento ${position} de ${definitions.length}: ${definition.name || "Documento"}`, MAX_DOCUMENT_TITLE),
    doc_descricao: describe(definition), doc_erro: error, pode_pular: !definition.required,
  });
}

function statusLabel(definition, progress) {
  const upload = progress.documents?.[definition.id];
  if (isSendable(upload)) return upload.status === DocumentReviewStatus.APPROVED ? "confirmado" : "para conferência da equipe";
  return definition.required ? "falta enviar" : "opcional não enviado";
}

export function renderDocumentReview(ctx, { message = "", error = "", button = NEXT_BUTTON } = {}) {
  const { catalog, progress } = ctx;
  const definitions = documentDefinitions(catalog, progress);
  return screen(FlowScreen.DOCUMENT_REVIEW, {
    ...notice(message), botao: button,
    enviados_texto: shownText(definitions.map((definition, index) => `${index + 1}. **${definition.name || "Documento"}** · ${statusLabel(definition, progress)}`).join("\n")),
    documentos: flowOptions(definitions.map((definition) => ({ id: definition.id, title: definition.name || "Documento", description: statusLabel(definition, progress) }))),
    novo_doc_descricao: "Para trocar, escolha o documento acima e anexe o novo arquivo.",
    novo_doc_erro: error,
  });
}

// The next step after the documents answered so far: the first pending one, or the review of them all. From the photo (which leads only
// to a document or to the declaration) nothing pending goes straight to the declaration.
function nextDocumentStep(ctx, { renderDeclaration }, { fromPhoto = false } = {}) {
  const definitions = documentDefinitions(ctx.catalog, ctx.progress);
  const pending = definitions.length ? pendingDocument(definitions, ctx.progress) : null;
  if (pending) return renderDocument(ctx, pending);
  return !definitions.length || fromPhoto ? renderDeclaration(ctx) : renderDocumentReview(ctx);
}

// Reads a file of the Flow for one definition and analyses it as the site does. Answers { upload } or { notice, error, retry }.
async function receiveFile(ctx, item, definition, { analyse = true } = {}) {
  let file;
  try {
    file = ctx.deps.readChatFile ? await ctx.deps.readChatFile(item) : await readFlowMedia(item, { fetchImpl: ctx.deps.fetchImpl });
  } catch (failure) {
    if (failure.issue === FlowMediaIssue.UNAVAILABLE) return { retry: retryOptions(ctx, "media_download_failed", failure) };
    return { notice: "Não foi possível ler este arquivo. Envie de novo.", error: "Arquivo inválido" };
  }
  const { upload, error } = flowFileAsUpload(file, definition);
  if (error) return { notice: error, error: "Arquivo não aceito" };
  if (!analyse) return { upload: { ...upload, status: DocumentReviewStatus.ATTACHED, message: "Foto opcional anexada ao cadastro do animal." } };
  const result = await ctx.deps.analyseDocument({ definition, upload, municipalityId: ctx.catalog.municipalityId });
  if (result.status === DocumentReviewStatus.REJECTED) return { notice: REFUSED_NOTICE, error: "Envie outro arquivo" };
  if (result.aiVerdict === DocumentReviewStatus.REJECTED) return { notice: REPLACE_NOTICE, error: "Envie outro arquivo" };
  return { upload: { ...upload, ...result } };
}

const documentCount = (progress) => Object.keys(progress.documents || {}).length + (progress.photo ? 1 : 0);

// The animal's photo (optional); then the documents the procedures ask for, from the first one.
export async function continueFromPhoto(ctx, steps) {
  const { progress, payload } = ctx;
  const item = firstFile(payload.animal_photo);
  if (item) {
    const received = await receiveFile(ctx, item, PHOTO_DEFINITION, { analyse: false });
    if (!received.upload) return renderPhoto(ctx, received.retry ?? { message: received.notice });
    progress.photo = received.upload;
  }
  progress.documentsSignature = procedureSignature(progress.animals || []);
  progress.documents = progress.documents || {};
  progress.skipped = progress.skipped || [];
  return nextDocumentStep(ctx, steps, { fromPhoto: true });
}

async function attach(ctx, definition, item, render, { missingFile = "Anexe o arquivo deste documento." } = {}) {
  const { progress } = ctx;
  if (!item) return render({ message: missingFile, error: "Anexe o arquivo" });
  if (!progress.documents?.[definition.id] && documentCount(progress) >= MAX_REQUEST_DOCUMENTS) {
    return render({ message: `Uma solicitação aceita até ${MAX_REQUEST_DOCUMENTS} arquivos.` });
  }
  const received = await receiveFile(ctx, item, definition);
  if (!received.upload) return render(received.retry ?? { message: received.notice, error: received.error || "" });
  progress.documents = { ...(progress.documents || {}), [definition.id]: received.upload };
  progress.skipped = (progress.skipped || []).filter((id) => id !== definition.id);
  return null;
}

export async function continueDocument(ctx, steps) {
  const definition = documentDefinitions(ctx.catalog, ctx.progress).find((item) => item.id === text(ctx.payload.documentId));
  if (!definition) return nextDocumentStep(ctx, steps);
  const refused = await attach(ctx, definition, firstFile(ctx.payload.documento), (options) => renderDocument(ctx, definition, options));
  return refused || nextDocumentStep(ctx, steps);
}

export function skipDocument(ctx, steps) {
  const definition = documentDefinitions(ctx.catalog, ctx.progress).find((item) => item.id === text(ctx.payload.documentId));
  if (definition?.required) return renderDocument(ctx, definition, { message: "Este documento é obrigatório.", error: "Anexe o arquivo" });
  if (definition) ctx.progress.skipped = [...new Set([...(ctx.progress.skipped || []), definition.id])];
  return nextDocumentStep(ctx, steps);
}

export async function continueDocumentReview(ctx, { renderDeclaration }) {
  const { catalog, progress, payload } = ctx;
  const definitions = documentDefinitions(catalog, progress);
  const chosen = definitions.find((item) => item.id === text(payload.trocar_documento));
  const item = firstFile(payload.novo_documento);
  if (chosen) {
    const refused = await attach(ctx, chosen, item, (options) => renderDocumentReview(ctx, options), { missingFile: "Anexe o novo arquivo para trocar." });
    return refused || renderDocumentReview(ctx, { message: `${chosen.name || "Documento"}: arquivo recebido.` });
  }
  if (item) return renderDocumentReview(ctx, { message: "Escolha qual documento trocar." });
  const missing = missingRequiredDocuments(definitions, progress);
  if (missing.length) return renderDocumentReview(ctx, { message: `Falta enviar: ${missing.map((definition) => definition.name || "Documento").join(", ")}. Escolha o documento acima e anexe o arquivo.` });
  return renderDeclaration(ctx);
}

// Back to the documents: the one still pending, or the last one when all were answered.
export function returnToDocument(ctx) {
  const definitions = documentDefinitions(ctx.catalog, ctx.progress);
  const current = pendingDocument(definitions, ctx.progress) || definitions.find((item) => item.id === ctx.progress.currentDocId) || definitions[definitions.length - 1];
  return current ? renderDocument(ctx, current) : renderDocumentReview(ctx);
}
