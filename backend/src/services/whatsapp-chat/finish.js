import { createHash } from "node:crypto";
import { combineRequestFees } from "../../../../shared/request-types-contract.js";
import { FlowScreen } from "../whatsapp-flow/flow-contract.js";
import { continueFromPhoto, continueDocument, skipDocument } from "../whatsapp-flow/screen-documents.js";
import { renderDeclarationStep, sendDeclaration } from "../whatsapp-flow/screen-submit.js";
import { choice, display, prompt } from "./prompts.js";
import { dates } from "./agenda.js";

const steps = { renderDeclaration: renderDeclarationStep };

function terms(ctx) {
  const service = ctx.catalog.requestTypes.find(type => type.id === ctx.progress.chat.animal.requestTypeIds[0]);
  const { resumo, declaracao_texto: declaration } = renderDeclarationStep(ctx).data;
  const fee = service ? combineRequestFees([service]) : "Serviço indisponível";
  const signature = createHash("sha256").update(JSON.stringify([resumo, declaration, fee])).digest("hex");
  return { resumo, fee, signature };
}

export function review(ctx, warning = "") {
  const { chat, animals, booking } = ctx.progress;
  const animal = animals[0];
  const { resumo, fee, signature } = terms(ctx);
  chat.signature = signature;
  const details = [animal.sex, animal.breedDescription || "Sem raça definida", animal.neighborhood, booking.locationAddress].filter(Boolean);
  const body = [warning, "*Confira a solicitação*", resumo.replaceAll("**", "*"), details.join(" · "), fee,
    "Digite MENU para cancelar e recomeçar. A confirmação gera uma solicitação real."].filter(Boolean).join("\n\n");
  return prompt(chat, "review", body, [choice("read", "Ler declaração"), choice("date", "Mudar data"), choice("exit", "Cancelar")]);
}

export async function attachment(ctx, input, skip) {
  const { chat, currentDocId } = ctx.progress;
  if (!skip && !input.mediaId) return display(chat, 0, "Anexe um arquivo por vez.");
  const files = skip ? [] : [input.mediaId];
  const payload = { animal_photo: files, documentId: currentDocId, documento: files };
  const next = chat.step === "photo" ? continueFromPhoto : skip ? skipDocument : continueDocument;
  const { screen, data } = await next({ ...ctx, payload }, steps);
  if (screen === FlowScreen.PHOTO) return display(chat, 0, data.aviso);
  if (screen === FlowScreen.DOCUMENT) {
    return prompt(chat, "document", [data.aviso_visivel && data.aviso, data.doc_titulo, data.doc_descricao,
      "Anexe o arquivo nesta conversa."].filter(Boolean).join("\n"), data.pode_pular ? [choice(null, "Pular")] : []);
  }
  return review(ctx);
}

export function declaration(ctx, offset = 0) {
  const { chat } = ctx.progress;
  const text = renderDeclarationStep(ctx).data.declaracao_texto.replaceAll("**", "*");
  const end = text.length <= offset + 940 ? text.length : Math.max(offset + 1, text.lastIndexOf(" ", offset + 940));
  chat.offset = end;
  return prompt(chat, "terms", text.slice(offset, end).trim(), [
    end < text.length ? choice("more", "Continuar leitura") : choice("submit", "Concordo e enviar"),
    choice("review", "Voltar ao resumo"), choice("exit", "Cancelar"),
  ]);
}

export async function confirm(ctx) {
  if (terms(ctx).signature !== ctx.progress.chat.signature) return review(ctx, "Os dados mudaram. Confira novamente.");
  const { response, afterCommit } = await sendDeclaration({ ...ctx, screen: FlowScreen.DECLARATION, payload: { declarationAccepted: true } });
  if (response.screen === FlowScreen.DONE) {
    const text = "Solicitação registrada!\n*Protocolo " + ctx.session.protocol + "*\nGuarde este número para acompanhar o pedido.";
    return { content: { type: "text", text: { body: text } }, text, afterCommit };
  }
  ctx.progress.declarationAccepted = false;
  if (response.screen === FlowScreen.RESCHEDULE) return dates(ctx, "A vaga mudou. Selecione outra data e confira novamente.");
  return review(ctx, response.data.aviso.split("Toque na seta")[0]);
}
