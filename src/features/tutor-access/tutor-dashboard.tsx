import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { AnyRecord } from "../../types";
import { normalizeRequest, requestResultLabel, requestTypeLabel } from "../../domain";
import { InfoTile, StatusBadge } from "../../components/ui";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { createRequestDocumentDataUrl } from "../municipal-documents/request-document-pdf";
import { loadMunicipalityRecord } from "../municipal-documents/document-municipality";
import { formatDateTime, maskCpf } from "../../utils";
import { isProcedureRequest, RequestStatus } from "../../../shared/request-contract.js";
import { RequestRequirementDownload } from "../request-requester/request-requirement-download";
import { resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { issuedPrescriptions } from "../process-report/process-report";
import { TutorRequestDocuments } from "./tutor-request-documents";

export function TutorDashboard({ requests, currentUser, replaceDocument }: AnyRecord) {
  const safeRequests = useMemo(() => (Array.isArray(requests) ? requests : []).map(normalizeRequest), [requests]);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const detailsRequest = safeRequests.find((request) => request.id === detailsId);

  return (
    <>
      <Card as="section" className="tw:grid tw:gap-4 tw:p-5">
        <h2 className="tw:m-0 tw:text-xl">Minhas solicitações</h2>
        <div className="tw:grid tw:gap-3">
          {safeRequests.map((request) => (
            <Card as="article" key={request.id} className="tw:grid tw:items-center tw:gap-3 tw:p-4 tw:min-[721px]:grid-cols-[minmax(0,1fr)_auto_auto]">
              <div className="tw:grid tw:min-w-0 tw:gap-1 tw:[overflow-wrap:anywhere]">
                <strong>#{request.protocol}</strong>
                <span>{request.animals.map((animal) => animal.name).join(", ") || "Animal não informado"}</span>
                <small>{requestTypeLabel(request)}</small>
              </div>
              <div className="tw:grid tw:justify-items-start tw:gap-1">
                <StatusBadge status={request.status} label={requestResultLabel(request)} className="card-status-plain" />
                <span className="tw:text-sm tw:text-ui-muted">{request.appointment || request.preferredSchedule || request.createdAt}</span>
              </div>
              <Button variant="outline" className="tw:justify-self-start" onClick={() => setDetailsId(request.id)}>
                Detalhes
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </Card>
          ))}
        </div>
      </Card>
      {detailsRequest && (() => {
        const req = detailsRequest;
        const animal = req.animals?.[0] || {};
        const wf: AnyRecord = req.workflowData || req.workflow_data || {};
        const animalBreed = animal.breedType === "Definida" ? (animal.breedDescription || "Definida") : (animal.breedType || "—");
        const microchip = animal.microchip || req.animalMicrochip || "—";
        const performed = wf.performedProcedures || req.performedProcedures || "";
        const prescriptions = issuedPrescriptions(resolveRequestProcedures(req), { completedOnly: true });
        const rejected = req.status === RequestStatus.REJECTED;
        const outcomeReason = rejected ? req.rejectionReason : wf.cancelReason || "";
        return (
          <div className="modal-backdrop" data-managed-dialog="">
            <div className="public-request-details-modal request-details" role="dialog" aria-modal="true" aria-label={`Solicitação · #${req.protocol}`}>
              <div className="request-details-header">
                <div className="request-details-title">
                  <span className="request-details-eyebrow">Solicitação · #{req.protocol}</span>
                  <h2>{animal.name || "Animal não informado"}</h2>
                  <StatusBadge status={req.status} label={requestResultLabel(req)} />
                </div>
                <CloseButton onClick={() => setDetailsId(null)} aria-label="Fechar detalhes da solicitação" />
              </div>

              <div className="request-details-body">
                {isProcedureRequest(req.request_type || req.type) && <RequestRequirementDownload key={req.id} protocol={req.protocol}
                  createRequirement={async () => createRequestDocumentDataUrl(req, await loadMunicipalityRecord(currentUser.municipalityId || ""))} />}
                <div className="request-details-section">
                  <span className="request-details-section-label">Animal</span>
                  <div className="request-details-grid">
                    <InfoTile label="Nome" value={animal.name || "—"} />
                    <InfoTile label="Espécie" value={animal.species || "—"} />
                    <InfoTile label="Sexo" value={animal.sex || "—"} />
                    <InfoTile label="Raça" value={animalBreed} />
                    <InfoTile label="Microchip" value={microchip} />
                    <InfoTile label="Nascimento / Idade" value={animal.birthDate || animal.age || "—"} />
                    <InfoTile label="Peso" value={animal.weight ? `${animal.weight} kg` : "—"} />
                    <InfoTile label="Vermifugado" value={animal.dewormed || "—"} />
                    <InfoTile label="Vacinado" value={animal.vaccinated || "—"} />
                  </div>
                </div>

                <div className="request-details-section">
                  <span className="request-details-section-label">Tutor</span>
                  <div className="request-details-grid">
                    <InfoTile label="Nome" value={req.tutor || currentUser?.name || "—"} />
                    <InfoTile label="CPF" value={maskCpf(req.cpf || currentUser?.cpf || "")} />
                    <InfoTile label="Telefone" value={req.phone || "—"} />
                    <InfoTile label="Endereço" value={[req.address, req.neighborhood, req.city, req.state].filter(Boolean).join(", ") || "—"} />
                  </div>
                </div>

                <div className="request-details-section">
                  <span className="request-details-section-label">Solicitação</span>
                  <div className="request-details-grid">
                    <InfoTile label="Protocolo" value={`#${req.protocol}`} />
                    <InfoTile label="Tipo" value={requestTypeLabel(req)} />
                    <InfoTile label="Aberta em" value={req.createdAt ? formatDateTime(req.createdAt) : "—"} />
                    <InfoTile label="Agendamento" value={req.appointment || req.preferredSchedule || "Sem agenda"} />
                    {req.scheduleLocationName && <InfoTile label="Local" value={req.scheduleLocationName} />}
                  </div>
                </div>

                <TutorRequestDocuments key={req.id} requestId={req.id} documents={req.documents}
                  canReplace={req.status === RequestStatus.NEW || req.status === RequestStatus.SCHEDULED}
                  onReplaced={(attachmentId, result) => replaceDocument(req.id, attachmentId, result)} />

                {(performed || prescriptions.length > 0 || outcomeReason) && (
                  <div className="request-details-section">
                    <span className="request-details-section-label">Atendimento</span>
                    <div className="request-details-grid">
                      {performed && <InfoTile label="Procedimento realizado" value={performed} />}
                      {wf.attendanceMicrochip && <InfoTile label="Microchip aplicado" value={wf.attendanceMicrochip} />}
                      {prescriptions.map(({ id, subtitle, prescription }) => (
                        <InfoTile key={id} label={`Receita · ${subtitle}`} value={prescription.text} />
                      ))}
                      {outcomeReason && <InfoTile label={rejected ? "Motivo do indeferimento" : "Motivo do cancelamento"} value={outcomeReason} />}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
