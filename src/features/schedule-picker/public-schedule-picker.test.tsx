import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { PublicSchedulePicker } from "./public-schedule-picker";
import { PublicAppointmentPicker, publicDateOccurrences } from "./public-appointment-picker";
import { ScheduleSlotDialog } from "./schedule-slot-dialog";
import { ScheduleKind } from "../../../shared/schedule-contract.js";

afterEach(() => {
  vi.useRealTimers();
});

it("shows the offered time and its remaining vacancies on separate lines", () => {
  // The calendar opens on the current month: "today" is set to the start of the month of the day.
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12, 0, 0));
  const day = {
    id: "dia-teste",
    date: "15/06/2099",
    vacancies: 10,
    remaining: 10,
    startTime: "08:00",
    occurrenceKey: "15/06/2099",
    slots: [{ time: "08:00", vacancies: 1, remaining: 1 }, { time: "09:00", vacancies: 9, remaining: 9 }],
  };
  const html = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[day]} onSelect={() => {}} />);
  expect(html).toContain('<small><span class="tw:block">08:00</span> <span class="tw:block">1 vaga</span></small>');
  expect(html).not.toContain("10 vagas");
});

it("shows the remaining vacancies at each offered location for the full group of animals", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const date = "15/06/2099";
  const scheduleDays = [
    { date, occurrenceKey: "first", locationName: "Unidade A", vacancies: 10, remaining: 10,
      slots: [{ time: "08:00", vacancies: 1, remaining: 1 }, { time: "09:00", vacancies: 9, remaining: 9 }] },
    { date, occurrenceKey: "second", locationName: "Unidade B", vacancies: 6, remaining: 5,
      slots: [{ time: "10:00", vacancies: 3, remaining: 3 }, { time: "11:00", vacancies: 3, remaining: 2 }] },
  ];
  const html = renderToStaticMarkup(
    <PublicSchedulePicker scheduleDays={scheduleDays} selectedDate={date} selectedOccurrenceKey="first" animalCount={2} onSelect={() => {}} />,
  );
  expect(html).toContain("Unidade A · 09:00 · 9 vagas");
  expect(html).toContain("Unidade B · 10:00 · 3 vagas");
});

it("keeps the queried month for the calendars that display the full schedule", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const html = renderToStaticMarkup(<PublicSchedulePicker rangeStart="2099-11-01" onSelect={() => {}} />);
  expect(html).toContain("Novembro 2099");
  expect(html).not.toContain("Junho 2099");
});

it("exposes the collapsed month selector when multiple months are available", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const scheduleDays = ["15/06/2099", "15/07/2099"].map((date) => ({
    date, occurrenceKey: date, vacancies: 1, remaining: 1,
  }));
  const html = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={scheduleDays} onSelect={() => {}} />);
  expect(html).toMatch(/<button[^>]*class="sched-month-trigger"[^>]*aria-expanded="false"/);
});

it("puts campaign slots in a dialog and disables ranges that cannot fit the full group", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const day = {
    id: "stop", occurrenceKey: "stop", kind: ScheduleKind.CAMPAIGN, date: "05/06/2099", locationName: "Centro",
    locationAddress: "Praça Central", locationCep: "88820001", addressUrl: "https://example.com/mapa",
    active: true, vacancies: 8, remaining: 4, slots: [
      { time: "08:00", endTime: "10:00", vacancies: 4, remaining: 1 },
      { time: "10:00", endTime: "12:00", vacancies: 4, remaining: 3 },
    ],
  };
  const calendar = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[day]} selectedDate={day.date}
    selectedOccurrenceKey={day.occurrenceKey} onSelect={() => {}} pickSlot groupByLocation animalCount={2} />);
  expect(calendar).toContain("3 vagas");
  expect(calendar).not.toContain("10:00");

  const fields = renderToStaticMarkup(<ScheduleSlotDialog days={[day]} animalCount={2} selectedOccurrenceKey="" selectedTime=""
    continueLabel="Continuar para dados do animal" onClose={() => {}} onContinue={() => {}} />);
  expect(fields).toContain('role="dialog" aria-modal="true"');
  expect(fields).toContain("05/06/2099");
  expect(fields).toContain("Centro");
  expect(fields).toContain("Praça Central · CEP 88820-001");
  expect(fields).toContain('href="https://example.com/mapa"');
  expect(fields).not.toContain("<select");
  expect(fields).toMatch(/<button[^>]*disabled=""[^>]*><span>08:00–10:00<\/span><span>1 vaga<\/span>/);
  expect(fields).toMatch(/<button(?![^>]*disabled="")[^>]*><span>10:00–12:00<\/span><span>3 vagas<\/span>/);

  const splitSlots = { ...day, slots: day.slots.map((slot) => ({ ...slot, remaining: 1 })) };
  const unavailable = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[splitSlots]} onSelect={() => {}}
    pickSlot groupByLocation animalCount={2} />);
  expect(unavailable).toContain("Nenhum horário disponível com vagas suficientes para a solicitação.");
  expect(unavailable).not.toContain("calendar-availability");
  expect(unavailable).not.toContain("Junho 2099");
});

it("keeps same-day BusCão occurrences scoped to the selected stop and shows the fixed location in the regular calendar", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const day = { id: "centro", occurrenceKey: "centro", date: "05/06/2099", active: true, locationName: "Centro",
    vacancies: 1, remaining: 1, slots: [{ time: "08:00", vacancies: 1, remaining: 1 }] };
  const other = { ...day, id: "vila", occurrenceKey: "vila", locationName: "Vila Nova", date: "06/06/2099" };
  const calendar = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[day, other]} selectedDate={day.date}
    selectedOccurrenceKey={day.occurrenceKey} selectedTime="08:00" onSelect={() => {}} groupByLocation pickSlot />);
  expect(calendar).toMatch(/Paradas do BusCão.*aria-pressed="true"[^>]*><span[^>]*>Centro.*Vila Nova.*schedule-picker-calendar/);
  expect(calendar).toContain("tw:auto-rows-fr tw:grid-cols-1");
  expect(calendar).toMatch(/<button[^>]*disabled=""[^>]*><strong>06<\/strong><small>Sem atendimento/);
  const sameDate = { ...other, date: day.date };
  const later = { ...day, id: "centro-tarde", occurrenceKey: "centro-tarde" };
  expect(publicDateOccurrences([day, sameDate, later], day.date, day.occurrenceKey, true)).toEqual([day, later]);

  const fixed = renderToStaticMarkup(<PublicAppointmentPicker days={[day]} kind={ScheduleKind.REGULAR}
    selectedDate="" selectedOccurrenceKey="" selectedTime="" animalCount={1} continueLabel="Continuar"
    onSelect={() => {}} onContinue={() => {}} />);
  expect(fixed).toContain("Agenda Normal · Local fixo");
  expect(fixed).toContain("Centro");
  expect(fixed).not.toContain("Paradas do BusCão");
});

it("starts at the earliest usable month and excludes months without a single slot for the group", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 15, 12));
  const day = (date: string, vacancies: number[], active = true) => ({
    date, id: date, occurrenceKey: date, active,
    slots: vacancies.map((remaining, index) => ({ time: `10:${index}0`, remaining })),
  });
  const usable = day("01/09/2099", [2]);
  const days = [usable, day("09/06/2099", [3]), day("20/07/2099", [1, 1]), day("20/08/2099", [4], false)];
  const html = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={days} rangeStart="2099-06-01" animalCount={2} onSelect={() => {}} pickSlot />);
  expect(html).toContain("Setembro 2099");
  expect(html).toContain("2 vagas");
  expect(html).not.toContain("aria-expanded");
  expect(html).not.toMatch(/Junho|Julho|Agosto/);
});

it("restores the month of a valid appointment and falls back when its slot stops fitting", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 15, 12));
  const first = { date: "21/06/2099", occurrenceKey: "first", slots: [{ time: "08:00", remaining: 2 }] };
  const later = { date: "03/09/2099", occurrenceKey: "later", slots: [{ time: "08:00", remaining: 1 }, { time: "09:00", remaining: 3 }] };
  const render = (selectedTime: string) => renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[later, first]}
    selectedDate={later.date} selectedOccurrenceKey={later.occurrenceKey} selectedTime={selectedTime} animalCount={2} pickSlot onSelect={() => {}} />);
  expect(render("09:00")).toMatch(/aria-expanded="false"[^>]*>.*Setembro 2099/);
  expect(render("08:00")).toMatch(/aria-expanded="false"[^>]*>.*Junho 2099/);
});

it("lists BusCão stops with an eligible slot and selects the single available one", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const booked = { date: "05/06/2099", occurrenceKey: "booked", locationName: "Centro", slots: [{ time: "10:00", remaining: 1 }] };
  const offered = { ...booked, occurrenceKey: "offered", locationName: "Aurora", slots: [{ time: "10:00", remaining: 2 }] };
  const html = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[booked, offered]} groupByLocation pickSlot animalCount={2} onSelect={() => {}} />);
  expect(html).not.toContain("Centro");
  expect(html).toMatch(/aria-pressed="true"[^>]*><span[^>]*>Aurora/);
  expect(html).toContain("2 vagas");
});
