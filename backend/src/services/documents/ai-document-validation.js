import { pool } from "../../db/index.js";
import { decryptSecret } from "../config-secret-cipher.js";
import { normalizeDocumentPayload, safeErrorMessage, validateWithProvider } from "./ai-document-providers.js";

const fail = (message) => Object.assign(new Error(message), { status: 400 });

// Analyses one document with the municipality's own AI key: the public form asks it file by file, the WhatsApp Flow with a deadline
// (`signal`). The usage is counted only after an answer.
export async function validateDocumentWithAi({ document = {}, file = {}, aiSettings = {}, municipalityId, signal }) {
  const { provider, apiKey, model } = await resolveAiSettings(aiSettings, municipalityId);
  if (!apiKey) throw fail(`Informe a chave API para ${provider}.`);
  if (!model) throw fail(`Informe o modelo para ${provider}.`);
  if (!file.dataUrl || !file.type) throw fail("Arquivo invalido para analise.");
  const result = await validateWithProvider(provider, { apiKey, model, document: normalizeDocumentPayload(document), file, signal });
  await recordAiUsage(municipalityId);
  return { ...result, model };
}

// Cada município é um cliente isolado: nunca existe chave de plataforma
// compartilhada. Cada município só pode usar a chave que ele mesmo salvou.
export async function resolveAiSettings(requestSettings = {}, municipalityId) {
  const { rows } = await pool.query(
    "SELECT value FROM config WHERE key=$1 AND municipality_id=$2",
    ["ai", municipalityId],
  );
  const savedSettings = rows[0]?.value && typeof rows[0].value === "object" ? rows[0].value : {};
  const savedApiKey = decryptSecret(savedSettings.apiKey || "");
  const merged = { ...savedSettings, ...requestSettings };
  const provider = ["OpenAI", "Anthropic", "Gemini"].includes(merged.provider) ? merged.provider : "OpenAI";
  return {
    active: savedSettings.active === true,
    provider,
    apiKey: String(requestSettings.apiKey || savedApiKey || "").trim(),
    model: String(merged.model || "").trim(),
  };
}

/** Incrementa o contador de uso da IA do município via UPDATE atômico (sem round-trip leitura+escrita). */
async function recordAiUsage(municipalityId) {
  try {
    await pool.query(
      `UPDATE config
         SET value = jsonb_set(
               jsonb_set(value, '{callCount}', to_jsonb(COALESCE((value->>'callCount')::int, 0) + 1)),
               '{lastUsedAt}', to_jsonb(NOW()::text)
             ),
             updated_at = NOW()
       WHERE key = 'ai' AND municipality_id = $1`,
      [municipalityId],
    );
  } catch (err) {
    console.warn("[ai] Falha ao registrar uso:", err.message);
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
    return { valid: false, error: safeErrorMessage(err) || "Nao foi possivel validar a chave." };
  }
}
