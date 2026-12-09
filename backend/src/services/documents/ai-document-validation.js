import { DocumentReviewStatus } from "../../../../shared/document-reuse-contract.js";
import { MAX_REQUEST_ANIMALS, MAX_REQUEST_TYPES_PER_ANIMAL } from "../../../../shared/request-types-contract.js";
import { incrementAiUsage, readConfigValue } from "../../repositories/config-values.js";
import { loadRequestSettings } from "../../repositories/request-settings.js";
import { decryptSecret } from "../config-secret-cipher.js";
import { httpError } from "../http-error.js";
import { normalizeDocumentPayload, validateWithProvider } from "./ai-document-providers.js";
import { decodeDocumentContent } from "./document-content.js";
import { requestDocumentDefinitions } from "./document-policy.js";

const AI_TIMEOUT_MS = 15_000;
const AI_UNAVAILABLE = "Não foi possível validar o documento com IA.";

export async function validateRequestDocumentWithAi({ documentId, requestTypeIds, file, municipalityId }) {
  if (typeof documentId !== "string" || !documentId || !Array.isArray(requestTypeIds)
    || !requestTypeIds.length || requestTypeIds.length > MAX_REQUEST_ANIMALS * MAX_REQUEST_TYPES_PER_ANIMAL
    || requestTypeIds.some((id) => typeof id !== "string" || !id)) {
    throw httpError(400, "Informe o documento e os procedimentos da solicitação.");
  }
  const settings = await loadRequestSettings(municipalityId);
  const requestTypes = settings.requestTypes.filter((type) => type && type.active !== false);
  const document = requestDocumentDefinitions({ ...settings, requestTypes }, { animals: [{ requestTypeIds }] })
    .find((definition) => definition.id === documentId);
  if (!document) throw httpError(400, "Documento indisponível para os procedimentos informados.");
  return validateDocumentWithAi({ document, file, municipalityId });
}

export async function validateDocumentWithAi({ document, file, municipalityId, signal }) {
  const settings = document.analysisRules?.useAi === false ? null : await resolveAiSettings(municipalityId);
  if (!settings?.active) {
    return { status: DocumentReviewStatus.ATTACHED, message: "Arquivo anexado para conferência manual conforme critérios configurados.", confidence: 0 };
  }
  const { provider, apiKey, model } = settings;
  if (!apiKey || !model) throw httpError(503, AI_UNAVAILABLE);
  const content = decodeDocumentContent(file, document);
  let result;
  try {
    result = await validateWithProvider(provider, {
      apiKey, model, document: normalizeDocumentPayload(document),
      file: { name: typeof file.name === "string" ? file.name : "documento", type: content.contentType, dataUrl: content.dataUrl },
      signal: signal ?? AbortSignal.timeout(AI_TIMEOUT_MS),
    });
  } catch {
    console.warn("[ai] Falha na análise documental.", { provider });
    throw httpError(502, AI_UNAVAILABLE);
  }
  await recordAiUsage(municipalityId);
  return { ...result, model };
}

async function resolveAiSettings(municipalityId) {
  const stored = await readConfigValue("ai", municipalityId);
  const savedSettings = stored && typeof stored === "object" ? stored : {};
  const provider = ["OpenAI", "Anthropic", "Gemini"].includes(savedSettings.provider) ? savedSettings.provider : "OpenAI";
  return {
    active: savedSettings.active === true,
    provider,
    apiKey: savedSettings.active === true ? decryptSecret(savedSettings.apiKey).trim() : "",
    model: String(savedSettings.model || "").trim(),
  };
}

async function recordAiUsage(municipalityId) {
  try {
    await incrementAiUsage(municipalityId);
  } catch {
    console.warn("[ai] Falha ao registrar uso.", { municipalityId });
  }
}

// 1x1 PNG transparente — usado apenas para o teste de chave (payload mínimo, sem depender de arquivo real).
const TEST_KEY_IMAGE_DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

/**
 * Faz uma chamada mínima ao provedor para confirmar que a chave/modelo são aceitos.
 * Reaproveita os mesmos adapters de validação de documento, com um documento
 * de teste trivial (menor custo possível) em vez do arquivo real do usuário.
 */
export async function testProviderKey(provider, { apiKey, model }) {
  if (!apiKey) throw Object.assign(new Error(`Informe a chave API para ${provider}.`), { status: 400 });
  if (!model) throw Object.assign(new Error(`Informe o modelo para ${provider}.`), { status: 400 });

  const testDocument = normalizeDocumentPayload({
    id: "test-key",
    name: "Teste de chave",
    analysisRules: { requiredCriteria: [], rejectionCriteria: [] },
  });
  const testFile = { name: "teste.png", type: "image/png", dataUrl: TEST_KEY_IMAGE_DATA_URL };

  try {
    await validateWithProvider(provider, { apiKey, model, document: testDocument, file: testFile });
    return { valid: true };
  } catch (err) {
    const error = [401, 403].includes(err?.status)
      ? "O provedor recusou a chave informada."
      : "Não foi possível validar a chave com o provedor selecionado.";
    return { valid: false, error };
  }
}
