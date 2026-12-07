import { useState } from "react";
import { ScheduleKind, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import { apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { ConfigSelectField } from "../../components/ui";
import { ProcessDialog } from "../process-modal/process-dialog";
import { getAvailableScheduleSlot, useScheduleAvailability } from "../registered-animals/use-schedule-availability";
import { PublicSchedulePicker } from "../schedule-picker/public-schedule-picker";
import type { AdoptionScheduleSelection } from "./adoption-visit-data";

interface AdoptionScheduleDialogProps {
  title: string;
  detail: string;
  municipalityId: string;
  returnFocus?: HTMLElement | null;
  procedures?: { value: string; label: string }[];
  onClose: () => void;
  onSave: (selection: AdoptionScheduleSelection, procedureId: string) => Promise<void>;
}

export function AdoptionScheduleDialog({ title, detail, municipalityId, returnFocus, procedures, onClose, onSave }: AdoptionScheduleDialogProps) {
  const [operationId] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState("");
  const [occurrenceKey, setOccurrenceKey] = useState("");
  const [time, setTime] = useState("");
  const [procedureId, setProcedureId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const availability = useScheduleAvailability(municipalityId);
  const days = procedures ? availability.days : availability.days.filter((day) => day.kind === ScheduleKind.REGULAR);
  const day = days.find((option) => option.date === date && option.occurrenceKey === occurrenceKey);
  const canSave = availability.ready && Boolean(day && time && getAvailableScheduleSlot(day, 1, time)) && (!procedures || Boolean(procedureId));

  async function save() {
    if (!canSave || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave({ date, occurrenceKey, time, operationId }, procedureId);
    } catch (failure) {
      setError(apiErrorMessage(failure, "Não foi possível reservar o horário."));
      availability.refresh();
    } finally {
      setBusy(false);
    }
  }

  return <ProcessDialog title={title} className="prm-calendar-dialog" busy={busy} returnFocus={returnFocus} onClose={onClose}
    actions={<Button disabled={!canSave || busy} onClick={save}>{busy ? "Salvando..." : procedures ? "Salvar solicitação" : "Marcar visita e enviar convite"}</Button>}>
    <div className="tw:grid tw:gap-3">
      <p className="tw:m-0">{detail}</p>
      {procedures && <ConfigSelectField label="Procedimento" value={procedureId} disabled={busy}
        options={[{ value: "", label: "Selecione o procedimento" }, ...procedures]} onChange={setProcedureId} />}
      {procedures?.length === 0 && <p role="status">Nenhum procedimento disponível para este município.</p>}
      {availability.loading && <p role="status">Carregando vagas disponíveis...</p>}
      {availability.error && <p role="alert">{availability.error} <Button variant="outline" onClick={availability.refresh}>Tentar novamente</Button></p>}
      {availability.ready && !days.some((option) => getAvailableScheduleSlot(option)) && <p role="status">Nenhuma vaga disponível no período.</p>}
      <fieldset disabled={busy || !availability.ready} className="tw:m-0 tw:min-w-0 tw:border-0 tw:p-0">
        <PublicSchedulePicker scheduleDays={days} rangeStart={availability.from} selectedDate={date} selectedOccurrenceKey={occurrenceKey}
          internal chooseTime onSelect={(selectedDate, key) => { setDate(selectedDate); setOccurrenceKey(key); setTime(""); }} />
        {day && <div role="group" aria-label="Horário" className="tw:mt-3 tw:flex tw:flex-wrap tw:gap-2">
          {day.slots.map((slot) => <Button key={slot.time} variant={time === slot.time ? "primary" : "outline"} disabled={slot.remaining < 1}
            aria-pressed={time === slot.time} onClick={() => setTime(slot.time)}>{scheduleSlotLabel(slot)}</Button>)}
        </div>}
      </fieldset>
      {error && <p role="alert" className="form-error-msg">{error}</p>}
    </div>
  </ProcessDialog>;
}
