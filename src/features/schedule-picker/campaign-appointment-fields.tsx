import { displayScheduleDate, scheduleLocationAddress, scheduleMapUrl, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";
import { RequestSelectField } from "../request-steps/request-select-field";

interface CampaignAppointmentFieldsProps {
  day: AvailableScheduleDay;
  time: string;
  animalCount?: number;
  onSelectTime: (time: string) => void;
}

export function CampaignAppointmentFields({ day, time, animalCount = 1, onSelectTime }: CampaignAppointmentFieldsProps) {
  const address = scheduleLocationAddress(day);
  const mapUrl = scheduleMapUrl(day.addressUrl);
  return (
    <div className="tw:grid tw:items-start tw:gap-2 tw:sm:grid-cols-2">
      <div className="tw:grid tw:gap-0.5 tw:text-sm">
        <strong>{[displayScheduleDate(day.date), day.locationName].filter(Boolean).join(" · ")}</strong>
        {address && <span>{address}</span>}
        {mapUrl && <a className="tw:justify-self-start tw:underline" href={mapUrl} target="_blank" rel="noreferrer">Ver no mapa</a>}
      </div>
      <RequestSelectField label="Faixa de horário" required value={time} onChange={(event) => onSelectTime(event.target.value)}>
        <option value="">Selecione a faixa</option>
        {day.slots.map((slot) => (
          <option key={slot.time} value={slot.time} disabled={slot.remaining < animalCount}>
            {scheduleSlotLabel(slot)} · {slot.remaining} {slot.remaining === 1 ? "vaga" : "vagas"}
          </option>
        ))}
      </RequestSelectField>
    </div>
  );
}
