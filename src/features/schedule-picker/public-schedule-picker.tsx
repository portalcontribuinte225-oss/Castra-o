import { useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import { isPastScheduleDay, parseScheduleDate } from "../../domain";
import { ScheduleKind, matchesScheduleOccurrence, scheduleLocationAddress, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import { getAvailableScheduleSlot } from "../registered-animals/use-schedule-availability";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";
import { buildMonthCalendarDays, buildScheduleMonths, formatMonthYear, getCurrentScheduleMonthKey, getScheduleMonthKey } from "./schedule-months";

export function vacancyLabel(count: number) {
  return `${count} ${count === 1 ? "vaga" : "vagas"}`;
}

export function scheduleStopKey(day: AvailableScheduleDay) {
  return JSON.stringify([day.locationName?.trim() || "", day.locationAddress?.trim() || "", day.locationCep || ""]);
}

function ScheduleDayButton({
  hasVacancy,
  selected,
  campaign = false,
  disabled,
  description,
  onClick,
  children,
}: AnyRecord) {
  return (
    <button
      className={[
        "calendar-day-button",
        hasVacancy ? "has-vacancy" : "",
        selected ? "selected" : "",
        campaign ? "mutirao-day" : "",
      ].filter(Boolean).join(" ")}
      type="button"
      disabled={disabled}
      aria-label={description}
      title={description}
      aria-pressed={selected}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function PublicSchedulePicker({
  scheduleDays = [],
  rangeStart = "",
  selectedDate = "",
  selectedOccurrenceKey = "",
  selectedTime = "",
  onSelect,
  animalCount = 1,
  title = "",
  hint = "",
  internal = false,
  chooseTime = false,
  pickSlot = false,
  groupByLocation = false,
  compact = false,
  slotControl = null as ReactNode,
  onMonthChange = undefined as ((month: string) => void) | undefined,
}) {
  const [viewedMonth, setViewedMonth] = useState("");
  const [chosenStop, setChosenStop] = useState("");
  const [monthDropdownOpen, setMonthDropdownOpen] = useState(false);
  const monthSelector = useRef<HTMLDivElement>(null);
  const requiredVacancies = Math.max(animalCount, 1);
  const showDailyVacancies = chooseTime || pickSlot;
  const availableDays = scheduleDays.filter((day) => day.active !== false).map((day) => ({
    ...day,
    offeredSlot: getAvailableScheduleSlot(day, requiredVacancies),
    largestSlot: pickSlot ? Math.max(...day.slots.map((slot) => slot.remaining), 0) : 0,
    isPast: isPastScheduleDay(day.date),
  }));
  const locations = availableDays.filter((day) => day.date === selectedDate);
  const chosenDay = locations.find((day) => !selectedOccurrenceKey || matchesScheduleOccurrence(day, selectedOccurrenceKey));
  const chosenTime = scheduleSlotLabel(chosenDay?.offeredSlot);
  const eligibleDays = pickSlot ? availableDays.filter((day) => !day.isPast && day.offeredSlot) : availableDays;
  const selectedSlotIsAvailable = Boolean(chosenDay && !chosenDay.isPast && selectedTime
    && getAvailableScheduleSlot(chosenDay, requiredVacancies, selectedTime));
  const requestedMonth = getScheduleMonthKey((showDailyVacancies && selectedDate) || rangeStart) || getCurrentScheduleMonthKey();
  const scheduleMonths = buildScheduleMonths(eligibleDays, pickSlot ? "" : requestedMonth);
  const firstMonth = pickSlot && !selectedSlotIsAvailable ? scheduleMonths[0] : requestedMonth;
  const activeScheduleMonth = scheduleMonths.includes(viewedMonth) ? viewedMonth : firstMonth;
  const monthDays = availableDays.filter((day) => getScheduleMonthKey(day.date) === activeScheduleMonth);
  const stops = groupByLocation ? new Map(eligibleDays.filter((day) => getScheduleMonthKey(day.date) === activeScheduleMonth)
    .map((day) => [scheduleStopKey(day), day])) : new Map();
  const selectedStop = chosenDay ? scheduleStopKey(chosenDay) : "";
  const activeStop = stops.has(chosenStop) ? chosenStop : stops.size === 1 ? stops.keys().next().value
    : stops.has(selectedStop) ? selectedStop : "";
  const scheduleByDate = new Map();
  monthDays.forEach((day) => {
    if (groupByLocation && scheduleStopKey(day) !== activeStop) return;
    const previous = scheduleByDate.get(day.date);
    if (!previous || (pickSlot
      ? day.largestSlot > previous.largestSlot
      : matchesScheduleOccurrence(day, selectedOccurrenceKey) || (!previous.offeredSlot && day.offeredSlot))) scheduleByDate.set(day.date, day);
  });
  const visibleScheduleDays = buildMonthCalendarDays(activeScheduleMonth).map((calendarDay) => {
    if (calendarDay.offset) return calendarDay;
    const configuredDay = scheduleByDate.get(calendarDay.date);
    return configuredDay
      ? { ...configuredDay, calendarDay: calendarDay.day, available: true }
      : {
          ...calendarDay,
          weekday: calendarDay.weekday,
          isPast: isPastScheduleDay(calendarDay.date),
          available: false,
        };
  });

  const MonthButton = internal ? Button : "button";
  const hasMonthChoice = scheduleMonths.length > 1;

  if (pickSlot && !scheduleMonths.length) {
    return <p className="form-hint" role="status">Nenhum horário disponível com vagas suficientes para a solicitação.</p>;
  }

  function closeMonthDropdown() {
    setMonthDropdownOpen(false);
    monthSelector.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }

  return (
    <section className={`panel public-schedule-picker${compact ? " is-compact" : ""}`}>
      <div className="schedule-picker-controls">
        {title && <span className="form-sub-card-title">{title}</span>}
        {hint && <p className="form-hint">{hint}</p>}
        <div className="sched-month-selector" ref={monthSelector} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMonthDropdownOpen(false);
        }} onKeyDown={(event) => {
          if (!hasMonthChoice || !monthDropdownOpen || event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          closeMonthDropdown();
        }}>
          <MonthButton
            type="button"
            variant={internal ? "custom" : undefined}
            className={internal ? "tw:border-card-border tw:bg-card-page tw:font-semibold tw:text-ui-ink tw:hover:bg-[var(--accent-blue-soft)] tw:[&>svg:first-child]:text-[color:var(--blue)]" : "sched-month-trigger"}
            aria-expanded={hasMonthChoice ? monthDropdownOpen : undefined}
            onClick={() => { if (hasMonthChoice) setMonthDropdownOpen((open) => !open); }}
          >
            <CalendarDays size={14} />
            <span>{formatMonthYear(activeScheduleMonth)}</span>
            {hasMonthChoice && <ChevronDown size={14} className={monthDropdownOpen ? "sched-chevron-open" : ""} />}
          </MonthButton>
          {hasMonthChoice && monthDropdownOpen && (
            <div className="sched-month-dropdown">
              {scheduleMonths.map((month) => (
                <MonthButton
                  key={month}
                  type="button"
                  variant={internal ? "custom" : undefined}
                  className={internal
                    ? "tw:w-full tw:border-card-border tw:bg-card-surface tw:px-2 tw:font-medium tw:text-ui-text tw:hover:bg-[var(--accent-blue-soft)] tw:aria-pressed:border-[color:var(--blue)] tw:aria-pressed:bg-[var(--accent-blue-soft)] tw:aria-pressed:text-[color:var(--blue)]"
                    : `sched-month-tab${month === activeScheduleMonth ? " is-active" : ""}`}
                  aria-pressed={month === activeScheduleMonth}
                  onClick={() => {
                    setViewedMonth(month);
                    if (month !== activeScheduleMonth) onMonthChange?.(month);
                    closeMonthDropdown();
                  }}
                >
                  {formatMonthYear(month)}
                </MonthButton>
              ))}
            </div>
          )}
        </div>
        {slotControl}
        {groupByLocation && stops.size > 0 && <div className="tw:grid tw:min-w-0 tw:gap-2" role="group" aria-label="Paradas do BusCão">
          <strong className="tw:text-sm">Escolha a parada</strong>
          <div className="tw:grid tw:min-w-0 tw:auto-rows-fr tw:grid-cols-1 tw:gap-2">
            {[...stops.entries()].map(([key, day]) => <Button key={key} variant={activeStop === key ? "primary" : "outline"}
              className="tw:w-full tw:min-w-0 tw:py-1.5 tw:text-center tw:whitespace-normal" aria-pressed={activeStop === key} onClick={() => setChosenStop(key)}>
              <span className="tw:min-w-0 tw:[overflow-wrap:anywhere]">{day.locationName || "Local de atendimento"}
                {[...stops.values()].filter((stop) => stop.locationName === day.locationName).length > 1 && <small className="tw:block">{scheduleLocationAddress(day)}</small>}
              </span>
            </Button>)}
          </div>
        </div>}
      </div>
      <div className="schedule-picker-calendar">
        <div className="calendar-weekdays" aria-hidden="true">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((weekday) => <span key={weekday}>{weekday}</span>)}
        </div>
        <div className="calendar-availability">
          {visibleScheduleDays.map((day, index) => {
            if (day.offset) return <div key={`offset-${index}`} aria-hidden="true" />;
            const reason = !day.available ? "Sem atendimento" : day.isPast ? "Já passou" : !day.offeredSlot ? "Sem vagas suficientes" : "";
            return (
              <ScheduleDayButton
                key={day.date}
                selected={selectedDate === day.date && (!pickSlot || selectedSlotIsAvailable)
                  && (!groupByLocation || (Boolean(activeStop) && activeStop === selectedStop))}
                campaign={day.kind === ScheduleKind.CAMPAIGN}
                hasVacancy={!reason}
                disabled={Boolean(reason)}
                description={compact && reason ? `${day.date} · ${reason}` : undefined}
                onClick={(event) => onSelect(day.date, day.occurrenceKey || "", event.currentTarget)}
              >
                <strong>{String(day.calendarDay || day.date.slice(0, 2)).padStart(2, "0")}</strong>
                {/* The time and the vacancies on lines of their own: a narrow day breaks between them, never inside a word. */}
                <small>{reason ? (compact ? "—" : reason) : (
                  <>
                    {!showDailyVacancies && <><span className="tw:block">{scheduleSlotLabel(day.offeredSlot)}</span>{" "}</>}
                    <span className="tw:block">{vacancyLabel(pickSlot ? day.largestSlot : chooseTime ? day.remaining : day.offeredSlot.remaining)}</span>
                  </>
                )}</small>
                {day.kind === ScheduleKind.CAMPAIGN && <em>Mutirão</em>}
              </ScheduleDayButton>
            );
          })}
        </div>
      </div>
      {!showDailyVacancies && chosenDay && <p className="schedule-chosen" role="status">Você escolheu {new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(parseScheduleDate(chosenDay.date)))}{chosenTime ? `, às ${chosenTime}` : ""}.</p>}
      {!pickSlot && !slotControl && locations.length > 1 && (
        <div className="schedule-occurrence-options" role="group" aria-label="Local e horário">
          <p>Escolha o local desta data:</p>
          {locations.map((day) => {
            const selected = matchesScheduleOccurrence(day, selectedOccurrenceKey);
            const { offeredSlot } = day;
            const slotLabel = offeredSlot ? (chooseTime ? vacancyLabel(day.remaining) : `${scheduleSlotLabel(offeredSlot)} · ${vacancyLabel(offeredSlot.remaining)}`) : "Sem vagas suficientes";
            const label = `${day.locationName || "Local de atendimento"} · ${slotLabel}`;
            const disabled = !offeredSlot || day.isPast;
            const onClick = () => onSelect(day.date, day.occurrenceKey || "");
            return <Button key={day.occurrenceKey || day.id} variant={selected ? "primary" : "outline"} aria-pressed={selected} className="tw:text-center" disabled={disabled} onClick={onClick}>{label}</Button>;
          })}
        </div>
      )}
    </section>
  );
}
