import { FlowScreen, MAX_FIELD_ERROR } from "./flow-contract.js";

// A hidden text of the Flow cannot be blank: "-" stands in for it.
const HIDDEN_TEXT = "-";

export const NEXT_BUTTON = "Próximo";
export const RETRY_NOTICE = "Não conseguimos carregar agora. Toque em Tentar novamente.";
export const RETRY_BUTTON = "Tentar novamente";
const FLOW_SCREENS = new Set(Object.values(FlowScreen));
const ERROR_TYPES = new Set(["Error", "TypeError", "ReferenceError", "RangeError", "SyntaxError", "AbortError", "TimeoutError"]);

export function retryOptions({ screen, session }, cause, error) {
  const screenName = screen || session.screen;
  const failure = error?.cause ?? error;
  const source = typeof failure?.stack === "string"
    ? /\n[ \t]+at [^\n]*[\\/]backend[\\/]src[\\/]([A-Za-z0-9_./\\-]+\.js:\d+:\d+)\b/.exec(failure.stack)?.[1]?.replace(/\\/g, "/")
    : undefined;
  console.warn("[whatsapp-flow] Tentar novamente", {
    cause,
    screen: FLOW_SCREENS.has(screenName) ? screenName : undefined,
    preview: session.preview === true,
    session: /^[0-9a-f]{64}$/.test(session.tokenHash ?? "") ? session.tokenHash.slice(0, 12) : undefined,
    errorType: ERROR_TYPES.has(failure?.name) ? failure.name : "Error",
    status: Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : undefined,
    sqlState: typeof failure?.code === "string" && /^[0-9A-Z]{5}$/.test(failure.code) ? failure.code : undefined,
    source,
  });
  return { message: RETRY_NOTICE, button: RETRY_BUTTON };
}

// The notice band every screen that is not terminal carries.
export function notice(text = "") {
  const value = String(text || "").trim();
  return { aviso: value || HIDDEN_TEXT, aviso_visivel: Boolean(value) };
}

// An unset initial value leaves the field untouched in the Flow.
export function screen(name, data) {
  const entries = Object.entries(data).filter(([key, value]) => (
    !key.startsWith("init_") || (value != null && value !== "" && (!Array.isArray(value) || value.length > 0))
  ));
  return { screen: name, data: Object.fromEntries(entries) };
}

// The short error under a field (the Meta allows 30 characters); the full message goes in the notice.
export const fieldError = (text) => String(text || "").slice(0, MAX_FIELD_ERROR);

// A text the Flow shows that may be empty when it is hidden.
export const shownText = (text) => String(text || "").trim() || HIDDEN_TEXT;

export const text = (value) => (typeof value === "string" ? value.trim() : "");
