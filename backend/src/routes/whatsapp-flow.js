import express, { Router } from "express";
import { auth, requireMaster } from "../middleware/auth.js";
import { createFlowEndpoint } from "../services/whatsapp-flow/flow-endpoint.js";
import { createFlowSession } from "../services/whatsapp-flow/flow-session.js";
import { isFlowId } from "../services/whatsapp-flow/flow-contract.js";
import { sendFlowForTest } from "../services/whatsapp-flow/flow-test-send.js";

// Mounted before the global JSON parser: the Meta's signature is checked on the raw body of the Flow's requests.
const router = Router();
const FLOW_REQUEST_LIMIT = "1mb";

// The platform's test of the Flow: a session (flow_token) for one phone of an active municipality, sent as a draft when asked.
router.post("/test-sessions", express.json(), auth, requireMaster, async (req, res) => {
  const { municipalityId, phone, flowId, send = false } = req.body || {};
  if (send && !isFlowId(flowId)) return res.status(400).json({ error: "Informe o ID do Flow (somente dígitos)." });
  try {
    const { token, expiresAt } = await createFlowSession({ municipalityId, phone, createdBy: req.user.id, simulated: true });
    const delivery = send ? await sendFlowForTest({ municipalityId, phone, flowId, token }) : { sent: false };
    res.set("Cache-Control", "no-store").status(201).json({ flowToken: token, expiresAt, ...delivery });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível criar a sessão do Flow." });
  }
});

router.post("/", express.raw({ type: () => true, limit: FLOW_REQUEST_LIMIT }), createFlowEndpoint());

export default router;
