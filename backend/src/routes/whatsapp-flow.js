import express, { Router } from "express";
import { createFlowEndpoint } from "../services/whatsapp-flow/flow-endpoint.js";

// Mounted before the global JSON parser: the Meta's signature is checked on the raw body of the Flow's requests.
const router = Router();
const FLOW_REQUEST_LIMIT = "1mb";

router.post("/", express.raw({ type: () => true, limit: FLOW_REQUEST_LIMIT }), createFlowEndpoint());

export default router;
