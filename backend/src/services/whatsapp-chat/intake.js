import { RequestOrigin } from "../../../../shared/request-contract.js";
import { tutorshipRequiresTutor } from "../../../../shared/request-tutorship-contract.js";
import { validateTutorName } from "../../../../shared/tutor-identity-contract.js";
import { assertActiveMunicipality } from "../../repositories/municipality-identity.js";
import { requestDocumentDefinitions } from "../documents/document-policy.js";
import { readStartSettings } from "../whatsapp-start/start-settings.js";
import { httpError } from "../http-error.js";
import { chatConfigured, chatPhone } from "./scope.js";

export function receptionDocuments(settings, animals) {
  const names = requestDocumentDefinitions(settings, { animals })
    .filter(item => item.active && item.required).map(item => item.name || "Documento");
  const documents = new Map();
  for (const name of ["Documento pessoal com foto", "Comprovante de residência", ...names]) {
    const label = String(name).trim();
    const key = label.toLowerCase();
    if (key === "cpf" || key === "cpf do tutor") continue;
    documents.set(["documento pessoal", "documento de identidade"].includes(key) ? "documento pessoal com foto" : key, label);
  }
  return [...documents.values()];
}

// Only the chat dispatcher can supply this argument. Never read it from the request body.
export async function validateIntake(client, { intake, settings, origin, user, municipalityId, body }) {
  const { slug } = await assertActiveMunicipality(municipalityId, client);
  const { wabaId, start, phoneNumberId } = settings.whatsapp;
  const phone = chatPhone(intake.from);
  if (user || origin !== RequestOrigin.WHATSAPP || !chatConfigured({ slug, wabaId, start: readStartSettings(start) })
      || !phone || !phoneNumberId || String(phoneNumberId) !== intake.to || intake.acknowledged !== true) {
    throw httpError(403, "Cadastro indisponível. Envie MENU para recomeçar.");
  }
  const needsCpf = tutorshipRequiresTutor(body.workflowData?.tutorship);
  if (body.cpf || body.tutor_cpf || body.documents?.length || body.reusedDocuments?.length || body.declarationAccepted !== true
      || body.animals?.length !== 1 || body.animals[0].requestTypeIds?.length !== 1
      || (needsCpf && (validateTutorName(body.tutor) || body.phone !== phone))
      || (body.phone && body.phone !== phone)) throw httpError(400, "Confira os dados do pedido.");
  const documents = receptionDocuments(settings, body.animals);
  if (JSON.stringify(documents) !== JSON.stringify(intake.documents)) throw httpError(400, "Os documentos mudaram. Confira de novo.");
  return { municipalityId, needsCpf, documents, acknowledgedAt: new Date().toISOString() };
}
