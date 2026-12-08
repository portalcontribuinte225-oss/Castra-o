import { ScheduleKind, displayScheduleDate, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";

export interface AppointmentSummaryData {
  date: string;
  kind?: string;
  publicName?: string;
  locationName?: string;
  address?: string;
  addressUrl?: string;
  time?: string;
  endTime?: string;
}

export function AppointmentSummary({ appointment, onChange }: { appointment: AppointmentSummaryData; onChange?: () => void }) {
  const { date, time = "", endTime, kind, publicName, locationName, address, addressUrl } = appointment;
  if (!date) return null;
  const heading = kind === ScheduleKind.CAMPAIGN ? publicName || "Buscão" : "Unidade fixa";
  return (
    <section className="tw:flex tw:w-full tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:rounded-xl tw:border tw:border-card-border tw:bg-card-page tw:p-3 tw:text-start" aria-label="Resumo do agendamento">
      <div className="tw:grid tw:gap-1 tw:text-sm">
        <strong>{[heading, displayScheduleDate(date), scheduleSlotLabel({ time, endTime }), locationName].filter(Boolean).join(" · ")}</strong>
        {address && <span>{address}</span>}
        {addressUrl && <a href={addressUrl} target="_blank" rel="noreferrer">Ver no mapa</a>}
      </div>
      {onChange && <Button variant="outline" onClick={onChange}>Alterar agendamento</Button>}
    </section>
  );
}
