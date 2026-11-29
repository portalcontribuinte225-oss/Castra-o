import { ConfigField } from "../../components/ui";
import type { AnyRecord } from "../../types";
import { RequestType, normalizeRequestType } from "../../domain";
import { tutorFieldValues } from "../tutor-data/tutor-data";
import { TutorFields } from "../tutor-data/tutor-fields";

export function DeathAnalysisSection({ request }: { request: AnyRecord }) {
  const wf = request.workflowData || request.workflow_data || {};
  const deathDate = request.death_date || wf.death_date || "";
  const deathCause = request.death_cause || wf.death_cause || "";

  return (
    <div className="prm-section prm-section--procedure">
      <div className="prm-section-block">
        <p className="prm-section-title">Óbito do animal</p>
        <div className="prm-procedure-fields">
          <ConfigField label="Data do óbito" value={deathDate} readOnly />
          <ConfigField label="Causa mortis" value={deathCause} readOnly placeholder="Não informado" />
        </div>
      </div>
    </div>
  );
}

export function TutorTransferAnalysisSection({ request }: { request: AnyRecord }) {
  const targetTutor = tutorFieldValues({
    name: request.target_tutor_name || request.targetTutorName || "",
    cpf: request.target_tutor_cpf || request.targetTutorCpf || "",
    phone: request.target_tutor_phone || request.targetTutorPhone || "",
    email: request.target_tutor_email || request.targetTutorEmail || "",
    address: request.target_tutor_address || request.targetTutorAddress || "",
    neighborhood: request.target_tutor_neighborhood || request.targetTutorNeighborhood || "",
    city: request.target_tutor_city || request.targetTutorCity || "",
    state: request.target_tutor_state || request.targetTutorState || "",
    cep: request.target_tutor_cep || request.targetTutorCep || "",
  });

  return (
    <div className="prm-section prm-section--procedure">
      <TutorFields title="Novo tutor" values={targetTutor} />
    </div>
  );
}

const SPECIAL_REQUEST_SECTIONS: Record<string, (props: { request: AnyRecord }) => JSX.Element> = {
  [RequestType.ANIMAL_DEATH]: DeathAnalysisSection,
  [RequestType.TUTOR_TRANSFER]: TutorTransferAnalysisSection,
};

export function getSpecialRequestSection(request: AnyRecord) {
  return SPECIAL_REQUEST_SECTIONS[normalizeRequestType(request.request_type || request.type)] || null;
}

export function specialRequestConfirmLabel(request: AnyRecord) {
  const type = normalizeRequestType(request.request_type || request.type);
  if (type === RequestType.ANIMAL_DEATH) return "Confirmar óbito";
  if (type === RequestType.TUTOR_TRANSFER) return "Confirmar troca de tutor";
  return "Confirmar";
}
