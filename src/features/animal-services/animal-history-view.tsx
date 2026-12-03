import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import type { AnimalHistory } from "./animal-service-types";
import { useAnimalHistory } from "./use-animal-history";
import { AnimalHistoryEvents, AnimalHistoryIdentity } from "./animal-history-content";
import { maskFollowUpEmail, maskFollowUpPhone } from "../request-follow-up/follow-up";

export function AnimalHistoryView({ animalId, onBack, downloadRecordPdf }: {
  animalId: string;
  onBack: () => void;
  downloadRecordPdf: (record: AnimalHistory) => Promise<void>;
}) {
  const state = useAnimalHistory(animalId);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  async function download(record: AnimalHistory) {
    setDownloading(true);
    setDownloadError("");
    try {
      await downloadRecordPdf(record);
    } catch {
      setDownloadError("Não foi possível gerar o PDF do histórico.");
    } finally {
      setDownloading(false);
    }
  }

  if (state.loading) return <p role="status">Carregando histórico...</p>;
  if (!state.record || state.error) return <Card className="tw:grid tw:gap-3 tw:p-5">
    <p className="form-error" role="alert">{state.error || "Histórico indisponível."}</p>
    <div className="svc-modal-footer">
      <Button variant="outline" onClick={onBack}>Voltar aos meus animais</Button>
      <Button onClick={state.retry}>Tentar novamente</Button>
    </div>
  </Card>;

  const record = state.record;
  return <section className="tw:grid tw:min-w-0 tw:gap-3.5">
    <AnimalHistoryIdentity record={record} action={
      <Button variant="outline" disabled={downloading} onClick={() => void download(record)}>
        <Download size={16} aria-hidden="true" /> {downloading ? "Gerando PDF..." : "Baixar histórico"}
      </Button>
    } />
    {downloadError && <p className="form-error" role="alert">{downloadError}</p>}
    {record.tutor && <Card className="tw:grid tw:gap-1 tw:p-4">
      <h4>Contato do tutor</h4>
      {record.tutor.cpfEnding && <p>{"***.***.***-" + record.tutor.cpfEnding}</p>}
      <p>{[maskFollowUpPhone(record.tutor.phone || ""), maskFollowUpEmail(record.tutor.email || "")].filter(Boolean).join(" · ") || "Não informado"}</p>
      {[record.tutor.address, record.tutor.neighborhood, record.tutor.city, record.tutor.state].some(Boolean) &&
        <p>{[record.tutor.address, record.tutor.neighborhood, record.tutor.city, record.tutor.state].filter(Boolean).join(", ")}</p>}
    </Card>}
    <AnimalHistoryEvents {...state} history={record.history} nextCursor={record.nextCursor} />
    <div className="svc-modal-footer"><Button variant="outline" onClick={onBack}>Voltar aos meus animais</Button></div>
  </section>;
}
