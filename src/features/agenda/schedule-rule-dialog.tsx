import { useState } from "react";
import type { FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { api } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { ConfigActiveToggle, ConfigField, ModalHeader } from "../../components/ui";
import type { AnyRecord } from "../../types";
import { formatCep } from "../../utils";
import { ScheduleKind, SchedulePeriod, displayScheduleDate, normalizeSlots, scheduleDate } from "../../../shared/schedule-contract.js";
import { neighborhoodNames } from "../neighborhoods/neighborhoods";
import { campaignRecurrenceDates, parseCampaignItinerary } from "./campaign-itinerary";
import { useCampaignSchedule } from "../schedule-picker/use-campaign-schedule";

type DraftSlot = { id: string; time: string; endTime: string; vacancies: string };
type Location = { locationName: string; locationAddress: string; locationCep: string; addressUrl: string };
type OccurrenceDraft = Location & { id: string; date: string; slots: DraftSlot[] | null };
const kindOptions = [
  { value: ScheduleKind.REGULAR, label: "Agenda normal" },
  { value: ScheduleKind.CAMPAIGN, label: "Buscão" },
] as const;
const weekdays = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const weekdayLabels = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function locationOf(value: AnyRecord = {}): Location {
  return { locationName: value.locationName || "", locationAddress: value.locationAddress || "",
    locationCep: formatCep(value.locationCep || ""), addressUrl: value.addressUrl || "" };
}

function draftSlot(time = "", vacancies = "", endTime = ""): DraftSlot {
  return { id: crypto.randomUUID(), time, endTime, vacancies };
}

function draftSlots(value: AnyRecord = {}): DraftSlot[] {
  const slots = normalizeSlots(value.slots, value.time, value.vacancies);
  return slots.length ? slots.map((slot) => draftSlot(slot.time, String(slot.vacancies), slot.endTime)) : [draftSlot("08:00", "10")];
}

function occurrenceDraft(value: AnyRecord = {}, id: string = crypto.randomUUID(), base: DraftSlot[] = []): OccurrenceDraft {
  const slots = value.slots ? draftSlots(value) : null;
  const same = slots && slots.length === base.length && slots.every((slot, index) =>
    slot.time === base[index].time && slot.endTime === base[index].endTime && slot.vacancies === base[index].vacancies);
  return { id, date: scheduleDate(value.date || value.start), ...locationOf(value), slots: same ? null : slots };
}

function createDraft(rule: AnyRecord, municipalityId: string) {
  const current = rule || {};
  const start = scheduleDate(current.start);
  const campaign = current.kind === ScheduleKind.CAMPAIGN;
  const slots = draftSlots(campaign && !current.slots ? current.occurrences?.[0] || current : current);
  return {
    id: current.id || crypto.randomUUID(),
    description: current.description || "Agenda padrão",
    publicName: current.publicName || "",
    hideSoldOut: current.hideSoldOut === true,
    municipalityId: current.municipalityId || municipalityId,
    active: current.active !== false,
    kind: current.kind || ScheduleKind.REGULAR,
    period: current.period || SchedulePeriod.RECURRING,
    repeatEvery: String(current.repeatEvery ?? 1),
    weekdays: Array.isArray(current.weekdays) && current.weekdays.length ? current.weekdays : [1, 2, 3, 4],
    start, end: scheduleDate(current.end) || start,
    ...locationOf(current),
    slots,
    occurrences: campaign && Array.isArray(current.occurrences) && current.occurrences.length
      ? current.occurrences.map((item, index) => occurrenceDraft(item, item.id ? String(item.id) : String(index), slots))
      : [occurrenceDraft(campaign ? current : {})],
  };
}

function totalVacancies(slots: unknown, time?: string, vacancies?: number) {
  return normalizeSlots(slots, time, vacancies).reduce((sum, slot) => sum + slot.vacancies, 0);
}

export function describeScheduleRule(rule: AnyRecord, municipalityName: string) {
  const place = municipalityName ? ` · ${municipalityName}` : "";
  if (rule.kind === ScheduleKind.CAMPAIGN) {
    const occurrences = Array.isArray(rule.occurrences) && rule.occurrences.length ? rule.occurrences : [rule];
    const count = occurrences.reduce((sum, day) => sum + totalVacancies(day.slots || rule.slots, day.time, day.vacancies), 0);
    return `${occurrences.length} ${occurrences.length === 1 ? "data" : "datas"} de mutirão · ${count} vagas totais${place}`;
  }
  const start = displayScheduleDate(rule.start);
  const end = displayScheduleDate(rule.end);
  const period = end && end !== start ? `${start} a ${end}` : start;
  return `${period} · ${totalVacancies(rule.slots, rule.time, rule.vacancies)} vagas/dia${place}`;
}

function LocationFields({ value, onChange, names }: { value: Location; onChange: (value: Partial<Location>) => void; names?: string[] }) {
  return <div className="modal-form-grid">
    {names ? <label className="field"><span>Bairro</span><select value={value.locationName} onChange={(event) => onChange({ locationName: event.target.value })}>
      <option value="">Selecione</option>
      {value.locationName && !names.includes(value.locationName) && <option value={value.locationName}>{value.locationName}</option>}
      {names.map((name) => <option key={name}>{name}</option>)}
    </select></label> : <ConfigField label="Local de atendimento" value={value.locationName} onChange={(locationName) => onChange({ locationName })} />}
    <ConfigField label="CEP" value={value.locationCep} inputMode="numeric" maxLength={9} placeholder="00000-000"
      pattern="[0-9]{5}-[0-9]{3}" onChange={(locationCep) => onChange({ locationCep: formatCep(locationCep) })} />
    <ConfigField label="Endereço do local" value={value.locationAddress} onChange={(locationAddress) => onChange({ locationAddress })} />
    <ConfigField label="Link do endereço" value={value.addressUrl} onChange={(addressUrl) => onChange({ addressUrl })} />
  </div>;
}

function SlotFields({ slots, onChange }: { slots: DraftSlot[]; onChange: (slots: DraftSlot[]) => void }) {
  function update(id: string, fields: Partial<DraftSlot>) {
    onChange(slots.map((slot) => slot.id === id ? { ...slot, ...fields } : slot));
  }
  return <Card className="agenda-slots-field">
    <div className="agenda-slots-header">
      <div><span>Faixas de horário</span><small>Total: {totalVacancies(slots)} vagas</small></div>
      <Button variant="outline" onClick={() => onChange([...slots, draftSlot()])}><Plus size={16} />Adicionar faixa</Button>
    </div>
    <div className="agenda-slots-list">
      {slots.map((slot) => <div className="agenda-slot-row" key={slot.id}>
        <ConfigField label="Hora de início" type="time" required value={slot.time} onChange={(time) => update(slot.id, { time })} />
        <ConfigField label="Hora de fim" type="time" value={slot.endTime} onChange={(endTime) => update(slot.id, { endTime })} />
        <ConfigField label="Vagas" type="number" min={1} step={1} required value={slot.vacancies} onChange={(vacancies) => update(slot.id, { vacancies })} />
        <Button className="tw:justify-self-end" variant="iconDanger" aria-label="Remover faixa" disabled={slots.length === 1}
          onClick={() => onChange(slots.filter(({ id }) => id !== slot.id))}><X size={16} /></Button>
      </div>)}
    </div>
  </Card>;
}

interface ScheduleRuleDialogProps {
  rule: AnyRecord | null;
  municipalities: AnyRecord[];
  fixedMunicipalityId: string;
  neighborhoods: AnyRecord[];
  onSaved: (result: { rule: AnyRecord; days: AnyRecord[] }) => void;
  onClose: () => void;
}

export function ScheduleRuleDialog({ rule, municipalities, fixedMunicipalityId, neighborhoods, onSaved, onClose }: ScheduleRuleDialogProps) {
  const [draft, setDraft] = useState(() => createDraft(rule, fixedMunicipalityId || municipalities[0]?.id || ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [campaignWeekday, setCampaignWeekday] = useState(5);
  const campaign = draft.kind === ScheduleKind.CAMPAIGN;
  const existingCampaign = useCampaignSchedule(campaign && rule ? draft.municipalityId : "");
  const recurring = draft.period === SchedulePeriod.RECURRING;
  const title = rule ? "Editar agenda" : "Criar agenda";
  const names = neighborhoodNames(neighborhoods, draft.municipalityId);
  const ceps = draft.occurrences.map(({ locationCep }) => locationCep).filter(Boolean);
  const repeatedCep = ceps.length !== new Set(ceps).size;
  const change = (fields: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...fields }));
  function changeOccurrence(id: string, fields: Partial<OccurrenceDraft>) {
    setDraft((current) => ({ ...current, occurrences: current.occurrences.map((item) => item.id === id ? { ...item, ...fields } : item) }));
  }

  function mergeStops(stops: (Pick<OccurrenceDraft, "date"> & Partial<Location>)[]) {
    setDraft((current) => {
      const byDate = new Map(current.occurrences.filter(({ date }) => date).map((item) => [item.date, item]));
      for (const stop of stops) byDate.set(stop.date, { ...(byDate.get(stop.date) || occurrenceDraft()), ...stop });
      return { ...current, occurrences: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)) };
    });
  }

  function generateStops() {
    setError("");
    try { mergeStops(campaignRecurrenceDates(draft.start, draft.end, campaignWeekday).map((date) => ({ date }))); }
    catch (failure) { setError(failure.message); }
  }

  async function importStops(file?: File) {
    if (!file) return;
    setError("");
    try { mergeStops(parseCampaignItinerary(await file.text(), names)); }
    catch (failure) { setError(failure.message); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const { id, description, municipalityId, active, kind, period, start, end, weekdays, repeatEvery, slots, occurrences } = draft;
      const slotPayload = ({ time, endTime, vacancies }: DraftSlot) => ({ time, endTime, vacancies });
      const fields = campaign
        ? { publicName: draft.publicName, hideSoldOut: draft.hideSoldOut, slots: slots.map(slotPayload),
          occurrences: occurrences.map(({ id, date, slots, ...location }) => ({ id, date, ...location, ...(slots && { slots: slots.map(slotPayload) }) })) }
        : { ...locationOf(draft), start, end, weekdays, repeatEvery, slots: slots.map(slotPayload) };
      onSaved(await api.saveScheduleRule({ id, description, municipalityId, active, kind, period, ...fields }, Boolean(rule)));
      onClose();
    } catch (failure) {
      setError(failure.message || "Não foi possível salvar a agenda.");
    } finally {
      setSaving(false);
    }
  }

  return <ConfigDialogBackdrop>
    <form className="config-modal agenda-config-modal config-environment-modal" onSubmit={save} role="dialog" aria-modal="true" aria-label={title} aria-busy={saving}>
      <ModalHeader title={title} onClose={saving ? undefined : onClose} />
      <Card className="agenda-modal-head">
        <div><span>{campaign ? "Buscão" : "Agenda"}</span><strong>{draft.description || "Nova agenda"}</strong></div>
        <ConfigActiveToggle checked={draft.active} onChange={(active) => change({ active })} />
      </Card>
      <div className="agenda-modal-layout">
        <Card as="section" className="agenda-modal-block">
          <div className="agenda-block-title"><div><strong>Identificação</strong><small>Nome, município e tipo de agenda.</small></div></div>
          <ConfigField label="Descrição" required value={draft.description} placeholder="Ex: Mutirão bairro Centro" onChange={(description) => change({ description })} />
          {campaign && <ConfigField label="Nome público" value={draft.publicName} placeholder="Buscão" maxLength={100} onChange={(publicName) => change({ publicName })} />}
          <div className="modal-form-grid">
            <label className="field"><span>Município</span>
              <select value={draft.municipalityId} required disabled={Boolean(rule || fixedMunicipalityId)} onChange={(event) => change({ municipalityId: event.target.value })}>
                <option value="">Selecione</option>
                {municipalities.map((town) => <option key={town.id} value={town.id}>{[town.name, town.state].filter(Boolean).join("/")}</option>)}
              </select>
            </label>
            {!campaign && <label className="field"><span>Tipo de período</span>
              <select value={draft.period} onChange={(event) => change({ period: event.target.value })}>
                <option value={SchedulePeriod.RECURRING}>Recorrência</option>
                <option value={SchedulePeriod.SINGLE_DAY}>Dia específico</option>
              </select>
            </label>}
          </div>
          <div className="tw:grid tw:grid-cols-2 tw:gap-1.5" role="group" aria-label="Tipo de agenda">
            {kindOptions.map(({ value, label }) => <Button key={value} variant="outline" aria-pressed={draft.kind === value}
              className="tw:min-w-0 tw:aria-pressed:border-ui-accent tw:aria-pressed:bg-ui-accent-soft tw:aria-pressed:text-ui-accent-strong"
              onClick={() => change({ kind: value })}>{label}</Button>)}
          </div>
        </Card>
        {campaign ? <Card as="section" className="agenda-modal-block agenda-campaign-block">
          <div className="agenda-block-title">
            <div><strong>Itinerário do Buscão</strong><small>As paradas usam as faixas padrão salvo quando houver uma exceção.</small></div>
            <Button variant="outline" onClick={() => change({ occurrences: [...draft.occurrences, occurrenceDraft()] })}><Plus size={16} />Adicionar data</Button>
          </div>
          <div className="modal-form-grid">
            <ConfigField label="Gerar a partir de" type="date" value={draft.start} onChange={(start) => change({ start })} />
            <ConfigField label="Gerar até" type="date" value={draft.end} min={draft.start} onChange={(end) => change({ end })} />
            <label className="field"><span>Dia da semana</span><select value={campaignWeekday} onChange={(event) => setCampaignWeekday(Number(event.target.value))}>
              {weekdays.map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select></label>
            <Button variant="outline" className="tw:self-end tw:justify-self-start" onClick={generateStops}>Gerar paradas</Button>
          </div>
          <SlotFields slots={draft.slots} onChange={(slots) => change({ slots })} />
          <label className="field"><span>Importar itinerário (CSV)</span>
            <input type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void importStops(file); }} />
            <small>Colunas na ordem Data, Bairro, Endereço, CEP e Link do mapa.</small>
          </label>
          <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm"><input type="checkbox" checked={draft.hideSoldOut} onChange={(event) => change({ hideSoldOut: event.target.checked })} />Ocultar paradas esgotadas</label>
          {repeatedCep && <p className="tw:m-0 tw:text-sm" role="status">Há paradas com o mesmo CEP. Confira os endereços do itinerário.</p>}
          <div className="agenda-occurrence-list">
            {draft.occurrences.map((item, index) => {
              const savedDay = existingCampaign.days.find((day) => day.scheduleRuleId === draft.id && scheduleDate(day.date) === item.date);
              const capacity = totalVacancies(item.slots || draft.slots);
              return <details className="agenda-occurrence-card" key={item.id}>
              <summary>{[displayScheduleDate(item.date) || `Data ${index + 1}`, item.locationName || "Bairro pendente",
                savedDay ? `${savedDay.vacancies - savedDay.remaining} de ${capacity} vagas ocupadas` : `${capacity} vagas`].join(" · ")}</summary>
              <div className="agenda-occurrence-header">
                <strong>Data {index + 1}</strong>
                <Button variant="iconDanger" aria-label="Remover data do mutirão" disabled={draft.occurrences.length === 1}
                  onClick={() => change({ occurrences: draft.occurrences.filter(({ id }) => id !== item.id) })}><X size={16} /></Button>
              </div>
              <ConfigField label="Data da parada" type="date" value={item.date} onChange={(date) => changeOccurrence(item.id, { date })} />
              <LocationFields value={item} names={names} onChange={(fields) => changeOccurrence(item.id, fields)} />
              <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm"><input type="checkbox" checked={Boolean(item.slots)} onChange={(event) => changeOccurrence(item.id, { slots: event.target.checked ? draft.slots : null })} />Faixas diferentes nesta parada</label>
              {item.slots && <SlotFields slots={item.slots} onChange={(slots) => changeOccurrence(item.id, { slots })} />}
            </details>;
            })}
          </div>
        </Card> : <>
          <Card as="section" className="agenda-modal-block">
            <div className="agenda-block-title"><div><strong>Local de atendimento</strong></div></div>
            <LocationFields value={draft} onChange={change} />
          </Card>
          <Card as="section" className="agenda-modal-block">
            <div className="agenda-block-title"><div><strong>Período e vagas</strong></div></div>
            <div className="modal-form-grid">
              <ConfigField label="Início da agenda" type="date" required value={draft.start} onChange={(start) => change({ start })} />
              {recurring && <>
                <ConfigField label="Fim da agenda" type="date" required min={draft.start} value={draft.end} onChange={(end) => change({ end })} />
                <ConfigField label="Repetir a cada semana(s)" type="number" min={1} step={1} required value={draft.repeatEvery} onChange={(repeatEvery) => change({ repeatEvery })} />
              </>}
            </div>
            {recurring && <div className="agenda-weekday-field">
              <span>Dias da semana</span>
              <div className="weekday-picker" role="group" aria-label="Dias da semana">
                {weekdays.map((label, day) => {
                  const selected = draft.weekdays.includes(day);
                  return <Button key={label} variant={selected ? "primary" : "outline"} aria-label={label} aria-pressed={selected} title={label} className="tw:min-w-0"
                    onClick={() => change({ weekdays: selected ? draft.weekdays.filter((value) => value !== day) : [...draft.weekdays, day] })}>{weekdayLabels[day]}</Button>;
                })}
              </div>
            </div>}
            <SlotFields slots={draft.slots} onChange={(slots) => change({ slots })} />
          </Card>
        </>}
      </div>
      <div className="form-actions"><Button type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  </ConfigDialogBackdrop>;
}
