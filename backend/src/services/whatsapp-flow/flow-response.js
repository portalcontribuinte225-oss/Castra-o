import { MAX_FIELD_ERROR } from "./flow-contract.js";

// A hidden text of the Flow cannot be blank: "-" stands in for it.
const HIDDEN_TEXT = "-";

export const RETRY_NOTICE = "Não conseguimos carregar agora. Toque em Tentar novamente.";
export const RETRY_BUTTON = "Tentar novamente";

// The notice band every screen that is not terminal carries.
export function notice(text = "") {
  const value = String(text || "").trim();
  return { aviso: value || HIDDEN_TEXT, aviso_visivel: Boolean(value) };
}

// A screen and all the data it declares.
export const screen = (name, data) => ({ screen: name, data });

// The short error under a field (the Meta allows 30 characters); the full message goes in the notice.
export const fieldError = (text) => String(text || "").slice(0, MAX_FIELD_ERROR);

// A text the Flow shows that may be empty when it is hidden.
export const shownText = (text) => String(text || "").trim() || HIDDEN_TEXT;

export const text = (value) => (typeof value === "string" ? value.trim() : "");
