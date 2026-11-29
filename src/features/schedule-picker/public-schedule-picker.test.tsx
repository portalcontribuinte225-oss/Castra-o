import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { PublicSchedulePicker } from "./public-schedule-picker";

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
  const html = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={[day]} onSelect={() => {}} external />);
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
    <PublicSchedulePicker scheduleDays={scheduleDays} selectedDate={date} selectedOccurrenceKey="first" animalCount={2} onSelect={() => {}} external />,
  );
  expect(html).toContain("Unidade A · 09:00 · 9 vagas");
  expect(html).toContain("Unidade B · 10:00 · 3 vagas");
});

it("starts in the first queried month when the calendar is opened for a later mutirão", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const html = renderToStaticMarkup(<PublicSchedulePicker rangeStart="2099-11-01" onSelect={() => {}} external />);
  expect(html).toContain("Novembro 2099");
  expect(html).not.toContain("Junho 2099");
});

it("exposes the collapsed month selector when multiple months are available", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2099, 5, 1, 12));
  const scheduleDays = ["15/06/2099", "15/07/2099"].map((date) => ({
    date, occurrenceKey: date, vacancies: 1, remaining: 1,
  }));
  const html = renderToStaticMarkup(<PublicSchedulePicker scheduleDays={scheduleDays} onSelect={() => {}} external />);
  expect(html).toMatch(/<button[^>]*class="sched-month-trigger"[^>]*aria-expanded="false"/);
});
