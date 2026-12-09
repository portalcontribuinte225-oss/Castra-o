import assert from "node:assert/strict";
import test from "node:test";
import { pool } from "../src/db/index.js";
import { validateRequestDocumentWithAi } from "../src/services/documents/ai-document-validation.js";
import { DocumentReviewStatus } from "../../shared/document-reuse-contract.js";

const municipalityId = "11111111-1111-4111-8111-111111111111";
const document = { id: "proof", name: "Comprovante", analysisRules: { expectedDocument: "CR" } };
const input = {
  municipalityId,
  documentId: document.id,
  requestTypeIds: ["visit"],
  file: { name: "comprovante.pdf", dataUrl: `data:application/pdf;base64,${Buffer.from("%PDF-1.4").toString("base64")}` },
};

function setup(t, { active, definition = document, providerResponse }) {
  let providerCalls = 0;
  let usageUpdates = 0;
  t.mock.method(pool, "query", async (sql, values) => {
    if (sql.includes("FROM municipalities")) {
      assert.equal(values[0], municipalityId);
      return { rows: [
        { key: "castragestao:request-types", value: [{ id: "visit", documents: [{ id: document.id }] }] },
        { key: "castragestao:document-types", value: [definition] },
      ] };
    }
    if (sql.includes("SELECT value FROM config")) {
      assert.deepEqual(values, ["ai", municipalityId]);
      return { rows: [{ value: { active, provider: "OpenAI", model: "stored-model", apiKey: "test-key" } }] };
    }
    assert.match(sql, /UPDATE config/);
    assert.deepEqual(values, [municipalityId]);
    usageUpdates++;
    return { rows: [] };
  });
  t.mock.method(globalThis, "fetch", async (_url, { body }) => {
    assert.ok(providerResponse, "Only enabled analysis should call the provider");
    providerCalls++;
    const request = JSON.parse(body);
    assert.equal(request.model, "stored-model");
    const prompt = request.input.flatMap(({ content }) => content).find(({ type }) => type === "input_text");
    assert.match(prompt.text, /Sigla do documento: CR/);
    return providerResponse();
  });
  return () => ({ providerCalls, usageUpdates });
}

test("a municipality with document analysis turned off keeps the attachment for manual review", async (t) => {
  const counts = setup(t, { active: false });
  const result = await validateRequestDocumentWithAi(input);
  assert.equal(result.status, DocumentReviewStatus.ATTACHED);
  assert.deepEqual(counts(), { providerCalls: 0, usageUpdates: 0 });
});

test("an enabled municipality uses the stored model and document definition", async (t) => {
  const counts = setup(t, {
    active: true,
    providerResponse: () => Response.json({ output_text: JSON.stringify({ status: "approved", confidence: 0.99 }) }),
  });
  const result = await validateRequestDocumentWithAi(input);
  assert.equal(result.status, DocumentReviewStatus.APPROVED);
  assert.equal(result.model, "stored-model");
  assert.deepEqual(counts(), { providerCalls: 1, usageUpdates: 1 });
});

test("analysis failures return a generic message and do not count as completed analysis", async (t) => {
  const counts = setup(t, {
    active: true,
    providerResponse: () => Response.json({ error: { message: "Provider diagnostic" } }, { status: 503 }),
  });
  await assert.rejects(validateRequestDocumentWithAi(input), {
    status: 502, message: "Não foi possível validar o documento com IA.",
  });
  assert.deepEqual(counts(), { providerCalls: 1, usageUpdates: 0 });
});

test("an attachment without AI in its stored criteria keeps the manual review path", async (t) => {
  const counts = setup(t, { active: true, definition: { ...document, analysisRules: { useAi: false } } });
  assert.equal((await validateRequestDocumentWithAi(input)).status, DocumentReviewStatus.ATTACHED);
  assert.deepEqual(counts(), { providerCalls: 0, usageUpdates: 0 });
});
