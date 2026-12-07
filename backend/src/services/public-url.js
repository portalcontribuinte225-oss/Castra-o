import { ServerCredential } from "../../../shared/server-credential-contract.js";
import { readServerCredential } from "./server-credentials.js";

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

// The public address is kept as an origin: no path, query or credentials. Plain http is accepted for a local address only, so a
// published system is always reached over https. Anything else answers empty.
export function publicOrigin(value) {
  let url;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    return "";
  }
  const allowed = url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname));
  return allowed && !url.username && !url.password ? url.origin : "";
}

// The address of the system (APP_PUBLIC_URL) that builds the links and images leaving in messages. Without it they go without them.
export function readPublicUrl(env = process.env) {
  const { value } = readServerCredential(ServerCredential.APP_PUBLIC_URL, (text) => Boolean(publicOrigin(text)), env);
  return { url: value ? publicOrigin(value) : "" };
}

function emailImageOrigin(value) {
  const origin = publicOrigin(value);
  if (!origin.startsWith("https://")) return "";
  const hostname = new URL(origin).hostname.replace(/\.$/, "");
  return LOCAL_HOSTS.includes(hostname) || hostname === "[::1]" ? "" : origin;
}

// Mail clients fetch images outside the app. Use the configured domain first, then the public URL supplied by Render.
export function readEmailImageOrigin(env = process.env) {
  return emailImageOrigin(env?.[ServerCredential.APP_PUBLIC_URL]) || emailImageOrigin(env?.RENDER_EXTERNAL_URL);
}
