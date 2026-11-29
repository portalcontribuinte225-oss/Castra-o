import { pool } from "../../db/index.js";
import { appendRequestHistory } from "../../repositories/request-history.js";
import { notifyRequestRegistered } from "../notify-request-registered.js";
import { lookupCep } from "../cep-lookup.js";
import { createRequest } from "../request-creation.js";
import { getAvailability } from "../schedule/schedule-booking.js";
import { loadFlowCatalog } from "./flow-catalog.js";
import { FlowDeadline, FlowHttpStatus } from "./flow-contract.js";
import { decryptFlowRequest, encryptFlowResponse, readFlowCredentials, verifyFlowSignature } from "./flow-crypto.js";
import { analyseFlowDocument } from "./flow-document-analysis.js";
import { readBuilderPreview } from "./flow-builder-preview.js";
import { handleFlowPayload } from "./flow-handler.js";

export function defaultFlowDependencies(env = process.env) {
  return {
    preview: readBuilderPreview(env),
    database: pool,
    now: () => new Date(),
    fetchImpl: globalThis.fetch,
    lookupCep: (cep) => lookupCep(cep, { timeoutMs: FlowDeadline.CEP_MS }),
    analyseDocument: analyseFlowDocument,
    loadCatalog: loadFlowCatalog,
    getAvailability,
    createRequest,
    // After the commit, as on the site: the notice never delays nor undoes the request.
    notifyRegistered: (request) => { notifyRequestRegistered(request, { appendHistory: appendRequestHistory }).catch(() => {}); },
  };
}

// The data endpoint of the WhatsApp Flow (Data API 3.0): checks the Meta's signature on the raw body, opens the request, answers it and
// closes the answer. Nothing about the person goes to the log.
export function createFlowEndpoint(overrides = {}, env = process.env) {
  const deps = { ...defaultFlowDependencies(env), ...overrides };
  return async (req, res) => {
    const credentials = readFlowCredentials(env);
    if (!credentials.appSecret || !credentials.privateKey) return res.status(500).end();
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!verifyFlowSignature(raw, req.get("x-hub-signature-256"), credentials.appSecret)) return res.status(FlowHttpStatus.INVALID_SIGNATURE).end();
    let opened;
    try {
      opened = decryptFlowRequest(JSON.parse(raw.toString("utf8")), credentials);
    } catch {
      return res.status(FlowHttpStatus.DECRYPTION_FAILED).end();
    }
    try {
      const response = await handleFlowPayload(opened.payload, deps);
      res.set("Cache-Control", "no-store").type("text/plain").send(encryptFlowResponse(response, opened));
    } catch (error) {
      if (error.status === FlowHttpStatus.INVALID_TOKEN) return res.status(FlowHttpStatus.INVALID_TOKEN).end();
      console.error("[whatsapp-flow] Falha ao responder o Flow:", error.status ? error.message : "erro inesperado");
      res.status(500).end();
    }
  };
}
