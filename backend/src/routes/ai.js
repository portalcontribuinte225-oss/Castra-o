import { Router } from "express";
import { optionalAuth } from "../middleware/auth.js";
import { pickMunicipalityId } from "../tenant.js";
import { safeErrorMessage } from "../services/documents/ai-document-providers.js";
import { validateDocumentWithAi } from "../services/documents/ai-document-validation.js";

const router = Router();

router.post("/validate", optionalAuth, async (req, res) => {
  try {
    const { document = {}, file = {}, aiSettings = {} } = req.body || {};
    const municipalityId = pickMunicipalityId(req);
    if (!municipalityId) {
      return res.status(400).json({ error: "Municipio obrigatorio para validacao por IA." });
    }
    res.json(await validateDocumentWithAi({ document, file, aiSettings, municipalityId }));
  } catch (err) {
    console.error("Erro na validacao por IA:", safeErrorMessage(err));
    res.status(err.status || 502).json({ error: safeErrorMessage(err) || "Nao foi possivel validar o documento com IA." });
  }
});

export default router;
