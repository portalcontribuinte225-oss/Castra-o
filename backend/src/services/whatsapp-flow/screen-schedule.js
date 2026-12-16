import { ScheduleKind, displayScheduleDate, scheduleDate, scheduleLocalDate } from "../../../../shared/schedule-contract.js";
import { FlowScreen } from "./flow-contract.js";
import { flowOptions } from "./flow-catalog.js";
import { NEXT_BUTTON, notice, screen, shownText, text } from "./flow-response.js";

const MONTHS_OFFERED = 6;
const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const NO_VACANCY_TEXT = "No momento não há datas com vagas para todos os animais.";

const isoDay = (date) => date.toISOString().slice(0, 10);
const addMonths = (month, count) => { const [year, value] = month.split("-").map(Number); const date = new Date(Date.UTC(year, value - 1 + count, 1)); return isoDay(date).slice(0, 7); };
const lastDayOf = (month) => { const [year, value] = month.split("-").map(Number); return isoDay(new Date(Date.UTC(year, value, 0))); };
const addDays = (date, count) => isoDay(new Date(Date.parse(`${date}T00:00:00Z`) + count * 86400000));
// The agenda is read in windows of at most 93 days.
const WINDOW_DAYS = 92;

// The slot an occurrence offers to all the animals of the request: the first with room for all of them.
const slotForAll = (day, count) => (day.active === false ? null : (day.slots || []).find((slot) => slot.remaining >= count) || null);

// The window of the agenda: from the chosen month (never before today) to the end of the second month after it, as on the site.
export async function loadAgenda(ctx, months = 3) {
  const { client, catalog, progress, deps } = ctx;
  const today = scheduleLocalDate(deps.now());
  const currentMonth = today.slice(0, 7);
  const chosen = MONTH_PATTERN.test(progress.schedule?.month || "") && progress.schedule.month >= currentMonth ? progress.schedule.month : currentMonth;
  const from = `${chosen}-01` < today ? today : `${chosen}-01`;
  const to = lastDayOf(addMonths(chosen, months - 1));
  const { days } = await deps.getAvailability(client, { municipalityId: catalog.municipalityId, from, to });
  const count = Math.max((progress.animals || []).length, 1);
  const open = days.filter((day) => scheduleDate(day.date) >= today && slotForAll(day, count));
  return { today, currentMonth, chosen, from, to, days, open, count };
}

// The occurrences of a date with room for all the animals, and the one the person picked (implicit when the date has only one).
function occurrencesOn(agenda, date, occurrenceKey = "") {
  const options = agenda.open.filter((day) => scheduleDate(day.date) === date);
  const picked = options.find((day) => occurrenceKey && day.occurrenceKey === occurrenceKey) || (options.length === 1 ? options[0] : null);
  return { options, picked };
}

function singleSlotText(day, count) {
  const slot = slotForAll(day, count);
  return [day.locationName, slot.time, slot.remaining === 1 ? "1 vaga" : `${slot.remaining} vagas`].filter(Boolean).join(" · ");
}

export function agendaMonths(currentMonth) {
  return Array.from({ length: MONTHS_OFFERED }, (_, index) => addMonths(currentMonth, index))
    .map((month) => ({ id: month, title: `${MONTH_NAMES[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}` }));
}

function renderAgenda(ctx, agenda, { screenName = FlowScreen.SCHEDULE, message = "", button = NEXT_BUTTON } = {}) {
  const { catalog, progress } = ctx;
  const openDates = new Set(agenda.open.map((day) => scheduleDate(day.date)));
  const unavailable = [];
  for (let date = agenda.from; date <= agenda.to; date = isoDay(new Date(Date.parse(`${date}T00:00:00Z`) + 86400000))) {
    if (!openDates.has(date)) unavailable.push(date);
  }
  const date = openDates.has(progress.schedule?.date) ? progress.schedule.date : "";
  const { options } = occurrencesOn(agenda, date);
  const campaigns = [...new Set(agenda.open.filter((day) => day.kind === ScheduleKind.CAMPAIGN).map((day) => displayScheduleDate(day.date).slice(0, 5)))];
  const months = agendaMonths(agenda.currentMonth);
  const withoutVacancy = openDates.size === 0;
  return screen(screenName, {
    ...(progress.scheduleFirst && screenName === FlowScreen.SCHEDULE ? {
      slot_visible: options.length === 1,
      slot_text: options.length === 1 ? singleSlotText(options[0], agenda.count) : " ",
    } : {}),
    ...notice(message || (withoutVacancy && progress.scheduleFirst ? "Escolha outro mês para consultar as vagas." : withoutVacancy ? "Escolha outro mês acima ou, para diminuir os animais, toque na seta ← e remova algum na lista." : "")),
    meses: flowOptions(months), init_mes: agenda.chosen,
    calendario_visivel: !withoutVacancy, min_date: agenda.from, max_date: agenda.to, datas_indisponiveis: unavailable, init_schedule: date,
    mutiroes_texto: shownText(campaigns.length ? `Mutirões com vagas: ${campaigns.join(", ")}.` : ""), mutiroes_visivel: campaigns.length > 0,
    locais: flowOptions(options.map((day) => {
      const slot = slotForAll(day, agenda.count);
      return { id: day.occurrenceKey, title: day.locationName || "Local de atendimento", description: `${slot.time} · ${slot.remaining} ${slot.remaining === 1 ? "vaga" : "vagas"}` };
    })),
    locais_visivel: options.length > 1,
    sem_vagas_visivel: withoutVacancy, sem_vagas_texto: NO_VACANCY_TEXT,
    contato_texto: shownText(agenda.days.length === 0 && catalog.municipality.contact ? `Fale com a prefeitura: ${catalog.municipality.contact}` : ""),
    botao: button,
  });
}

export async function renderSchedule(ctx, options) {
  return renderAgenda(ctx, await loadAgenda(ctx), options);
}

export async function changeScheduleMonth(ctx, options) {
  const month = text(ctx.payload.mes);
  ctx.progress.schedule = { month: MONTH_PATTERN.test(month) ? month : "", date: "" };
  return renderSchedule(ctx, options);
}

export async function changeScheduleDate(ctx, options) {
  const date = scheduleDate(text(ctx.payload.schedule));
  ctx.progress.schedule = { ...(ctx.progress.schedule || {}), date };
  return renderSchedule(ctx, options);
}

// Whether the municipality has any day of attendance in the months the screen offers: only then the Flow ends for lack of agenda.
async function agendaHasDays(ctx) {
  const today = scheduleLocalDate(ctx.deps.now());
  const end = lastDayOf(addMonths(today.slice(0, 7), MONTHS_OFFERED - 1));
  for (let from = today; from <= end; from = addDays(from, WINDOW_DAYS + 1)) {
    const to = addDays(from, WINDOW_DAYS) < end ? addDays(from, WINDOW_DAYS) : end;
    const { days } = await ctx.deps.getAvailability(ctx.client, { municipalityId: ctx.catalog.municipalityId, from, to });
    if (days.length) return true;
  }
  return false;
}

// The chosen date and place, kept for the request; null (with the screen to answer) when it does not hold all the animals.
export async function bookSchedule(ctx, options, { onUnavailable }) {
  const { payload, progress } = ctx;
  const date = scheduleDate(text(payload.schedule));
  progress.schedule = { ...(progress.schedule || {}), date };
  const agenda = await loadAgenda(ctx);
  if (!agenda.days.length) {
    if (!(await agendaHasDays(ctx))) return { response: onUnavailable() };
    return { response: renderAgenda(ctx, agenda, { ...options, message: "Não há atendimento neste período. Escolha outro mês acima." }) };
  }
  const { options: places, picked } = occurrencesOn(agenda, date, text(payload.scheduleOccurrenceKey));
  if (!picked) {
    const message = places.length > 1 ? "Escolha o local desta data." : "Escolha uma data com vagas suficientes para todos os animais.";
    return { response: renderAgenda(ctx, agenda, { ...options, message }) };
  }
  progress.booking = {
    date: picked.date, occurrenceKey: picked.occurrenceKey, slotTime: slotForAll(picked, agenda.count).time,
    locationName: picked.locationName || "", locationAddress: picked.locationAddress || "", addressUrl: picked.addressUrl || "",
  };
  return { booked: true };
}

// Whether the booking still holds all the animals (checked again right before sending).
export async function bookingStillOpen(ctx) {
  const { progress } = ctx;
  if (!progress.booking) return false;
  progress.schedule = { ...(progress.schedule || {}), date: scheduleDate(progress.booking.date), month: scheduleDate(progress.booking.date).slice(0, 7) };
  const agenda = await loadAgenda(ctx);
  const day = agenda.open.find((item) => item.occurrenceKey === progress.booking.occurrenceKey && scheduleDate(item.date) === scheduleDate(progress.booking.date));
  if (!day) return false;
  if (progress.chat) return day.slots.some(slot => slot.time === progress.booking.slotTime && slot.remaining >= agenda.count) && (day.locationName || "") === progress.booking.locationName && (day.locationAddress || "") === progress.booking.locationAddress;
  progress.booking.slotTime = slotForAll(day, agenda.count).time;
  return true;
}
