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

type DraftSlot = { id: string; time: string; endTime: string; vacancies: string };
type Location = { locationName: string; locationAddress: string; locationCep: string; addressUrl: string };
type OccurrenceDraft = Location & { id: string; date: string; slots: DraftSlot[] };
const kindOptions = [
  { value: ScheduleKind.REGULAR, label: "Agenda normal" },
  { value: ScheduleKind.CAMPAIGN, label: "Mutirão" },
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

function occurrenceDraft(value: AnyRecord = {}, id: string = crypto.randomUUID()): OccurrenceDraft {
  return { id, date: scheduleDate(value.date || value.start), ...locationOf(value), slots: draftSlots(value) };
}

function createDraft(rule: AnyRecord, municipalityId: string) {
  const current = rule || {};
  const start = scheduleDate(current.start);
  const campaign = current.kind === ScheduleKind.CAMPAIGN;
  return {
    id: current.id || crypto.randomUUID(),
    description: current.description || "Agenda padrão",
    municipalityId: current.municipalityId || municipalityId,
    active: current.active !== false,
    kind: current.kind || ScheduleKind.REGULAR,
    period: current.period || SchedulePeriod.RECURRING,
    repeatEvery: String(current.repeatEvery ?? 1),
    weekdays: Array.isArray(current.weekdays) && current.weekdays.length ? current.weekdays : [1, 2, 3, 4],
    start, end: scheduleDate(current.end) || start,
    ...locationOf(current),
    slots: draftSlots(current),
    occurrences: campaign && Array.isArray(current.occurrences) && current.occurrences.length
      ? current.occurrences.map((item, index) => occurrenceDraft(item, item.id ? String(item.id) : String(index)))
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
    const count = occurrences.reduce((sum, day) => sum + totalVacancies(day.slots, day.time, day.vacancies), 0);
    return `${occurrences.length} ${occurrences.length === 1 ? "data" : "datas"} de mutirão · ${count} vagas totais${place}`;
  }
  const start = displayScheduleDate(rule.start);
  const end = displayScheduleDate(rule.end);
  const period = end && end !== start ? `${start} a ${end}` : start;
  return `${period} · ${totalVacancies(rule.slots, rule.time, rule.vacancies)} vagas/dia${place}`;
}

function LocationFields({ value, onChange }: { value: Location; onChange: (value: Partial<Location>) => void }) {
  return <div className="modal-form-grid">
    <ConfigField label="Local de atendimento" value={value.locationName} onChange={(locationName) => onChange({ locationName })} />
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
  onSaved: (result: { rule: AnyRecord; days: AnyRecord[] }) => void;
  onClose: () => void;
}

export function ScheduleRuleDialog({ rule, municipalities, fixedMunicipalityId, onSaved, onClose }: ScheduleRuleDialogProps) {
  const [draft, setDraft] = useState(() => createDraft(rule, fixedMunicipalityId || municipalities[0]?.id || ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const campaign = draft.kind === ScheduleKind.CAMPAIGN;
  const recurring = draft.period === SchedulePeriod.RECURRING;
  const title = rule ? "Editar agenda" : "Criar agenda";
  const change = (fields: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...fields }));
  function changeOccurrence(id: string, fields: Partial<OccurrenceDraft>) {
    setDraft((current) => ({ ...current, occurrences: current.occurrences.map((item) => item.id === id ? { ...item, ...fields } : item) }));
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
        ? { occurrences: occurrences.map(({ id, date, slots, ...location }) => ({ id, date, ...location, slots: slots.map(slotPayload) })) }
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
        <div><span>{campaign ? "Mutirão" : "Agenda"}</span><strong>{draft.description || "Nova agenda"}</strong></div>
        <ConfigActiveToggle checked={draft.active} onChange={(active) => change({ active })} />
      </Card>
      <div className="agenda-modal-layout">
        <Card as="section" className="agenda-modal-block">
          <div className="agenda-block-title"><div><strong>Identificação</strong><small>Nome, município e tipo de agenda.</small></div></div>
          <ConfigField label="Descrição" required value={draft.description} placeholder="Ex: Mutirão bairro Centro" onChange={(description) => change({ description })} />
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
            <div><strong>Datas do mutirão</strong><small>Defina o local e os horários de cada dia.</small></div>
            <Button variant="outline" onClick={() => change({ occurrences: [...draft.occurrences, occurrenceDraft()] })}><Plus size={16} />Adicionar data</Button>
          </div>
          <div className="agenda-occurrence-list">
            {draft.occurrences.map((item, index) => <Card as="article" className="agenda-occurrence-card" key={item.id}>
              <div className="agenda-occurrence-header">
                <strong>Data {index + 1}</strong>
                <Button variant="iconDanger" aria-label="Remover data do mutirão" disabled={draft.occurrences.length === 1}
                  onClick={() => change({ occurrences: draft.occurrences.filter(({ id }) => id !== item.id) })}><X size={16} /></Button>
              </div>
              <ConfigField label="Data do mutirão" type="date" required value={item.date} onChange={(date) => changeOccurrence(item.id, { date })} />
              <LocationFields value={item} onChange={(fields) => changeOccurrence(item.id, fields)} />
              <SlotFields slots={item.slots} onChange={(slots) => changeOccurrence(item.id, { slots })} />
            </Card>)}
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
