import { Copy, Plus, Trash2 } from "lucide-react";
import { brazilZones, hoursError, weekdayNames } from "../../../shared/attendance-hours-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigActiveToggle, ConfigField, ConfigSectionHeader, ConfigSelectField } from "../../components/ui";
import type { DayHours } from "./attendance-settings-types";
import { useAttendanceDraft, type DraftSectionProps } from "./use-attendance-draft";

export function HoursSettings(props: DraftSectionProps) {
  const { settings, busy } = props;
  const { value: hours, update: setHours, dirty, cancel, submit } = useAttendanceDraft(settings.hours, props);
  const error = hoursError(hours);
  const { weekdays, holidays } = hours;

  function updateDay(index: number, data: Partial<DayHours>) {
    setHours({ ...hours, weekdays: weekdays.map((day, i) => i === index ? { ...day, ...data } : day) });
  }
  function updateDate(index: number, start: string, end: string) {
    setHours({ ...hours, holidays: holidays.map((period, i) => i === index ? { start, end } : period) });
  }

  return (
    <Card className="config-panel wide">
      <ConfigSectionHeader title="Horário de atendimento">
        <ConfigActiveToggle checked={hours.enabled} onText="Expediente ativo" offText="Expediente desativado"
          disabled={busy} onChange={(enabled: boolean) => setHours({ ...hours, enabled })} />
      </ConfigSectionHeader>
      <fieldset disabled={busy} className="tw:m-0 tw:grid tw:min-w-0 tw:gap-4 tw:border-0 tw:p-0">
        <p className="form-hint">O autoatendimento permanece disponível. Com o expediente desativado, a fila recebe mensagens a qualquer hora.</p>
        <ConfigSelectField label="Fuso horário" value={hours.timeZone} onChange={(timeZone) => setHours({ ...hours, timeZone })}
          options={brazilZones.map((value) => ({ value, label: value.split("/")[1].replaceAll("_", " ") }))} />
        <ConfigActiveToggle checked={hours.allowQueueOutsideHours} onChange={(allowQueueOutsideHours: boolean) => setHours({ ...hours, allowQueueOutsideHours })}
          onText="Permitir entrada na fila fora do expediente" offText="Permitir entrada na fila fora do expediente" />
        <p className="form-hint">Preencha os dois campos de intervalo apenas quando houver pausa. O botão de copiar replica os horários nos demais dias abertos.</p>
        {weekdays.map((day, index) => (
          <div key={weekdayNames[index]} role="group" aria-label={weekdayNames[index]}
            className="tw:grid tw:grid-cols-2 tw:items-end tw:gap-2 tw:border-b tw:border-card-border tw:pb-3 tw:lg:grid-cols-[10rem_repeat(4,minmax(0,1fr))_auto]">
            <div className="tw:col-span-2 tw:lg:col-span-1">
              <ConfigActiveToggle checked={day.open} onChange={(open: boolean) => updateDay(index, { open })}
                onText={weekdayNames[index]} offText={weekdayNames[index]} />
            </div>
            {day.open && <>
              <ConfigField label="Início" type="time" value={day.start} onChange={(start) => updateDay(index, { start })} />
              <ConfigField label="Pausa" type="time" value={day.breakStart} onChange={(breakStart) => updateDay(index, { breakStart })} />
              <ConfigField label="Retorno" type="time" value={day.breakEnd} onChange={(breakEnd) => updateDay(index, { breakEnd })} />
              <ConfigField label="Fim" type="time" value={day.end} onChange={(end) => updateDay(index, { end })} />
              <Button variant="icon" title="Replicar nos dias abertos" aria-label={`Replicar horários de ${weekdayNames[index]}`}
                onClick={() => setHours({ ...hours, weekdays: weekdays.map((other) => other.open ? { ...day } : other) })}>
                <Copy size={16} aria-hidden />
              </Button>
            </>}
          </div>
        ))}
        <ConfigSectionHeader title="Feriados e recessos">
          <Button variant="outline" onClick={() => setHours({ ...hours, holidays: [...holidays, { start: "", end: "" }] })}>
            <Plus size={15} aria-hidden />Adicionar período
          </Button>
        </ConfigSectionHeader>
        {!holidays.length && <p className="form-hint">Nenhum feriado ou recesso cadastrado.</p>}
        {holidays.map(({ start, end }, index) => (
          <div key={index} className="tw:flex tw:flex-wrap tw:items-end tw:gap-3">
            <ConfigField type="date" label="De" value={start} onChange={(value) => updateDate(index, value, !end || end === start ? value : end)} />
            <ConfigField type="date" label="Até" value={end} min={start} onChange={(value) => updateDate(index, start, value)} />
            <Button variant="iconDanger" aria-label={`Excluir período ${index + 1}`}
              onClick={() => setHours({ ...hours, holidays: holidays.filter((_, i) => i !== index) })}><Trash2 size={16} aria-hidden /></Button>
          </div>
        ))}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          <Button disabled={!!error || busy} onClick={() => void submit({ section: "hours", data: hours })}>
            {busy ? "Salvando…" : "Salvar horários"}
          </Button>
          {dirty && <Button variant="outline" disabled={busy} onClick={cancel}>Cancelar</Button>}
        </div>
      </fieldset>
    </Card>
  );
}
