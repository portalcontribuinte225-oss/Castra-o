import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import { addCalendarDays, calendarKey, monthGrid, MONTHS, startOfCalendarWeek, WEEKDAYS } from "./agenda-calendar";
import { agendaTimeRows, agendaVisitTone, occupancyLevel } from "./agenda-data";
import type { GetAgendaDay, OpenAgendaDay } from "./agenda-data";

const calendarCell = "tw:appearance-none tw:border-0 tw:bg-transparent tw:p-0 tw:text-left tw:text-inherit tw:touch-manipulation tw:focus-visible:outline-2 tw:focus-visible:-outline-offset-2 tw:focus-visible:outline-ui-accent";
const SHORT_MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

interface CalendarProps {
  date: Date;
  today: string;
  getDay: GetAgendaDay;
  onOpenDay: OpenAgendaDay;
}

export function MonthCalendar({ date, today, getDay, onOpenDay, selectedDay }: CalendarProps & { selectedDay: string | null }) {
  const year = date.getFullYear();
  const month = date.getMonth();
  return <div className="ag-month">
    <div className="ag-month-wds">
      {WEEKDAYS.map((label, day) => <div key={label} className={`ag-month-wd${day === 0 || day === 6 ? " is-weekend" : ""}`}>{label}</div>)}
    </div>
    <div className="ag-month-grid">
      {monthGrid(year, month).map((day) => {
        const key = calendarKey(day);
        const inMonth = day.getMonth() === month;
        const isToday = key === today;
        const weekend = day.getDay() === 0 || day.getDay() === 6;
        const { total, occupied, percent, visits } = getDay(key);
        const showCapacity = inMonth && total > 0;
        const level = occupancyLevel(percent);
        return <button key={key || day.toISOString()} type="button" className={[
          "ag-cell", calendarCell, !inMonth && "is-other", inMonth && weekend && "is-weekend",
          showCapacity && level === "full" && "is-full", showCapacity && level === "high" && "is-busy", key === selectedDay && "is-selected",
        ].filter(Boolean).join(" ")}
          aria-label={`Abrir agenda de ${displayScheduleDate(key)}${showCapacity ? `, ${occupied} de ${total} vagas ocupadas` : ""}`}
          aria-current={isToday ? "date" : undefined} aria-haspopup="dialog" disabled={!key}
          onClick={(event) => onOpenDay(key, event.currentTarget)}>
          <span className="ag-cell-top">
            <span className={`ag-cell-day${isToday ? " is-today" : ""}`}>{day.getDate()}</span>
            {showCapacity && <span className={`ag-cell-occ is-${level}`}>{occupied}/{total}</span>}
          </span>
          {showCapacity && <span className={`ag-cell-prog is-${level}`}><span className="ag-cell-fill tw:block" style={{ width: `${percent}%` }} /></span>}
          {inMonth && visits.length > 0 && <span className="ag-cell-events">
            {visits.slice(0, 2).map((visit) => <span key={visit.id} className={`ag-ev ag-tone--${agendaVisitTone(visit)}`}>
              {visit.time && <span className="ag-ev-time">{visit.time}</span>}
              <span className="ag-ev-name">{visit.adoption ? `Visita de adoção · ${visit.adoption.animalName || "Animal"}` : visit.request.tutor || "Tutor"}</span>
            </span>)}
            {visits.length > 2 && <span className="ag-ev-more">+{visits.length - 2} mais</span>}
          </span>}
        </button>;
      })}
    </div>
  </div>;
}

export function WeekCalendar({ date, today, getDay, onOpenDay }: CalendarProps) {
  const start = startOfCalendarWeek(date);
  const week = Array.from({ length: 7 }, (_, index) => {
    const day = addCalendarDays(start, index);
    const key = calendarKey(day);
    return { day, key, ...getDay(key) };
  });
  const times = agendaTimeRows(week);
  return <div className="ag-week">
    <div className="ag-week-head">
      <div className="ag-week-gut" />
      {week.map(({ day, key, total, occupied, available, percent, visits }) => <button key={day.getTime()} type="button"
        className={`ag-week-col ${calendarCell}${key === today ? " is-today" : ""}`}
        aria-label={`Abrir agenda de ${displayScheduleDate(key)}${total > 0 ? `, ${occupied} de ${total} vagas ocupadas` : ""}`}
        aria-current={key === today ? "date" : undefined} aria-haspopup="dialog" disabled={!key}
        onClick={(event) => onOpenDay(key, event.currentTarget)}>
        <span className="ag-week-wd">{WEEKDAYS[day.getDay()]}</span>
        <span className={`ag-week-dn${key === today ? " is-today" : ""}`}>{day.getDate()}</span>
        {total > 0 && <span className={`ag-week-occ is-${occupancyLevel(percent)}`}>{key >= today ? `${available}v` : `${occupied}/${total}`}</span>}
        {visits.length > 0 && <span className="ag-week-count">{visits.length}</span>}
      </button>)}
    </div>
    {times.length ? <div className="ag-week-scroll">
      {times.map((time) => <div className="ag-week-row" key={time}>
        <div className="ag-week-time">{time || "Sem horário"}</div>
        {week.map(({ day, key, visits }) => {
          const matching = visits.filter((visit) => visit.time === time);
          return <button key={day.getTime()} type="button" className={`ag-week-cell ${calendarCell}`}
            aria-label={`Abrir agenda de ${displayScheduleDate(key)}, ${time ? `horário ${time}` : "sem horário"}`}
            aria-haspopup="dialog" disabled={!key} onClick={(event) => onOpenDay(key, event.currentTarget)}>
            {matching.slice(0, 2).map((visit) => <span key={visit.id} className={`ag-wev ag-tone--${agendaVisitTone(visit)}`}>
              <span className="ag-ev-name">{visit.adoption ? `Visita de adoção · ${visit.adoption.animalName || "Animal"}` : visit.request.tutor || "Tutor"}</span>
            </span>)}
            {matching.length > 2 && <span className="ag-ev-more">+{matching.length - 2} mais</span>}
          </button>;
        })}
      </div>)}
    </div> : <p className="ag-empty">Nenhum horário nesta semana.</p>}
  </div>;
}

export function YearCalendar({ date, today, getDay, onOpenMonth }: Omit<CalendarProps, "onOpenDay"> & { onOpenMonth: (key: string) => void }) {
  const year = date.getFullYear();
  return <div className="ag-year">
    {MONTHS.map((month, index) => {
      const days = monthGrid(year, index);
      const visits = days.filter((day) => day.getMonth() === index).reduce((sum, day) => sum + getDay(calendarKey(day)).visits.length, 0);
      return <div key={month} className="ag-yr-month">
        <div className="ag-yr-month-head"><span>{SHORT_MONTHS[index]}</span>{visits > 0 && <span className="ag-yr-badge">{visits}</span>}</div>
        <div className="ag-yr-grid">
          {WEEKDAYS.map((label) => <div key={label} className="ag-yr-wd">{label[0]}</div>)}
          {days.map((day) => {
            const key = calendarKey(day);
            if (day.getMonth() !== index || !key) return <span key={day.getTime()} className="ag-yr-day is-other" aria-hidden="true">{day.getDate()}</span>;
            const { visits, total, available } = getDay(key);
            const full = total > 0 && available === 0;
            return <button key={key} type="button" className={[
              "ag-yr-day", calendarCell, key === today && "is-today", (day.getDay() === 0 || day.getDay() === 6) && "is-weekend",
              full && "is-full", !full && visits.length > 0 && "has-events",
            ].filter(Boolean).join(" ")}
              aria-label={`Abrir mês de ${displayScheduleDate(key)}, ${visits.length} agendamento(s) neste dia`}
              aria-current={key === today ? "date" : undefined} onClick={() => onOpenMonth(key)}>{day.getDate()}</button>;
          })}
        </div>
      </div>;
    })}
  </div>;
}
