import { useState } from "react";
import { createPortal } from "react-dom";
import { isPastScheduleDay } from "../../domain";
import { ScheduleKind, scheduleLocationAddress, scheduleMapUrl } from "../../../shared/schedule-contract.js";
import type { PublicScheduleKind } from "../registered-animals/procedure-intent";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";
import { getAvailableScheduleSlot, selectScheduleOccurrence } from "../registered-animals/use-schedule-availability";
import { PublicSchedulePicker, scheduleStopKey } from "./public-schedule-picker";
import { ScheduleSlotDialog } from "./schedule-slot-dialog";

interface PublicAppointmentPickerProps {
  days: AvailableScheduleDay[];
  kind: PublicScheduleKind;
  rangeStart: string;
  selectedDate: string;
  selectedOccurrenceKey: string;
  selectedTime: string;
  animalCount: number;
  continueLabel: string;
  onSelect: (date: string, occurrenceKey: string, time: string) => void;
  onContinue: (date: string, occurrenceKey: string, time: string) => void;
}

export function publicDateOccurrences(days: AvailableScheduleDay[], date: string, occurrenceKey: string, campaign: boolean) {
  const day = selectScheduleOccurrence(days, date, occurrenceKey);
  if (!day || isPastScheduleDay(date)) return [];
  const stop = scheduleStopKey(day);
  return days.filter((item) => item.active !== false && item.date === date && item.slots.length > 0
    && (!campaign || scheduleStopKey(item) === stop));
}

export function PublicAppointmentPicker({ days, kind, rangeStart, selectedDate, selectedOccurrenceKey, selectedTime,
  animalCount, continueLabel, onSelect, onContinue }: PublicAppointmentPickerProps) {
  const [pending, setPending] = useState<{ date: string; occurrenceKey: string; trigger: HTMLElement }>();
  const campaign = kind === ScheduleKind.CAMPAIGN;
  const fixedLocation = !campaign ? selectScheduleOccurrence(days, selectedDate, selectedOccurrenceKey)
    || days.find((day) => day.active !== false && !isPastScheduleDay(day.date)) : undefined;
  const address = scheduleLocationAddress(fixedLocation);
  const mapUrl = scheduleMapUrl(fixedLocation?.addressUrl);
  const dialogDays = pending ? publicDateOccurrences(days, pending.date, pending.occurrenceKey, campaign) : [];

  function chooseDate(date: string, occurrenceKey: string, trigger: HTMLElement) {
    const occurrences = publicDateOccurrences(days, date, occurrenceKey, campaign);
    if (!occurrences.length) return;
    const [onlyDay] = occurrences;
    if (!campaign && occurrences.length === 1 && onlyDay.slots.length === 1) {
      const slot = getAvailableScheduleSlot(onlyDay, animalCount);
      if (slot) onSelect(onlyDay.date, onlyDay.occurrenceKey, slot.time);
      return;
    }
    setPending({ date, occurrenceKey, trigger });
  }

  return <>
    <div className="tw:grid tw:gap-0.5 tw:text-sm">
      <strong>{campaign ? "BusCão" : "Agenda Normal · Local fixo"}</strong>
      {!campaign && fixedLocation?.locationName && <span>{fixedLocation.locationName}</span>}
      {address && <span>{address}</span>}
      {mapUrl && <a className="tw:justify-self-start tw:underline" href={mapUrl} target="_blank" rel="noreferrer">Ver no mapa</a>}
      <p className="form-hint">A vaga é confirmada no envio da solicitação.</p>
    </div>
    {campaign && days.length === 0 ? <p role="status">Nenhuma parada do BusCão disponível.</p> : (
      <PublicSchedulePicker scheduleDays={days} rangeStart={rangeStart} selectedDate={selectedDate}
        selectedOccurrenceKey={selectedOccurrenceKey} animalCount={animalCount} pickSlot groupByLocation={campaign}
        title="Escolha quando você pode levar seu animal" hint={campaign ? "Selecione uma parada e toque em uma data para ver as faixas de horário." : "Toque em um dia com vagas."}
        onSelect={chooseDate} />
    )}
    {pending && dialogDays.length > 0 && createPortal(
      <ScheduleSlotDialog days={dialogDays} animalCount={animalCount} selectedOccurrenceKey={selectedOccurrenceKey}
        selectedTime={selectedTime} returnFocus={pending.trigger} continueLabel={continueLabel}
        onClose={() => setPending(undefined)} onContinue={(date, occurrenceKey, time) => {
          setPending(undefined);
          onContinue(date, occurrenceKey, time);
        }} />,
      document.body,
    )}
  </>;
}
