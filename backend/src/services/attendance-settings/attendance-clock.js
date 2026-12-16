import { AttendanceNotice as N } from "../../../../shared/attendance-automation-contract.js";
import { weekdayNames } from "../../../../shared/attendance-hours-contract.js";

const DAY = 86_400_000;
const MINUTE = 60_000;
const formatters = new Map();

// Compare dates and shifts on the same local calendar. Brazilian zones use fixed offsets for current dates.
function localTime(instant, timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }));
  }
  const parts = Object.fromEntries(formatters.get(timeZone).formatToParts(instant).map(({ type, value }) => [type, value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) + instant.getTime() % MINUTE;
}

const midnight = (time) => Math.floor(time / DAY) * DAY;
const isoDay = (time) => new Date(time).toISOString().slice(0, 10);
const offset = (time) => (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE;
const holiday = (hours, date) => hours.holidays.find(({ start, end }) => date >= start && date <= end);

function shifts(day) {
  if (!day.open) return [];
  return day.breakStart ? [[day.start, day.breakStart], [day.breakEnd, day.end]] : [[day.start, day.end]];
}

export function absenceReason(hours, now) {
  if (!hours.enabled) return null;
  const local = localTime(now, hours.timeZone);
  if (holiday(hours, isoDay(local))) return N.HOLIDAY;
  const day = hours.weekdays[new Date(local).getUTCDay()];
  const time = local - midnight(local);
  if (!day.open || time < offset(day.start) || time >= offset(day.end)) return N.CLOSED_HOURS;
  return day.breakStart && time >= offset(day.breakStart) && time < offset(day.breakEnd) ? N.BREAK : null;
}

export function scheduleVariables(hours, now) {
  if (!hours.enabled) return { horario: "24 horas", retorno: "atendimento contínuo" };
  const horario = hours.weekdays.flatMap((day, index) => day.open
    ? [weekdayNames[index] + " " + shifts(day).map(([a, b]) => a + "–" + b).join(" e ")] : []).join(", ");
  const local = localTime(now, hours.timeZone);
  let date = midnight(local);
  // Jump over full recess periods, even if the municipality entered overlapping ones.
  for (let i = 0; i < 8 * (hours.holidays.length + 1); i++) {
    const closed = holiday(hours, isoDay(date));
    if (closed) {
      date = Date.parse(closed.end) + DAY;
      continue;
    }
    for (const [start] of shifts(hours.weekdays[new Date(date).getUTCDay()])) {
      if (date + offset(start) > local) return { horario, retorno: isoDay(date).split("-").reverse().join("/") + " às " + start };
    }
    date += DAY;
  }
  return { horario, retorno: "data a confirmar" };
}

export function elapsedMs(start, end, { hours, inactivity }) {
  if (end <= start) return 0;
  const business = hours.enabled && inactivity.businessOnly;
  if (!business && (!inactivity.skipHolidays || !hours.holidays.length)) return end - start;
  const from = localTime(start, hours.timeZone);
  const to = localTime(end, hours.timeZone);
  let total = 0;
  for (let date = midnight(from); date < to; date += DAY) {
    if (inactivity.skipHolidays && holiday(hours, isoDay(date))) continue;
    const periods = business ? shifts(hours.weekdays[new Date(date).getUTCDay()]) : [["00:00", "24:00"]];
    for (const [a, b] of periods) total += Math.max(0, Math.min(to, date + offset(b)) - Math.max(from, date + offset(a)));
  }
  return total;
}
