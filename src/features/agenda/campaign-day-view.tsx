import { useState } from "react";
import { Button } from "../../components/button";
import { DataGrid } from "../../components/data-grid";
import { fieldControlStyle } from "../../components/input";
import type { AnyRecord } from "../../types";
import { ProcedureAction } from "../../../shared/request-procedure-contract.js";
import { ScheduleKind, scheduleDate, scheduleLocationAddress, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import type { buildScheduleOccurrences } from "../../../shared/schedule-contract.js";
import { agendaDayCapacity } from "./agenda-data";
import type { OpenAgendaProcess } from "./agenda-data";
import { campaignDayRows } from "./campaign-day-data";
import type { CampaignDayRow } from "./campaign-day-data";
import { downloadCampaignPresence } from "./campaign-presence-pdf";

type Occurrence = ReturnType<typeof buildScheduleOccurrences>[number];

export function CampaignDayView({ today, days, rules, occurrences, requests, requestTypes, municipalities, onOpen, onAction }: {
  today: string; days: AnyRecord[]; rules: AnyRecord[]; occurrences: Occurrence[]; requests: AnyRecord[]; requestTypes: AnyRecord[];
  municipalities: AnyRecord[]; onOpen: OpenAgendaProcess; onAction?: (id: string, action: AnyRecord, municipalityId: string) => Promise<AnyRecord>;
}) {
  const stops = occurrences.filter(({ kind }) => kind === ScheduleKind.CAMPAIGN);
  const [stopKey, setStopKey] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const stop = stops.find(({ occurrenceKey }) => occurrenceKey === stopKey);
  const date = scheduleDate(stop?.date);
  const rows = stop ? campaignDayRows(stop, requests, requestTypes) : [];
  const capacity = stop && agendaDayCapacity(days, rules, requests, { from: date, to: date }, today).get(date)?.find(({ occurrenceKey }) => occurrenceKey === stop.occurrenceKey);
  const checked = rows.filter(({ key }) => selected.includes(key));

  async function applyBatch(confirm: boolean) {
    if (busy || !onAction) return;
    const eligible = checked.filter((row) => confirm ? row.canConfirm : date === today && row.canArrive);
    const tasks = confirm ? [...new Map(eligible.map((row) => [row.request.id, row])).values()] : eligible;
    const updated = new Map<string, AnyRecord>();
    const failures: string[] = [];
    setBusy(true);
    setFeedback("");
    try {
      for (const row of tasks) {
        const request = updated.get(row.request.id) || row.request;
        const action = confirm ? { action: ProcedureAction.CONFIRM_SCHEDULE }
          : { action: ProcedureAction.REGISTER_ARRIVAL, data: { animalIndex: row.animalIndex, slotKey: row.slotKey } };
        try {
          const saved = await onAction(request.id, { ...action, expectedUpdatedAt: request.updated_at || request.updatedAt || "" }, stop.municipalityId);
          updated.set(request.id, saved);
        } catch (error) {
          failures.push(`#${request.protocol} ${error.message || "Falha ao atualizar."}`);
        }
      }
      setFeedback(`${tasks.length - failures.length} operação(ões) concluída(s). ${failures.join(" · ")}`.trim());
      setSelected([]);
    } finally { setBusy(false); }
  }

  async function print() {
    if (!stop || busy) return;
    setBusy(true);
    setFeedback("");
    try { await downloadCampaignPresence(rows, stop, municipalities.find(({ id }) => id === stop.municipalityId)); }
    catch { setFeedback("Não foi possível gerar a lista de presença."); }
    finally { setBusy(false); }
  }

  function toggle(row: CampaignDayRow) {
    setSelected((current) => current.includes(row.key) ? current.filter((key) => key !== row.key) : [...current, row.key]);
  }

  return <section className="tw:grid tw:min-w-0 tw:gap-3" aria-label="Dia do Buscão">
    <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
      <label className="tw:grid tw:min-w-52 tw:gap-1 tw:text-sm"><span>Parada do Buscão</span>
        <select className={fieldControlStyle} value={stopKey} disabled={busy} onChange={(event) => { setStopKey(event.target.value); setSelected([]); setFeedback(""); }}>
          <option value="">Escolha uma parada</option>
          {stops.map((day) => <option key={day.occurrenceKey} value={day.occurrenceKey}>{day.date} · {day.locationName}</option>)}
        </select>
      </label>
      {stop && <div className="tw:ml-auto tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:self-end">
        {onAction && <>
          <Button variant="outline" disabled={busy || date < today || !checked.some(({ canConfirm }) => canConfirm)} onClick={() => void applyBatch(true)}>Confirmar agenda</Button>
          <Button variant="outline" disabled={busy || date !== today || !checked.some(({ canArrive }) => canArrive)} onClick={() => void applyBatch(false)}>Marcar chegada</Button>
        </>}
        <Button variant="outline" disabled={busy} onClick={() => void print()}>Baixar lista de presença</Button>
      </div>}
    </div>
    {!stops.length && <p role="status">Nenhuma parada cadastrada.</p>}
    {feedback && <p role="status">{feedback}</p>}
    {stop && <>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2 tw:text-sm">
        <strong>{stop.date} · {stop.locationName}</strong>
        {scheduleLocationAddress(stop) && <span>{scheduleLocationAddress(stop)}</span>}
        <span>{stop.vacancies - (capacity?.remaining ?? stop.vacancies)} de {stop.vacancies} vagas ocupadas</span>
      </div>
      {stop.slots.map((slot) => {
        const entries = rows.filter(({ time }) => time === slot.time);
        const available = capacity?.slots.find(({ time }) => time === slot.time)?.remaining ?? slot.vacancies;
        return <section className="tw:grid tw:min-w-0 tw:gap-2" key={slot.time}>
          <h3 className="tw:m-0 tw:text-sm">{scheduleSlotLabel(slot)} · {slot.vacancies - available} de {slot.vacancies} vagas ocupadas</h3>
          {entries.length === 0 ? <p className="tw:m-0 tw:text-sm tw:text-ui-muted">Nenhum animal inscrito nesta faixa.</p> :
            <DataGrid label={`Atendimentos das ${slot.time}`} columns={[...(onAction ? ["Selecionar"] : []), "Protocolo", "Tutor", "Telefone", "Animal", "Procedimentos", "Documentos", "Peso (kg)", "Agenda"]}><tbody>
              {entries.map((row) => <tr key={row.key}>
                {onAction && <td><input type="checkbox" aria-label={`Selecionar ${row.animal} do protocolo ${row.request.protocol}`} checked={selected.includes(row.key)}
                  disabled={busy || (!row.canConfirm && !(date === today && row.canArrive))} onChange={() => toggle(row)} /></td>}
                <td><button type="button" className="data-grid-link" onClick={(event) => onOpen(row.request, event.currentTarget)}>#{row.request.protocol}</button></td>
                <td>{row.request.tutor || "—"}</td><td>{row.request.phone || row.request.tutor_phone || "—"}</td><td>{row.animal}</td>
                <td>{row.procedures}</td><td>{row.documentStatus}</td><td>{row.weight || "—"}</td><td>{row.arrived ? "Chegada registrada" : row.status}</td>
              </tr>)}
            </tbody></DataGrid>}
        </section>;
      })}
    </>}
  </section>;
}
