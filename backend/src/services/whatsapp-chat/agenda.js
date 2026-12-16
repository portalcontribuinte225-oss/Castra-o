import { scheduleDate, displayScheduleDate } from "../../../../shared/schedule-contract.js";
import { loadAgenda } from "../whatsapp-flow/screen-schedule.js";
import { choice, prompt } from "./prompts.js";

export async function dates(ctx, warning = "") {
  const { chat } = ctx.progress;
  const procedure = ctx.catalog.requestTypes.find(type => type.id === chat.animal?.requestTypeIds?.[0]);
  const heading = procedure ? "*" + procedure.name + "*" : "";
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
