import { WEEKDAY_NAMES, formatDayMonth, formatMonthYear, formatNumber, pluralize } from "../dashboard-format";
import { percent } from "../metric-math";
import { ChartLegend } from "./chart-legend";
import { toInputDate } from "../dashboard-period";
import { ChartEmpty } from "./chart-panel";

export interface CalendarDay {
  date: Date;
  used: number;
  vacancies: number;
  // A day still to come, whose places are still being booked: it is not judged by its occupancy yet.
  ahead?: boolean;
}

// How full an agenda day got: at least 80% of its places, between half and 80%, or under half.
enum OccupancyBand {
  FULL = "full",
  HALF = "half",
  LOW = "low",
}

// Monday first, as the agenda shows the week.
const WEEKDAY_INITIALS = ["S", "T", "Q", "Q", "S", "S", "D"];

function occupancyBand(used: number, vacancies: number): OccupancyBand {
  const share = percent(used, vacancies) ?? 0;
  if (share >= 80) return OccupancyBand.FULL;
  if (share >= 50) return OccupancyBand.HALF;
  return OccupancyBand.LOW;
}

const BAND_LEGEND = [
  { label: "80% ou mais das vagas", color: "var(--dash-good)" },
  { label: "de 50% a 79%", color: "var(--dash-warning)" },
  { label: "menos de 50%", color: "var(--dash-critical)" },
  { label: "À frente, com vagas", color: "var(--dash-track)" },
  { label: "À frente, sem vagas", color: "var(--dash-ahead-full)" },
  { label: "sem agenda", color: "var(--dash-empty-day)" },
];

function describeDay(day: CalendarDay): string {
  const label = `${formatDayMonth(day.date)}, ${WEEKDAY_NAMES[day.date.getDay()].toLowerCase()}`;
  return day.ahead
    ? `${label}: ${pluralize(day.used, "reservada", "reservadas")}, ${pluralize(day.vacancies - day.used, "livre", "livres")} de ${pluralize(day.vacancies, "vaga", "vagas")}`
    : `${label}: ${formatNumber(day.used)} de ${formatNumber(day.vacancies)} vagas ocupadas (${percent(day.used, day.vacancies) ?? 0}%)`;
}

// The months of the period as small calendars, each agenda day coloured by how full it got and every other day left blank.
export function CalendarHeat({ days }: { days: CalendarDay[] }) {
  if (!days.length) return <ChartEmpty text="Nenhum dia de agenda no período." />;
  const months = new Map<string, Map<number, CalendarDay>>();
  days.forEach((day) => {
    const key = toInputDate(day.date).slice(0, 7);
    const month = months.get(key) || new Map<number, CalendarDay>();
    const date = day.date.getDate();
    const previous = month.get(date);
    month.set(date, previous
      ? { ...previous, vacancies: previous.vacancies + day.vacancies, used: previous.used + day.used }
      : day);
    months.set(key, month);
  });
  const orderedMonths = [...months].sort(([left], [right]) => left.localeCompare(right));
  return (
    <figure className="dash-chart">
      <ChartLegend items={BAND_LEGEND} />
      <div className="dash-calendar">
        {orderedMonths.map(([key, monthDays]) => {
          const [year, monthNumber] = key.split("-").map(Number);
          const month = monthNumber - 1;
          const offset = (new Date(year, month, 1).getDay() + 6) % 7;
          const length = new Date(year, month + 1, 0).getDate();
          return (
            <div className="dash-calendar-month" key={key}>
              <strong>{formatMonthYear(new Date(year, month, 1))}</strong>
              <div className="dash-calendar-grid">
                {WEEKDAY_INITIALS.map((initial, index) => <span key={`${initial}-${index}`} className="dash-calendar-weekday" aria-hidden="true">{initial}</span>)}
                {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
                {Array.from({ length }, (_, index) => {
                  const day = monthDays.get(index + 1);
                  if (!day) return <span key={index} className="dash-calendar-day" aria-hidden="true">{index + 1}</span>;
                  const band = day.ahead
                    ? (day.used < day.vacancies ? "ahead" : "ahead-full")
                    : occupancyBand(day.used, day.vacancies);
                  const description = describeDay(day);
                  return (
                    <span key={index} className={`dash-calendar-day is-${band}`} role="img" aria-label={description} title={description}>
                      {index + 1}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
