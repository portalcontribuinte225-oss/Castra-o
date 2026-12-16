import { randomBytes } from "node:crypto";
import { rotateChatToken } from "../../repositories/whatsapp-chat.js";
import { flowMessageContent } from "../whatsapp-flow/flow-message.js";
import { hashFlowToken } from "../whatsapp-flow/flow-session.js";
import { scheduleDate, displayScheduleDate } from "../../../../shared/schedule-contract.js";
import { loadAgenda } from "../whatsapp-flow/screen-schedule.js";
import { choice, prompt } from "./prompts.js";

export async function closeCalendar(ctx) {
  await rotateChatToken(ctx.client, ctx.session, hashFlowToken(randomBytes(32).toString("base64url")));
  delete ctx.progress.chat.calendar;
}

async function invite(ctx, flowId, heading, warning) {
  const { chat } = ctx.progress;
  const token = randomBytes(32).toString("base64url");
  await rotateChatToken(ctx.client, ctx.session, hashFlowToken(token));
  chat.step = "calendar";
  chat.calendar = { id: flowId };
  chat.answers = {};
  chat.options = [];
  const text = [heading, warning, "📅 Escolha o dia, o horário e o local. Depois, continue o cadastro aqui na conversa.",
    "A vaga só fica reservada quando você enviar o pedido."].filter(Boolean).join("\n\n");
  const content = flowMessageContent({ flowId, token });
  content.interactive.body.text = text;
  content.interactive.footer = { text: "Digite LISTA para ver as datas ou MENU para recomeçar." };
  Object.assign(content.interactive.action.parameters, { mode: "draft", flow_cta: "Escolher data e hora" });
  return { content, text };
}

export async function dates(ctx, warning = "", list = false) {
  const { chat } = ctx.progress;
  const procedure = ctx.catalog.requestTypes.find(type => type.id === chat.animal?.requestTypeIds?.[0]);
  const heading = procedure ? "*" + procedure.name + "*" : "";
  if (list) chat.calendarList = true;
  if (!chat.calendarList && ctx.calendar) {
    const active = await ctx.calendar();
    if (active.enabled && active.phoneNumberId === chat.to) return invite(ctx, active.id, heading, warning);
  }
  if (chat.calendar) await closeCalendar(ctx);
  const { open, chosen, currentMonth } = await loadAgenda(ctx);
  const days = new Set(open.map(day => scheduleDate(day.date)));
  const rows = Array.from(days).sort().map(date => choice(date, displayScheduleDate(date)));
  if (chosen === currentMonth) rows.push(choice("later", "Próximos 3 meses"));
  else rows.push(choice("now", "Primeiros 3 meses"));
  return prompt(chat, "date", [heading, warning, days.size ? "Em qual dia você pode levar o animal? A vaga fica reservada quando você enviar o pedido." :
    "Sem vagas neste período. Consulte o outro período ou toque em Início."].filter(Boolean).join("\n"), rows);
}

export async function slots(ctx, date) {
  if (date === "later" || date === "now") {
    const { currentMonth } = await loadAgenda(ctx);
    const next = new Date(currentMonth + "-01T00:00:00Z");
    next.setUTCMonth(next.getUTCMonth() + 3);
    ctx.progress.schedule = { month: date === "later" ? next.toISOString().slice(0, 7) : currentMonth };
    return dates(ctx);
  }
  const { open } = await loadAgenda(ctx);
  const rows = open.filter(day => scheduleDate(day.date) === date).flatMap(day =>
    day.slots.filter(s => s.remaining > 0).map(s => choice({
      date: day.date, occurrenceKey: day.occurrenceKey, slotTime: s.time, locationName: day.locationName || "",
      locationAddress: day.locationAddress || "", addressUrl: day.addressUrl || "",
    }, s.time || "Por ordem de chegada", [day.locationName, day.locationAddress, s.remaining + " vaga(s)"].filter(Boolean).join(" · "))));
  if (!rows.length) return dates(ctx, "Essa data ficou sem vagas.");
  rows.push(choice("change", "Outra data"));
  return prompt(ctx.progress.chat, "slot", displayScheduleDate(date) + " • Qual horário você prefere? Confira o local.", rows);
}
