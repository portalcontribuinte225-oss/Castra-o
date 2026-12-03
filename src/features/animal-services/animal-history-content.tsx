import type { ReactNode } from "react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { InfoTile } from "../../components/ui";
import { formatDateTime } from "../../utils";
import { statusLabels } from "../../domain";
import { AnimalHistoryIcon } from "./animal-history-icon";
import { animalHistoryTitle, animalHistoryTone, animalScheduleLabel, clinicalVisitLines } from "./animal-history";
import type { AnimalHistory, AnimalHistoryItem } from "./animal-service-types";

export function AnimalHistoryIdentity({ record, action }: { record: AnimalHistory; action?: ReactNode }) {
  const { animal, tutor, nextSchedule, latestProcedure } = record;
  return <Card as="section" tone="page" className="tw:grid tw:gap-4 tw:p-4">
    <header className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
      <div><h3>{animal.name || "Animal sem nome"}</h3>
        <p>{[animal.species, animal.sex, animal.size].filter(Boolean).join(" · ")}</p>
      </div>
      {action}
    </header>
    <div className="tw:grid tw:grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] tw:gap-3">
      <InfoTile label="Microchip" value={animal.confirmedMicrochip || (animal.declaredMicrochip
        ? animal.declaredMicrochip + " · Declarado" : animal.microchip || "Microchip não informado")} />
      <InfoTile label="Tutor atual" value={tutor?.name || "Sem tutor informado"} />
      <InfoTile label="Próxima agenda" value={animalScheduleLabel(nextSchedule) || "Sem agenda"} />
      <InfoTile label="Último procedimento" value={latestProcedure?.name || "Não informado"} />
    </div>
  </Card>;
}

export function AnimalHistoryEvents({ history, nextCursor, loadingMore, loadMore, pageError }: {
  history: AnimalHistoryItem[];
  nextCursor: string | null;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  pageError: string;
}) {
  return <section className="animal-history">
    <div className="animal-history-heading"><h4>Histórico do animal</h4></div>
    {history.length === 0 && <p className="helper-text">Nenhum evento registrado para este animal.</p>}
    {history.map((item) => <article className={"animal-history-item " + animalHistoryTone(item)} key={item.id}>
      <div className="animal-history-marker"><AnimalHistoryIcon item={item} /></div>
      <div className="animal-history-content">
        <div className="animal-history-topline"><span>{item.occurred_at ? formatDateTime(item.occurred_at) : "Sem data"}</span></div>
        <strong>{animalHistoryTitle(item)}</strong>
        {(item.protocol || item.status || item.author || item.notes) && <p>{[
          item.protocol ? "#" + item.protocol : "", item.status ? statusLabels[item.status] || item.status : "", item.author, item.notes,
        ].filter(Boolean).join(" · ")}</p>}
        {item.clinical && clinicalVisitLines(item.clinical).map((line, i) => <p key={i}>{line}</p>)}
      </div>
    </article>)}
    {pageError && <p role="alert" className="form-error">{pageError}</p>}
    {nextCursor && <Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()}>
      {loadingMore ? "Carregando..." : "Ver mais eventos"}
    </Button>}
  </section>;
}
