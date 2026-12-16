import { randomUUID } from "node:crypto";
import { ATTENDANCE_MENU_MAX_OPTIONS, replyButtons } from "../../../../shared/attendance-settings-contract.js";
import { textMessageContent } from "../whatsapp-cloud-messages.js";

// Reserve one row for Home and two more for pagination on long lists.
const PAGE_SIZE = ATTENDANCE_MENU_MAX_OPTIONS - 3;
const HOME_PREFIX = "pa_home:";
export const isHomeChoice = id => id.startsWith(HOME_PREFIX);
const clip = (value, max) => value.length > max ? value.slice(0, max - 1) + "…" : value;
export const choice = (value, title, description = "") => ({ value, title, description });

function withHome(text, rows, homeId, footer) {
  const choices = [...rows, { id: homeId, title: "🏠 Início" }];
  const buttons = replyButtons(choices);
  const action = buttons ? { buttons } : { button: "Ver opções", sections: [{ rows: choices }] };
  const interactive = { type: buttons ? "button" : "list", body: { text }, action };
  if (footer) interactive.footer = { text: footer };
  return { content: { type: "interactive", interactive }, text };
}

export function endMessage(text) {
  // Do not truncate a receipt, its document list or its tracking link to fit a button.
  if (text.length > 1024) return { content: textMessageContent(text), text };
  return withHome(text, [], HOME_PREFIX + "done");
}

export function prompt(chat, step, body, options = [], page = 0) {
  chat.step = step;
  chat.body = body;
  chat.options = options;
  return display(chat, page);
}

export function display(chat, page = chat.page, warning = "") {
  chat.page = page;
  const text = clip([warning, chat.body].filter(Boolean).join("\n\n"), 1024);
  const { options } = chat;
  const size = options.length < ATTENDANCE_MENU_MAX_OPTIONS ? ATTENDANCE_MENU_MAX_OPTIONS - 1 : PAGE_SIZE;
  const offset = page * size;
  const visible = options.slice(offset, offset + size);
  if (page > 0) visible.push({ page: page - 1, title: "Anteriores" });
  if (offset + size < options.length) visible.push({ page: page + 1, title: "Mais opções" });
  chat.answers = {};
  const rows = visible.map(item => {
    const id = "pa_" + randomUUID();
    chat.answers[id] = item;
    const title = clip(item.title, 24);
    const description = clip([title !== item.title ? item.title : "", item.description].filter(Boolean).join(" · "), 72);
    return { id, title, ...(description ? { description } : {}) };
  });
  // A Home action belongs to this draft only and is never an answer to a question.
  chat.homeId ??= HOME_PREFIX + randomUUID();
  return withHome(text, rows, chat.homeId, "Início apaga o que você preencheu neste pedido.");
}

export function readAnswer(chat, input) {
  const item = Object.hasOwn(chat.answers, input.id) ? chat.answers[input.id] : null;
  if (item?.page != null) return { repeat: display(chat, item.page) };
  if (item) return { value: item.value };
  if (input.id) return { repeat: display(chat, chat.page, "Essa opção expirou. Use a mensagem mais recente.") };
  if (chat.step !== "name" && chat.step !== "tutor") {
    return { repeat: display(chat, chat.page, "Toque em uma das opções abaixo.") };
  }
  if (input.text) return { value: input.text };
  return { repeat: display(chat) };
}
