import { Router } from "express";
import { optionalAuth } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { isUuid } from "../repositories/request-tracking.js";
import { validateRequestDocumentWithAi } from "../services/documents/ai-document-validation.js";

const router = Router();

router.post("/validate", optionalAuth, async (req, res) => {
  try {
    const { documentId, requestTypeIds, file } = req.body || {};
    const municipalityId = pickMunicipalityId(req);
    if (!isUuid(municipalityId)) {
      return res.status(400).json({ error: "Selecione um município válido para análise documental." });
    }
    res.json(await validateRequestDocumentWithAi({ documentId, requestTypeIds, file, municipalityId }));
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ error: error.message });
    const status = error.status === 503 ? 503 : error.status === 502 ? 502 : 500;
    if (status === 500) console.error("[ai] Falha ao preparar a análise documental.");
    res.status(status).json({ error: "Não foi possível validar o documento com IA." });
  }
});

export default router;
