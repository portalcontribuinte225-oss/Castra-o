import { createHash } from "node:crypto";
import { buildAccessUrl } from "../../../../shared/request-access-contract.js";
import { combineRequestFees } from "../../../../shared/request-types-contract.js";
import { displayScheduleDate } from "../../../../shared/schedule-contract.js";
import { publicOrigin, readPublicUrl } from "../public-url.js";
import { FlowScreen, FUNDAI_SLUG, NoticesAnswer } from "../whatsapp-flow/flow-contract.js";
import { renderDeclarationStep, sendDeclaration } from "../whatsapp-flow/screen-submit.js";
import { choice, prompt } from "./prompts.js";
import { dates } from "./agenda.js";
import { receptionDocuments } from "./intake.js";

const cancel = choice("exit", "Cancelar");
const back = choice("review", "Voltar ao resumo");

function terms(ctx) {
  const { animals, booking, tutor, notify } = ctx.progress;
  const animal = animals[0];
  const service = ctx.catalog.requestTypes.find(type => type.id === animal.requestTypeIds[0]);
  const documents = receptionDocuments(ctx.catalog.settings, animals);
  const declaration = renderDeclarationStep(ctx).data.declaracao_texto.replaceAll("**", "*");
  const fee = service ? combineRequestFees([service]) : "Serviço indisponível";
  const summary = [
    "*" + (service?.name || "Pedido") + "* · " + fee,
    [displayScheduleDate(booking.date), booking.slotTime, booking.locationName, booking.locationAddress].filter(Boolean).join(" · "),
    [animal.name || "Sem nome", animal.species, animal.sex, animal.breedDescription || "Sem raça definida"].join(" · "),
    "Bairro do animal · " + animal.neighborhood,
    tutor ? "Tutor · " + tutor.tutor : "Animal sem tutor",
    notify === NoticesAnswer.YES ? "Com avisos no celular" : "Sem avisos no celular",
  ].join("\n");
  const signature = createHash("sha256").update(JSON.stringify([summary, declaration, documents, booking])).digest("hex");
  return { summary, declaration, documents, signature };
}

export function review(ctx, warning = "") {
  const { chat } = ctx.progress;
  const { summary, signature } = terms(ctx);
  chat.signature = signature;
  chat.acknowledged = false;
  const body = [warning, "*Está tudo certo?*", summary, "Depois da declaração, você poderá enviar o pedido."].filter(Boolean).join("\n\n");
  return prompt(chat, "review", body, [choice("next", "Continuar"), choice("correct", "Corrigir"), cancel]);
}

function bring(ctx, documents) {
  return (ctx.progress.tutor ? ["CPF do tutor", ...documents] : documents).map(name => "• " + name).join("\n");
}

export function receptionNotice(ctx) {
  const { documents, signature } = terms(ctx);
  if (signature !== ctx.progress.chat.signature) return review(ctx, "Os dados mudaram. Confira de novo.");
  const body = "*No dia do atendimento*, leve à recepção\n" + bring(ctx, documents)
    + "\n\nNão mande esses dados aqui. A equipe vai conferir tudo no local.\n\nToque em Estou ciente para ler a declaração.";
  if (body.length > 1024) return prompt(ctx.progress.chat, "reception", "A lista de documentos é longa. Digite MENU e escolha Falar com atendente.", [cancel]);
  return prompt(ctx.progress.chat, "reception", body, [choice("ack", "Estou ciente"), back, cancel]);
}

export function declaration(ctx, offset = 0) {
  const { chat } = ctx.progress;
  const { declaration: text, signature } = terms(ctx);
  if (signature !== chat.signature) return review(ctx, "Os dados mudaram. Confira de novo.");
  chat.acknowledged = true;
  let end = Math.min(text.length, offset + 940);
  if (end < text.length) {
    const split = text.lastIndexOf("\n", end);
    end = split > offset + 560 ? split : text.lastIndexOf(" ", end) > offset ? text.lastIndexOf(" ", end) : end;
  }
  chat.offset = end;
  return prompt(chat, "terms", text.slice(offset, end).trim(), [
    end < text.length ? choice("more", "Continuar leitura") : choice("submit", "Concordo e enviar"), back, cancel,
  ]);
}

export async function confirm(ctx) {
  const { documents, signature } = terms(ctx);
  const { chat } = ctx.progress;
  if (!chat.acknowledged || signature !== chat.signature) return review(ctx, "Os dados mudaram. Confira de novo.");
  const intake = { from: chat.from, to: chat.to, acknowledged: true, documents };
  const { response, afterCommit } = await sendDeclaration({ ...ctx, intake, screen: FlowScreen.DECLARATION, payload: { declarationAccepted: true } });
  if (response.screen === FlowScreen.DONE) {
    const publicUrl = readPublicUrl().url || publicOrigin(process.env.RENDER_EXTERNAL_URL);
    const url = buildAccessUrl({ publicUrl, slug: FUNDAI_SLUG });
    const text = "*Pedido registrado!*\nProtocolo *" + ctx.session.protocol + "*\n\nVaga reservada para " + displayScheduleDate(ctx.progress.booking.date)
      + (ctx.progress.booking.slotTime ? " às " + ctx.progress.booking.slotTime : "") + ". Aguarde a confirmação da equipe."
      + "\n\nNo dia, leve à recepção\n" + bring(ctx, documents)
      + "\n\nPara acompanhar, use seu protocolo no Sistema de Proteção Animal." + (url ? "\n" + url : "");
    // The protocol already goes in the service reply. A definite refusal can use the opted-in notice as fallback.
    return { content: { type: "text", text: { body: text, preview_url: false } }, text, onFailure: afterCommit };
  }
  ctx.progress.declarationAccepted = false;
  if (response.screen === FlowScreen.RESCHEDULE) return dates(ctx, "A vaga mudou. Escolha outro dia ou horário. Seus dados estão guardados.");
  return review(ctx, response.data.aviso.split("Toque na seta")[0]);
}
