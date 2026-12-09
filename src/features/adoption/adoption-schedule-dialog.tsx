import { useState } from "react";
import { ScheduleKind, scheduleLocationAddress, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import { apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import { ProcessDialog } from "../process-modal/process-dialog";
import { getAvailableScheduleSlot, useScheduleAvailability } from "../registered-animals/use-schedule-availability";
import { RequestProcedureList } from "../request-procedures/request-procedure-list";
import { RequestSelectField } from "../request-steps/request-select-field";
import { PublicSchedulePicker } from "../schedule-picker/public-schedule-picker";
import type { AdoptionScheduleSelection } from "./adoption-visit-data";

interface AdoptionScheduleDialogProps {
  detail: string;
  municipalityId: string;
  returnFocus?: HTMLElement | null;
  procedures: AnyRecord[];
  onClose: () => void;
  onSave: (selection: AdoptionScheduleSelection, requestTypeIds: string[]) => Promise<void>;
}

export function AdoptionScheduleDialog({ detail, municipalityId, returnFocus, procedures, onClose, onSave }: AdoptionScheduleDialogProps) {
  const [operationId] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState("");
  const [slotKey, setSlotKey] = useState("");
  const [requestTypeIds, setRequestTypeIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const availability = useScheduleAvailability(municipalityId);
  const days = availability.days.filter((day) => day.kind === ScheduleKind.REGULAR);
  const locations = days.filter((day) => day.date === date && day.active !== false);
  const slots = locations.flatMap((day) => day.slots.map((slot) => ({
    day, slot, key: JSON.stringify([day.occurrenceKey, slot.time]),
  })));
  const selectedSlot = slots.find(({ key, slot }) => key === slotKey && slot.remaining > 0);
  const hasAvailableSlot = slots.some(({ slot }) => slot.remaining > 0);
  const canSave = availability.ready && requestTypeIds.length > 0 && Boolean(selectedSlot);

  function selectDate(next: string) {
    if (next === date) return;
    setDate(next);
    setSlotKey("");
  }

  async function save() {
    if (!canSave || !selectedSlot || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave({ date, occurrenceKey: selectedSlot.day.occurrenceKey, time: selectedSlot.slot.time, operationId }, requestTypeIds);
    } catch (failure) {
      setError(apiErrorMessage(failure, "Não foi possível reservar o horário."));
      availability.refresh();
    } finally {
      setBusy(false);
    }
  }

  return <ProcessDialog title={<>
    Agendar procedimento
    <span className="tw:block tw:truncate tw:text-xs tw:font-normal tw:text-ui-muted" title={detail}>{detail}</span>
  </>} className="prm-calendar-dialog adoption-procedure-dialog" busy={busy} returnFocus={returnFocus} onClose={onClose}
    actions={<Button disabled={!canSave || busy} onClick={save}>{busy ? "Salvando..." : "Salvar solicitação"}</Button>}>
    <div className="tw:grid tw:gap-1.5">
      <RequestProcedureList types={procedures} selectedIds={requestTypeIds} onChange={setRequestTypeIds} disabled={busy} floatingPanel compact />
      {availability.loading && <p role="status">Carregando vagas disponíveis...</p>}
      {availability.error && <p role="alert">{availability.error} <Button variant="outline" onClick={availability.refresh}>Tentar novamente</Button></p>}
      {availability.ready && !days.some((option) => getAvailableScheduleSlot(option)) && <p role="status">Nenhuma vaga disponível no período.</p>}
      <fieldset disabled={busy || !availability.ready} className="tw:m-0 tw:min-w-0 tw:border-0 tw:p-0">
        <PublicSchedulePicker scheduleDays={days} rangeStart={availability.from} selectedDate={date} selectedOccurrenceKey={selectedSlot?.day.occurrenceKey}
          internal compact chooseTime onSelect={selectDate} onMonthChange={() => selectDate("")}
          slotControl={<RequestSelectField label="Horário" hideLabel value={selectedSlot?.key || ""} disabled={!hasAvailableSlot}
            onChange={(event) => setSlotKey(event.target.value)}>
            <option value="">{date && !hasAvailableSlot ? "Sem horários" : "Horário"}</option>
            {slots.map(({ key, day, slot }) => (
              <option key={key} value={key} disabled={slot.remaining < 1}>
                {scheduleSlotLabel(slot)}{locations.length > 1 ? ` · ${day.locationName || scheduleLocationAddress(day) || "Local de atendimento"}` : ""}
                {slot.remaining < 1 ? " · Sem vagas" : ""}
              </option>
            ))}
          </RequestSelectField>} />
      </fieldset>
      {error && <p role="alert" className="form-error-msg">{error}</p>}
    </div>
  </ProcessDialog>;
}
