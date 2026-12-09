import { api } from "../../api";
import { DEFAULT_DOCUMENT_MINIMUM_CONFIDENCE } from "../../domain";
import type { AnyRecord } from "../../types";
import { normalizeDocumentReusePolicy } from "../../../shared/document-reuse-contract.js";
import { scopeConfigItems } from "./municipality-config";

export async function saveCatalogItem(key: string, id: string, municipality: AnyRecord, item: AnyRecord, editing: boolean) {
  if (!municipality.id) throw new Error("Selecione um município para salvar esta configuração.");
  const saved = await api.saveConfigCatalogItem(key, id, municipality.id, item, editing);
  if (!Array.isArray(saved?.value)) throw new Error("Não foi possível confirmar o salvamento.");
  return {
    value: scopeConfigItems(saved.value, municipality),
    requestTypes: Array.isArray(saved.requestTypes) ? scopeConfigItems(saved.requestTypes, municipality) : undefined,
  };
}

export function requestTypeCatalogItem(values: AnyRecord, defaultDocuments: AnyRecord[]) {
  const billingAmount = values.charged ? values.billingAmount || values.fee || "" : "";
  return {
    name: values.name,
    active: values.active !== false,
    charged: Boolean(values.charged),
    fee: values.charged ? billingAmount : "Gratuito",
    billingAmount,
    billingDescription: values.charged ? values.billingDescription || "" : "",
    billingDueDate: values.charged ? values.billingDueDate || "" : "",
    overrideDailyLimit: values.overrideDailyLimit === true,
    documents: values.documents?.length ? values.documents : defaultDocuments,
    breedIds: Array.isArray(values.breedIds) ? values.breedIds : [],
  };
}

export function documentCatalogItem(values: AnyRecord, editing: boolean) {
  const percent = Number(values.minimumConfidence);
  const confidence = Number.isFinite(percent) ? Math.max(0, Math.min(1, percent / 100)) : DEFAULT_DOCUMENT_MINIMUM_CONFIDENCE;
  return {
    name: values.name,
    required: values.required !== false,
    active: values.active !== false,
    ...normalizeDocumentReusePolicy(values),
    ...(!editing && {
      accept: ["image/jpeg", "image/png", "application/pdf"],
      maxSizeMb: 5,
      createdAt: new Date().toISOString(),
    }),
    analysisRules: {
      expectedDocument: String(values.expectedDocument || "").trim().toUpperCase(),
      requiredCriteria: values.requiredCriteria,
      rejectionCriteria: values.rejectionCriteria,
      minimumConfidence: confidence,
      useAi: values.useAi !== false,
    },
  };
}
