import { useState } from "react";
import { Button } from "../../components/button";
import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import type { ScheduleSelection } from "../process-modal/process-types";
import { getAvailableScheduleSlot, selectScheduleOccurrence } from "../registered-animals/use-schedule-availability";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";
import { CampaignAppointmentFields } from "../schedule-picker/campaign-appointment-fields";
import { PublicSchedulePicker } from "../schedule-picker/public-schedule-picker";

interface CampaignBannerProps {
  days: AvailableScheduleDay[];
  onJoin: (selection: ScheduleSelection) => void;
}

export function CampaignBanner({ days, onJoin }: CampaignBannerProps) {
  const [selection, setSelection] = useState<ScheduleSelection>();
  const [showCalendar, setShowCalendar] = useState(false);
  if (!days.length) return null;

  const day = selection && selectScheduleOccurrence(days, selection.date, selection.occurrenceKey);
  const time = day && selection?.time && getAvailableScheduleSlot(day, 1, selection.time) ? selection.time : "";

  function selectDay(date: string, occurrenceKey: string) {
    setSelection((current) => current?.occurrenceKey === occurrenceKey ? current : { date, occurrenceKey, time: "" });
  }

  return (
    <section className="mutirao-banner" aria-label="Próximas paradas do BusCão">
      <div className="mutirao-banner-header">
        <span className="mutirao-banner-tag">Mutirão</span>
        <div className="tw:grid tw:min-w-0 tw:flex-1 tw:gap-1">
          <strong className="mutirao-banner-title">BusCão</strong>
          <div className="tw:grid tw:justify-items-start tw:gap-0.5">
            {days.slice(0, 3).map((stop) => (
              <button key={stop.occurrenceKey} type="button" disabled={!getAvailableScheduleSlot(stop)}
                aria-pressed={day?.occurrenceKey === stop.occurrenceKey}
                className="mutirao-banner-stop"
                onClick={() => selectDay(stop.date, stop.occurrenceKey)}>
                {displayScheduleDate(stop.date)}{stop.locationName && ` · ${stop.locationName}`}
              </button>
            ))}
          </div>
          <button type="button" className="mutirao-banner-link" aria-expanded={showCalendar}
            onClick={() => setShowCalendar(!showCalendar)}>
            {showCalendar ? "Ocultar calendário" : "Ver todas as paradas"}
          </button>
        </div>
      </div>
      {(showCalendar || day) && <div className="mutirao-banner-appointment">
        {showCalendar && <PublicSchedulePicker scheduleDays={days} rangeStart={days[0].date}
          selectedDate={selection?.date} selectedOccurrenceKey={selection?.occurrenceKey} onSelect={selectDay} chooseTime />}
        {day && selection && <CampaignAppointmentFields day={day} time={time} onSelectTime={(value) => setSelection({ ...selection, time: value })} />}
      </div>}
      <Button variant="custom" disabled={!time}
        className="mutirao-banner-join tw:border-[#c2410c] tw:bg-transparent tw:font-semibold tw:text-[#c2410c] tw:enabled:hover:bg-[#c2410c] tw:enabled:hover:text-[#fff7ed]"
        onClick={() => { if (selection && time) onJoin(selection); }}>
        Quero participar
      </Button>
    </section>
  );
}
