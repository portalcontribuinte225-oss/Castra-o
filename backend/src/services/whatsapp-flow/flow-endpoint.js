import { pool } from "../../db/index.js";
import { appendRequestHistory } from "../../repositories/request-history.js";
import { notifyRequestRegistered } from "../notify-request-registered.js";
import { lookupCep } from "../cep-lookup.js";
import { createRequest } from "../request-creation.js";
import { getAvailability } from "../schedule/schedule-booking.js";
import { loadFlowCatalog } from "./flow-catalog.js";
import { FLOW_SLOW_RESPONSE_MS, FlowDeadline, FlowHttpStatus, FlowRefusal } from "./flow-contract.js";
import { decryptFlowRequest, encryptFlowResponse, readFlowCredentials, verifyFlowSignature } from "./flow-crypto.js";
import { analyseFlowDocument } from "./flow-document-analysis.js";
import { handleFlowPayload } from "./flow-handler.js";

export function defaultFlowDependencies() {
  return {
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
    logger: console,
  };
}

// The data endpoint of the WhatsApp Flow (Data API 3.0): checks the Meta's signature on the raw body, opens the request, answers it and
// closes the answer. Every refusal and every late answer leaves its reason in the log; nothing about the person goes there.
export function createFlowEndpoint(overrides = {}, env = process.env) {
  const deps = { ...defaultFlowDependencies(), ...overrides };
  const { logger } = deps;
  const refuse = (res, reason, status) => {
    logger.warn("[whatsapp-flow] Requisição recusada", { reason, status });
    return res.status(status).end();
  };
  return async (req, res) => {
    const startedAt = Date.now();
    const credentials = readFlowCredentials(env);
    if (!credentials.appSecret || !credentials.privateKey) {
      logger.error("[whatsapp-flow] O App Secret ou a chave privada do Flow não estão disponíveis no servidor.");
      return res.status(500).end();
    }
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!verifyFlowSignature(raw, req.get("x-hub-signature-256"), credentials.appSecret)) {
      return refuse(res, FlowRefusal.SIGNATURE_INVALID, FlowHttpStatus.INVALID_SIGNATURE);
    }
    let opened;
    try {
      opened = decryptFlowRequest(JSON.parse(raw.toString("utf8")), credentials);
    } catch {
      return refuse(res, FlowRefusal.DECRYPTION_FAILED, FlowHttpStatus.DECRYPTION_FAILED);
    }
    try {
      const response = await handleFlowPayload(opened.payload, deps);
      const elapsedMs = Date.now() - startedAt;
      if (elapsedMs > FLOW_SLOW_RESPONSE_MS) logger.warn("[whatsapp-flow] Resposta lenta", { reason: FlowRefusal.SLOW_RESPONSE, elapsedMs });
      res.set("Cache-Control", "no-store").type("text/plain").send(encryptFlowResponse(response, opened));
    } catch (error) {
      if (error.status === FlowHttpStatus.INVALID_TOKEN) return refuse(res, error.reason || FlowRefusal.TOKEN_UNKNOWN, FlowHttpStatus.INVALID_TOKEN);
      logger.error("[whatsapp-flow] Falha ao responder o Flow:", error.status ? error.message : "erro inesperado");
      res.status(500).end();
    }
  };
}

