import { useState } from "react";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { normalizeText } from "../../utils";
import { scheduleDate, scheduleLocationAddress } from "../../../shared/schedule-contract.js";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";

interface CampaignStopsProps {
  days: AvailableScheduleDay[];
  neighborhood?: string;
  minimumVacancies?: number;
  onSelect: (day: AvailableScheduleDay) => void;
}

export function CampaignStops({ days, neighborhood = "", minimumVacancies = 1, onSelect }: CampaignStopsProps) {
  const [query, setQuery] = useState("");
  const [byNeighborhood, setByNeighborhood] = useState(!neighborhood);
  const nearby = normalizeText(neighborhood);
  const available = (day: AvailableScheduleDay) => day.slots.some((slot) => slot.remaining >= minimumVacancies);
  const results = days.filter((day) => (available(day) || !day.hideSoldOut) && normalizeText(day.locationName || "").includes(normalizeText(query.trim())));
  const chronological = (a: AvailableScheduleDay, b: AvailableScheduleDay) => scheduleDate(a.date).localeCompare(scheduleDate(b.date));
  const priority = (day: AvailableScheduleDay) => nearby && normalizeText(day.locationName || "") === nearby ? 0 : 1;
  const ordered = results.sort((a, b) => priority(a) - priority(b) || chronological(a, b));
  const groups = new Map<string, AvailableScheduleDay[]>();
  for (const day of ordered) {
    const group = byNeighborhood ? day.locationName || "Bairro a confirmar" : "Próximas paradas";
    const list = groups.get(group);
    if (list) list.push(day);
    else groups.set(group, [day]);
  }
  return (
    <div className="tw:grid tw:gap-3">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <div className="tw:min-w-44 tw:flex-1"><Input type="search" placeholder="Digite seu bairro" aria-label="Buscar parada por bairro" value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        <Button variant="outline" aria-pressed={byNeighborhood} onClick={() => setByNeighborhood(true)}>Por bairro</Button>
        <Button variant="outline" aria-pressed={!byNeighborhood} onClick={() => setByNeighborhood(false)}>Próximas paradas</Button>
      </div>
      {groups.size === 0 && <p className="tw:m-0 tw:text-sm" role="status">Nenhuma parada encontrada.</p>}
      <div className="tw:grid tw:max-h-96 tw:gap-3 tw:overflow-y-auto" tabIndex={0} role="region" aria-label="Paradas do Buscão">
        {[...groups.entries()].map(([label, stops]) => <section className="tw:grid tw:gap-2" key={label}>
          <h4 className="tw:m-0 tw:text-sm tw:font-semibold">{label}</h4>
          {stops.map((day) => <div key={day.occurrenceKey} className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:border tw:border-card-border tw:bg-card-surface tw:p-3">
            <div className="tw:grid tw:min-w-0 tw:gap-1 tw:text-sm">
              <strong>{day.date}{!byNeighborhood && day.locationName ? ` · ${day.locationName}` : ""}</strong>
              {scheduleLocationAddress(day) && <span>{scheduleLocationAddress(day)}</span>}
              {day.addressUrl && <a href={day.addressUrl} target="_blank" rel="noreferrer">Ver no mapa</a>}
              <small>{available(day) ? `${day.remaining} ${day.remaining === 1 ? "vaga restante" : "vagas restantes"}` : day.remaining ? "Sem faixa com vagas suficientes" : "Esgotado"}</small>
            </div>
            {available(day) && <Button variant="outline" onClick={() => onSelect(day)}>Agendar nesta parada</Button>}
          </div>)}
        </section>)}
      </div>
    </div>
  );
}
