import { DOCUMENT_TYPES_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY } from "../../../shared/config-keys.js";
import { normalizeDocumentReusePolicy, validateDocumentReusePolicy } from "../../../shared/document-reuse-contract.js";

export function validateDocumentPolicies(key, value) {
  if (![DOCUMENT_TYPES_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY].includes(key)) return null;
  if (!Array.isArray(value)) return "A configuração deve conter uma lista.";
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return "Tipo inválido.";
    if (key === REQUEST_TYPES_CONFIG_KEY && item.documents !== undefined && !Array.isArray(item.documents)) return "Os documentos do pedido devem conter uma lista.";
    const documents = key === DOCUMENT_TYPES_CONFIG_KEY ? [item] : item.documents || [];
    for (const document of documents) {
      const error = validateDocumentReusePolicy(document);
      if (error) return error;
    }
  }
  return null;
}

export function normalizeDocumentPolicies(key, value) {
  if (!Array.isArray(value)) return value;
  if (key === DOCUMENT_TYPES_CONFIG_KEY) return value.map((item) => ({ ...item, ...normalizeDocumentReusePolicy(item) }));
  if (key === REQUEST_TYPES_CONFIG_KEY) return value.map((item) => ({ ...item,
    ...(Array.isArray(item.documents) ? { documents: item.documents.map((document) => ({ ...document, ...normalizeDocumentReusePolicy(document) })) } : {}) }));
  return value;
}
