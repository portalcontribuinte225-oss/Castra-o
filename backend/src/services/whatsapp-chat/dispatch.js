import { AttendanceMenuFixedOption as Fixed } from "../../../../shared/attendance-settings-contract.js";
import { chatAnswer, currentChat } from "../../repositories/whatsapp-chat.js";
import { deleteUnfinishedFlowSession, saveFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { fetchWhatsappMedia, textMessageContent } from "../whatsapp-cloud-messages.js";
import { createFlowSession, hashFlowToken } from "../whatsapp-flow/flow-session.js";
import { FUNDAI_FLOW_ID } from "../whatsapp-flow/flow-contract.js";
import { visibleMenu } from "../attendance-settings/direct-procedures.js";
import { readConfigValue } from "../../repositories/config-values.js";
import { readAttendanceMenu, ATTENDANCE_SETTINGS_CONFIG_KEY } from "../../../../shared/attendance-settings-contract.js";
import { advance, begin, startProcedure } from "./registration.js";
import { chatInput, chatPhone } from "./scope.js";

async function prepareChat(client, job, runtime, now, dependencies) {
  const municipalityId = job.municipality_id;
  const scope = { municipalityId, phone: job.phone, phoneNumberId: job.phone_number_id, now, localPhone: chatPhone(job.phone) };
  const row = await currentChat(client, scope, true);
  const message = await chatAnswer(client, job);
  if (!message) return null;
  const input = chatInput(message);
  const phone = chatPhone(job.phone);
  if (row && input.text.toUpperCase() === "PORTAL") {
    await deleteUnfinishedFlowSession(client, { tokenHash: row.token_hash, municipalityId });
    return null;
  }
  const direct = !row && input.id !== Fixed.PROCEDURES;
  if (direct && !input.id.startsWith("proc:")) return null;
  const tokenHash = row?.token_hash || hashFlowToken((await createFlowSession({
    database: client, municipalityId, phone, now, flowId: FUNDAI_FLOW_ID,
  })).token);
  const progress = row?.progress || { scheduleFirst: true, chat: { from: job.phone, to: job.phone_number_id } };
  const session = { tokenHash, municipalityId, phone, progress };
  const deps = dependencies || (await import("../whatsapp-flow/flow-endpoint.js")).defaultFlowDependencies();
  deps.readChatFile = async id => {
    const file = await fetchWhatsappMedia(runtime, id);
    if (!file.ok) throw new Error("Media unavailable");
    const suffix = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
    return { fileName: "anexo." + (suffix[file.mimeType] || "bin"), bytes: file.buffer };
  };
  const catalog = await deps.loadCatalog(client, municipalityId);
  const ctx = { client, catalog, session, progress, deps };
  let reply;
  if (row) reply = await advance(ctx, input);
  else if (direct) {
    const settings = await readConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, client);
    const option = visibleMenu(readAttendanceMenu(settings), catalog.requestTypes).find(item => item.id === input.id);
    if (!option?.procedureId || !catalog.species.length || !catalog.neighborhoodNames.length) {
      await deleteUnfinishedFlowSession(client, session);
      const text = "Esta opção mudou ou está indisponível. Envie MENU para atualizar os serviços.";
      return { text, content: textMessageContent(text) };
    }
    reply = await startProcedure(ctx, option.procedureId);
  } else reply = begin(ctx);
  if (!reply) {
    await deleteUnfinishedFlowSession(client, session);
    if (!row) return null;
    const text = "Cadastro cancelado. Envie Oi para abrir o menu.";
    return { text, content: textMessageContent(text) };
  }
  await saveFlowSession(client, session);
  return reply;
}

// Keep an unexpected registration failure from blocking all outgoing START jobs.
export async function chatReply(client, job, runtime, now, dependencies) {
  await client.query("SAVEPOINT chat_reply");
  try {
    const reply = await prepareChat(client, job, runtime, now, dependencies);
    await client.query("RELEASE SAVEPOINT chat_reply");
    return reply;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT chat_reply");
    console.warn("[WhatsApp START] Registration unavailable", { replyId: job.id, status: Number(error.status) || 500 });
    return null;
  }
}
