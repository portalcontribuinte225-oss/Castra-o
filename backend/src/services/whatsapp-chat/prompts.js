import { randomUUID } from "node:crypto";

const PAGE_SIZE = 8;
const clip = (value, max) => value.length > max ? value.slice(0, max - 1) + "…" : value;
export const choice = (value, title, description = "") => ({ value, title, description });

// Keep long titles and per-option details visible by using a list when buttons would lose information.
export function replyButtons(rows) {
  if (!rows.length || rows.length > 3 || rows.some(row => row.title.length > 20 || row.description)) return null;
  return rows.map(({ id, title }) => ({ type: "reply", reply: { id, title } }));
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
  const offset = page * PAGE_SIZE;
  const visible = options.slice(offset, offset + PAGE_SIZE);
  if (page > 0) visible.push({ page: page - 1, title: "← Anteriores" });
  if (offset + PAGE_SIZE < options.length) visible.push({ page: page + 1, title: "Mais opções →" });
  chat.answers = {};
  if (!visible.length) return { content: { type: "text", text: { body: text, preview_url: false } }, text };
  const rows = visible.map(item => {
    const id = "pa_" + randomUUID();
    chat.answers[id] = item;
    const title = clip(item.title, 24);
    const description = clip([title !== item.title ? item.title : "", item.description].filter(Boolean).join(" · "), 72);
    return { id, title, ...(description ? { description } : {}) };
  });
  const buttons = replyButtons(rows);
  const action = buttons ? { buttons }
    : { button: "Ver opções", sections: [{ rows }] };
  const interactive = { type: buttons ? "button" : "list", body: { text }, action, footer: { text: "MENU para voltar ao início" } };
  return { content: { type: "interactive", interactive }, text };
}

export function readAnswer(chat, input) {
  const item = Object.hasOwn(chat.answers, input.id) ? chat.answers[input.id] : null;
  if (item?.page != null) return { repeat: display(chat, item.page) };
  if (item) return { value: item.value };
  if (input.id) return { repeat: display(chat, chat.page, "Essa opção expirou. Use a mensagem mais recente.") };
  if (chat.options.length && chat.step !== "name") {
    return { repeat: display(chat, chat.page, "Toque em uma das opções abaixo.") };
  }
  if (input.text) return { value: input.text };
  return { repeat: display(chat) };
}
