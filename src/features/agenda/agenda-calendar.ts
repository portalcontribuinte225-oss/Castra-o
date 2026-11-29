import { scheduleDate } from "../../../shared/schedule-contract.js";
import { formatScheduleDate } from "../../domain";

export type AgendaViewMode = "month" | "week" | "day" | "year" | "list";
export type CalendarRange = { from: string; to: string };

export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export function calendarDate(value: string) {
  const [year, month, day] = scheduleDate(value).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export const calendarKey = (date: Date) => scheduleDate(formatScheduleDate(date));
export const addCalendarDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
export const startOfCalendarWeek = (date: Date) => addCalendarDays(date, -date.getDay());

export function moveAgendaDate(date: Date, view: AgendaViewMode, steps: number) {
  if (view === "day") return addCalendarDays(date, steps);
  if (view === "week") return addCalendarDays(date, steps * 7);
  if (view === "year") return new Date(date.getFullYear() + steps, date.getMonth(), 1);
  return new Date(date.getFullYear(), date.getMonth() + steps, 1);
}

export function agendaRange(date: Date, view: AgendaViewMode): CalendarRange {
  if (view === "day") return { from: calendarKey(date), to: calendarKey(date) };
  if (view === "week") {
    const start = startOfCalendarWeek(date);
    return { from: calendarKey(start) || calendarKey(date), to: calendarKey(addCalendarDays(start, 6)) || calendarKey(date) };
  }
  const year = date.getFullYear();
  const month = date.getMonth();
  if (view === "year") return { from: calendarKey(new Date(year, 0, 1)), to: calendarKey(new Date(year, 11, 31)) };
  return { from: calendarKey(new Date(year, month, 1)), to: calendarKey(new Date(year, month + 1, 0)) };
}

export function monthGrid(year: number, month: number) {
  const start = startOfCalendarWeek(new Date(year, month, 1));
  const last = new Date(year, month + 1, 0);
  const end = addCalendarDays(last, 6 - last.getDay());
  const days: Date[] = [];
  for (let day = start; day <= end; day = addCalendarDays(day, 1)) days.push(day);
  return days;
}

export function dateHeading(value: string) {
  const date = calendarDate(value);
  return `${date.getDate()} de ${MONTHS[date.getMonth()]} de ${date.getFullYear()}`;
}
