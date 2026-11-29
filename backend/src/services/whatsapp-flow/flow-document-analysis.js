import { resolveAiSettings, validateDocumentWithAi } from "../documents/ai-document-validation.js";
import { DocumentReviewStatus } from "../../../../shared/document-reuse-contract.js";
import { FlowDeadline } from "./flow-contract.js";

const forTheTeam = (message) => ({ status: DocumentReviewStatus.ATTACHED, message, confidence: 0 });

// The analysis the site asks for each document, within the Flow's deadline: the municipality's AI when it is on and the document uses
// it; slow, failing or off, the file goes to the team's review, as on the site.
export async function analyseFlowDocument({ definition, upload, municipalityId }) {
  if (definition.analysisRules?.useAi === false) return forTheTeam("Arquivo anexado para conferência manual conforme critérios configurados.");
  try {
    const settings = await resolveAiSettings({}, municipalityId);
    if (!settings.active) return forTheTeam("Arquivo anexado para conferência manual conforme critérios configurados.");
    return await validateDocumentWithAi({
      document: definition,
      file: { name: upload.fileName, type: upload.fileType, size: upload.fileSize, dataUrl: upload.dataUrl },
      municipalityId,
      signal: AbortSignal.timeout(FlowDeadline.AI_MS),
    });
  } catch {
    return forTheTeam("Arquivo anexado para conferência manual.");
  }
}
