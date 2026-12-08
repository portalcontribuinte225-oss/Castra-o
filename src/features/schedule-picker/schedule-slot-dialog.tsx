import { useId, useState } from "react";
import { Button } from "../../components/button";
import { CloseButton } from "../../components/close-button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { displayScheduleDate, scheduleLocationAddress, scheduleMapUrl, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";
import { useBackLayer } from "../public-navigation/use-back-layer";
import { vacancyLabel } from "./public-schedule-picker";

interface ScheduleSlotDialogProps {
  days: AvailableScheduleDay[];
  animalCount: number;
  selectedOccurrenceKey: string;
  selectedTime: string;
  continueLabel: string;
  returnFocus?: HTMLElement | null;
  onClose: () => void;
  onContinue: (date: string, occurrenceKey: string, time: string) => void;
}

export function ScheduleSlotDialog({ days, animalCount, selectedOccurrenceKey, selectedTime, continueLabel, returnFocus, onClose, onContinue }: ScheduleSlotDialogProps) {
  const titleId = useId();
  const [choice, setChoice] = useState({ occurrenceKey: selectedOccurrenceKey, time: selectedTime });
  const selectedDay = days.find((day) => day.occurrenceKey === choice.occurrenceKey
    && day.slots.some((slot) => slot.time === choice.time && slot.remaining >= animalCount));
  useBackLayer(true, onClose);

  return (
    <ConfigDialogBackdrop returnFocus={returnFocus}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="tw:grid tw:max-h-[min(36rem,calc(100dvh-3rem))] tw:w-full tw:max-w-md tw:grid-rows-[auto_minmax(0,1fr)_auto] tw:overflow-hidden tw:bg-card-surface tw:text-ui-text">
        <header className="tw:flex tw:items-center tw:justify-between tw:gap-3 tw:border-b tw:border-card-border tw:px-4 tw:py-2">
          <div>
            <h2 id={titleId} className="tw:text-base tw:font-semibold">Escolha a faixa de horário</h2>
            <p className="tw:text-sm tw:text-ui-muted">{displayScheduleDate(days[0]?.date)}</p>
          </div>
          <CloseButton aria-label="Fechar escolha de horário" onClick={onClose} />
        </header>
        <div className="tw:grid tw:gap-4 tw:overflow-y-auto tw:overscroll-contain tw:p-4">
          {days.map((day) => {
            const address = scheduleLocationAddress(day);
            const mapUrl = scheduleMapUrl(day.addressUrl);
            return <section className="tw:grid tw:gap-2" key={day.occurrenceKey} aria-label={day.locationName || "Local de atendimento"}>
              <div className="tw:grid tw:gap-0.5 tw:break-words tw:text-sm">
                <strong>{day.locationName || "Local de atendimento"}</strong>
                {address && <span>{address}</span>}
                {mapUrl && <a className="tw:justify-self-start tw:underline" href={mapUrl} target="_blank" rel="noreferrer">Ver no mapa</a>}
              </div>
              {day.slots.map((slot) => {
                const active = selectedDay === day && choice.time === slot.time;
                return <Button key={slot.time} variant={active ? "primary" : "outline"}
                  className="tw:w-full tw:justify-between tw:text-start tw:disabled:opacity-60" aria-pressed={active}
                  disabled={slot.remaining < animalCount}
                  onClick={() => setChoice({ occurrenceKey: day.occurrenceKey, time: slot.time })}>
                  <span>{scheduleSlotLabel(slot)}</span>
                  <span>{vacancyLabel(slot.remaining)}</span>
                </Button>;
              })}
            </section>;
          })}
        </div>
        <footer className="tw:grid tw:border-t tw:border-card-border tw:p-3">
          <Button disabled={!selectedDay} onClick={() => { if (selectedDay) onContinue(selectedDay.date, selectedDay.occurrenceKey, choice.time); }}>
            {continueLabel}
          </Button>
        </footer>
      </div>
    </ConfigDialogBackdrop>
  );
}
