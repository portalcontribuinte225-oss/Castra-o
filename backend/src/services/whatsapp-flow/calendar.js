import { createHash, randomUUID } from "node:crypto";
import { scheduleDate, scheduleLocalDate } from "../../../../shared/schedule-contract.js";
import { FlowAction, FlowHttpStatus, FlowRefusal, FlowRequestAction, FlowScreen, MAX_FLOW_DROPDOWN_OPTIONS } from "./flow-contract.js";
import { agendaMonths, loadAgenda } from "./screen-schedule.js";
import { flowOptions } from "./flow-catalog.js";
import { notice, screen } from "./flow-response.js";
import { calendarStatus } from "./calendar-setup.js";

function expired() {
  throw Object.assign(new Error("Agenda encerrada."), { status: FlowHttpStatus.INVALID_TOKEN, reason: FlowRefusal.TOKEN_UNKNOWN });
}

function finish(token, receipt) {
  return { screen: "SUCCESS", data: { extension_message_response: { params: { flow_token: token, calendar_receipt: receipt } } } };
}

function optionsFor(agenda, date) {
  return agenda.open.filter(day => scheduleDate(day.date) === date).flatMap(day =>
    day.slots.filter(slot => slot.remaining >= agenda.count).map(slot => {
      const booking = { date: day.date, occurrenceKey: day.occurrenceKey, slotTime: slot.time, locationName: day.locationName || "",
        locationAddress: day.locationAddress || "", addressUrl: day.addressUrl || "" };
      const id = createHash("sha256").update(JSON.stringify(booking)).digest("hex");
      const title = [slot.time || "Por ordem de chegada", day.locationName].filter(Boolean).join(" · ");
      const vacancies = slot.remaining === 1 ? "1 vaga" : slot.remaining + " vagas";
      const description = [vacancies, title.length > 30 && day.locationName, day.locationAddress].filter(Boolean).join(" · ").slice(0, 80);
      return { id, title, description, booking };
    })).sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
}

// Only the server's current occurrence and slot can be selected. No request is submitted by this endpoint.
export async function calendarAnswer({ session, client, action, screen: source, data, token, deps }) {
  const { progress, municipalityId } = session;
  const { chat } = progress;
  const state = chat.calendar;
  if (session.requestId || !chat.reception || chat.step !== "calendar" || !state || state.queued) expired();
  const active = await calendarStatus(municipalityId, client);
  if (!active.enabled || active.id !== state.id || active.phoneNumberId !== chat.to) expired();
  const catalog = await deps.loadCatalog(client, municipalityId);
  if (!catalog.requestTypes.some(type => type.id === chat.animal?.requestTypeIds?.[0])) expired();
  if (state.receipt) return finish(token, state.receipt);
  const months = agendaMonths(scheduleLocalDate(deps.now()).slice(0, 7));
  const command = action === FlowRequestAction.DATA_EXCHANGE && source === FlowScreen.SCHEDULE ? data?.acao : "";
  const target = command === FlowAction.SCHEDULE_MONTH ? data.mes : state.month;
  const month = months.find(item => item.id === target)?.id || months[0].id;
  if (state.month !== month || command === FlowAction.SCHEDULE_MONTH) state.date = "";
  state.month = month;
  const agenda = await loadAgenda({ client, catalog, progress: { ...progress, schedule: { month } }, deps }, 1);
  const dates = new Set(agenda.open.map(day => scheduleDate(day.date)).filter(d => d >= agenda.from && d <= agenda.to));
  const unavailable = [];
  for (let time = Date.parse(agenda.from); time <= Date.parse(agenda.to); time += 86400000) {
    const day = new Date(time).toISOString().slice(0, 10);
    if (!dates.has(day)) unavailable.push(day);
  }
  const selected = scheduleDate(data?.schedule);
  let warning = "";
  if (command === FlowAction.SCHEDULE_DATE) state.date = selected;
  if (!dates.has(state.date)) {
    if (state.date) warning = "Essa data ficou sem vagas. Escolha outra.";
    state.date = "";
  }
  const slots = optionsFor(agenda, state.date);
  const overflow = slots.length > MAX_FLOW_DROPDOWN_OPTIONS;
  if (command === FlowAction.SCHEDULE_CONTINUE) {
    const match = !overflow && selected && state.date === selected && slots.find(s => s.id === data.scheduleOccurrenceKey);
    if (match) {
      state.selected = match.booking;
      state.receipt = randomUUID();
      return finish(token, state.receipt);
    }
    warning ||= state.date ? "Confira os horários disponíveis e escolha novamente." : "Escolha um dia com vaga.";
  }
  if (!dates.size) warning = "Sem vagas neste mês. Escolha outro mês ou volte à conversa e digite LISTA.";
  if (overflow) warning = "Para ver todos os horários, feche o calendário e digite LISTA na conversa.";
  return screen(FlowScreen.SCHEDULE, {
    ...notice(warning), meses: flowOptions(months), init_mes: month, calendario_visivel: dates.size > 0,
    min_date: agenda.from, max_date: agenda.to, datas_indisponiveis: unavailable, init_schedule: state.date,
    locais: flowOptions(overflow ? [] : slots), locais_visivel: !overflow && slots.length > 0,
    botao: dates.size && !overflow ? "Voltar à conversa" : "Consultar vagas",
  });
}
