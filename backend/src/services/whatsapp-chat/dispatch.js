import { AttendanceMenuFixedOption as Fixed } from "../../../../shared/attendance-settings-contract.js";
import { chatAnswer, currentChat } from "../../repositories/whatsapp-chat.js";
import { deleteUnfinishedFlowSession, saveFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { textMessageContent } from "../whatsapp-cloud-messages.js";
import { endMessage } from "./prompts.js";
import { createFlowSession, hashFlowToken } from "../whatsapp-flow/flow-session.js";
import { FUNDAI_FLOW_ID } from "../whatsapp-flow/flow-contract.js";
import { GALLERY_CHOICE_PREFIX, visibleMenu } from "../attendance-settings/direct-procedures.js";
import { adoptionGalleryReply } from "../whatsapp-start/start-message.js";
import { readConfigValue } from "../../repositories/config-values.js";
import { readAttendanceMenu, ATTENDANCE_SETTINGS_CONFIG_KEY } from "../../../../shared/attendance-settings-contract.js";
import { calendarStatus } from "../whatsapp-flow/calendar-setup.js";
import { advance, begin, startProcedure } from "./registration.js";
import { noticePreference } from "./preferences.js";
import { chatInput, chatPhone } from "./scope.js";

async function prepareChat(client, job, now, dependencies, env) {
  const municipalityId = job.municipality_id;
  const scope = { municipalityId, phone: job.phone, phoneNumberId: job.phone_number_id, now, localPhone: chatPhone(job.phone) };
  const row = await currentChat(client, scope, true);
  const message = await chatAnswer(client, job);
  if (!message) return null;
  const input = chatInput(message);
  if (message.interactive?.type === "nfm_reply") {
    if (row?.progress?.chat?.calendar?.queued !== String(job.source_message_id)) return { skip: true };
    input.calendar = true;
  }
  const phone = chatPhone(job.phone);
  if (row && input.text.toUpperCase() === "PORTAL") {
    await deleteUnfinishedFlowSession(client, { tokenHash: row.token_hash, municipalityId });
    return null;
  }
  const direct = !row && input.id !== Fixed.PROCEDURES;
  if (direct && input.id.startsWith(GALLERY_CHOICE_PREFIX)) {
    // Recheck the current municipal action without starting a registration or loading the procedure catalog.
    const settings = await readConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, client);
    const active = visibleMenu(readAttendanceMenu(settings), []).some(item => item.adoptionGallery && item.id === input.id);
    return (active && adoptionGalleryReply(env)) || endMessage("A página de adoção está indisponível. Toque em Início para ver os serviços.");
  }
  if (direct && !input.id.startsWith("proc:")) return null;
  const tokenHash = row?.token_hash || hashFlowToken((await createFlowSession({
    database: client, municipalityId, phone, now, flowId: FUNDAI_FLOW_ID,
  })).token);
  const resume = row?.progress?.chat?.reception === true;
  const progress = resume ? row.progress : { scheduleFirst: true, chat: { reception: true, from: job.phone, to: job.phone_number_id } };
  const session = { tokenHash, municipalityId, phone, progress };
  const deps = dependencies || (await import("../whatsapp-flow/flow-endpoint.js")).defaultFlowDependencies();
  const catalog = await deps.loadCatalog(client, municipalityId);
  const optedOut = await noticePreference(client, municipalityId, job.phone) === false;
  const ctx = { client, catalog, session, progress, deps, optedOut, atReception: true, calendar: () => calendarStatus(municipalityId, client) };
  let reply;
  if (resume) reply = await advance(ctx, input);
  else if (direct) {
    const settings = await readConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, client);
    const option = visibleMenu(readAttendanceMenu(settings), catalog.requestTypes).find(item => item.id === input.id);
    if (!option?.procedureId || !catalog.species.length || !catalog.neighborhoodNames.length) {
      await deleteUnfinishedFlowSession(client, session);
      return endMessage("Esta opção mudou ou está indisponível. Toque em Início para ver os serviços.");
    }
    reply = await startProcedure(ctx, option.procedureId);
  } else reply = begin(ctx);
  if (!reply) {
    await deleteUnfinishedFlowSession(client, session);
    return endMessage(row ? "Cadastro cancelado. Toque em Início para começar de novo."
      : "O cadastro está indisponível agora. Toque em Início e peça ajuda ao atendente.");
  }
  await saveFlowSession(client, session);
  return reply;
}

// Keep an unexpected registration failure from blocking all outgoing START jobs.
export async function chatReply(client, job, now, { dependencies, env = process.env } = {}) {
  await client.query("SAVEPOINT chat_reply");
  try {
    const reply = await prepareChat(client, job, now, dependencies, env);
    await client.query("RELEASE SAVEPOINT chat_reply");
    return reply;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT chat_reply");
    console.warn("[WhatsApp START] Registration unavailable", { replyId: job.id, status: Number(error.status) || 500 });
    const text = "Não consegui salvar esta etapa. Tente de novo ou digite MENU e peça ajuda ao atendente.";
    return { text, content: textMessageContent(text) };
  }
}
