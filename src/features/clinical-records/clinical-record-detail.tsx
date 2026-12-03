import { useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import type { AnyRecord } from "../../types";
import { formatDateTime } from "../../utils";
import { downloadAnimalHistoryPdf } from "../municipal-documents/animal-history-pdf";
import { AnimalHistoryEvents, AnimalHistoryIdentity } from "../animal-services/animal-history-content";
import { medicationDetails } from "../animal-services/animal-history";
import type { AnimalHistoryDocument } from "../animal-services/animal-service-types";
import { useAnimalHistory } from "../animal-services/use-animal-history";
import { ClinicalVisitForm } from "./clinical-visit-form";

export function ClinicalRecordDetail({ animalId, municipalityId, municipality, professionalRegistry, onBack }: {
  animalId: string; municipalityId: string; municipality: AnyRecord | null; professionalRegistry?: string; onBack: () => void;
}) {
  const state = useAnimalHistory(animalId, municipalityId);
  const [writing, setWriting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const record = state.record;

  async function exportRecord() {
    if (!record || exporting) return;
    setExporting(true);
    setError("");
    try {
      await downloadAnimalHistoryPdf(record, municipality, municipalityId, true);
    } catch (failure) {
      setError(apiErrorMessage(failure, "Não foi possível gerar o PDF."));
    } finally { setExporting(false); }
  }

  async function download(document: AnimalHistoryDocument) {
    setError("");
    try {
      const blob = await api.getAnimalHistoryDocument(animalId, document.requestId, document.id, municipalityId);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = document.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { setError(apiErrorMessage(failure, "Documento indisponível.")); }
  }

  return <section className="tw:grid tw:min-w-0 tw:gap-4">
    <Button variant="outline" className="tw:justify-self-start" onClick={onBack}>Voltar à lista</Button>
    {state.loading && <p role="status">Carregando prontuário...</p>}
    {state.error && <Card className="tw:grid tw:gap-2 tw:p-4">
      <p role="alert" className="form-error">{state.error}</p>
      <Button onClick={state.retry}>Tentar novamente</Button>
    </Card>}
    {record && <>
      <AnimalHistoryIdentity record={record} action={<div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button variant="outline" disabled={exporting} onClick={() => void exportRecord()}>{exporting ? "Gerando PDF..." : "Baixar prontuário"}</Button>
        {record.canWrite && professionalRegistry && !writing && <Button onClick={() => setWriting(true)}>Registrar atendimento</Button>}
      </div>} />
      {record.canWrite && !professionalRegistry && <p className="helper-text">Cadastre seu CRMV para registrar atendimentos.</p>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {writing && <ClinicalVisitForm animalId={animalId} municipalityId={municipalityId}
        onCancel={() => setWriting(false)} onSaved={() => { setWriting(false); state.retry(); }} />}
      <Card className="tw:grid tw:gap-3 tw:p-4">
        <h4>Tutores</h4>
        {[record.tutor, ...record.formerTutors].filter(Boolean).map((tutor) => <div key={tutor.id}>
          <strong>{tutor.name || "Tutor sem identificação"}</strong>
          <p>{[tutor.active ? "Atual" : "Anterior", tutor.phone, tutor.email, tutor.address].filter(Boolean).join(" · ")}</p>
        </div>)}
        {!record.tutor && !record.formerTutors.length && <p>Sem tutor informado.</p>}
      </Card>
      <Card className="tw:grid tw:gap-3 tw:p-4">
        <h4>Procedimentos</h4>
        {!record.procedures.length && <p>Nenhum procedimento encontrado.</p>}
        {record.procedures.map((procedure, index) => <p key={index}>
          {[procedure.name, procedure.status, procedure.protocol && "#" + procedure.protocol].filter(Boolean).join(" · ")}
        </p>)}
        <h4>Medicamentos</h4>
        {!record.medications?.length && <p>Nenhum medicamento registrado.</p>}
        {record.medications?.map((medication) => <div key={medication.id}>
          <strong>{medication.name}</strong>
          <p>{[
            ...medicationDetails(medication),
            medication.occurredAt && formatDateTime(medication.occurredAt),
          ].filter(Boolean).join(" · ")}</p>
        </div>)}
        <h4>Receitas</h4>
        {!record.receipts.length && <p>Nenhuma receita emitida.</p>}
        {record.receipts.map((receipt, index) => <div key={index}>
          <strong>{[receipt.number, receipt.professionalName, receipt.professionalRegistry, receipt.issuedAt && formatDateTime(receipt.issuedAt),
            receipt.archived && "Arquivada"].filter(Boolean).join(" · ")}</strong>
          <p className="tw:whitespace-pre-wrap">{receipt.text}</p>
        </div>)}
        <h4>Documentos</h4>
        {!record.documents.length && <p>Nenhum documento disponível.</p>}
        {record.documents.map((document) => <Button key={document.requestId + "/" + document.id} variant="outline" onClick={() => void download(document)}>
          {document.name} {document.protocol && "· #" + document.protocol}
        </Button>)}
      </Card>
      <AnimalHistoryEvents {...state} history={record.history} nextCursor={record.nextCursor} />
    </>}
  </section>;
}
