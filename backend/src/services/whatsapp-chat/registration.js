import { ANIMAL_SEX_OPTIONS } from "../../../../shared/animal-contract.js";
import { DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE } from "../../../../shared/breed-options-contract.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { validateTutorName } from "../../../../shared/tutor-identity-contract.js";
import { hiddenNumber } from "../whatsapp-webhook/privacy.js";
import { NoticesAnswer } from "../whatsapp-flow/flow-contract.js";
import { breedChoices, procedureOptions } from "../whatsapp-flow/flow-catalog.js";
import { saveAnimal } from "../whatsapp-flow/screen-animal.js";
import { continueFromNotices } from "../whatsapp-flow/screen-notices.js";
import { choice, display, prompt, readAnswer } from "./prompts.js";
import { displayScheduleDate } from "../../../../shared/schedule-contract.js";
import { bookingStillOpen } from "../whatsapp-flow/screen-schedule.js";
import { closeCalendar, dates, slots } from "./agenda.js";
import { confirm, declaration, review, receptionNotice } from "./finish.js";

const named = name => choice(name, name);
const searchKey = name => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function directory(ctx, step, search = "") {
  const { chat } = ctx.progress;
  const breed = step === "breed";
  const names = breed ? breedChoices(chat.animal, ctx.catalog).map(item => item.name) : ctx.catalog.neighborhoodNames;
  const question = breed ? "Qual é a raça?" : "Em que bairro o animal fica?";
  const hint = names.length > 8 ? " Abra a lista ou digite parte do nome para buscar." : "";
  const matches = search ? names.filter(name => searchKey(name).includes(searchKey(search))) : names;
  const options = (matches.length ? matches : names).map(named);
  if (breed) options.unshift(choice(null, "Sem raça definida"));
  if (search && matches.length) options.push(choice(false, "Ver lista completa"));
  return prompt(chat, step, (matches.length || !search ? "" : "Não encontrei. Tente de novo.\n") + question + hint, options);
}

function speciesChoices(items) {
  const options = items.map(({ name }) => {
    const key = searchKey(name.trim());
    if (/^(canin[ao]|cao|cachorr[ao])$/.test(key)) return choice(name, "🐶 Cachorro");
    if (/^(felin[ao]|gat[ao])$/.test(key)) return choice(name, "🐱 Gato");
    return named(name);
  });
  // A catalog can contain multiple labels for the same species. Keep those options distinct.
  const titles = new Set(options.map(option => option.title));
  return titles.size === options.length ? options : items.map(({ name }) => named(name));
}

function species({ catalog, progress }) {
  progress.animals = [];
  progress.form = null;
  progress.chat.animal = { requestTypeIds: progress.chat.animal.requestTypeIds };
  return prompt(progress.chat, "species", "Qual é o animal?", speciesChoices(catalog.species));
}

function owner({ progress }) {
  delete progress.tutor;
  delete progress.contacts;
  delete progress.notify;
  return prompt(progress.chat, "owner", "Alguém é responsável pelo animal? Essa pessoa é o tutor.", [
    choice(AnimalTutorship.WITH_TUTOR, "Sim, tem tutor"), choice(AnimalTutorship.WITHOUT_TUTOR, "Não tem tutor"),
  ]);
}

function notices(ctx) {
  if (!ctx.catalog.phoneEnabled) {
    ctx.progress.notify = NoticesAnswer.NO;
    return review(ctx);
  }
  return prompt(ctx.progress.chat, "notices", "Quer que a Aether envie avisos deste pedido por WhatsApp ou SMS neste celular?\n\n" +
    (ctx.optedOut ? "Você cancelou os avisos por WhatsApp. Para reativar, digite RECEBER AVISOS e depois escolha abaixo." : "Para parar os avisos por WhatsApp, digite PARAR."), [
    choice(NoticesAnswer.YES, "Sim"), choice(NoticesAnswer.NO, "Não"),
  ]);
}

export function begin(ctx) {
  const { catalog, progress } = ctx;
  if (!catalog.requestTypes.length || !catalog.species.length || !catalog.neighborhoodNames.length) return null;
  return prompt(progress.chat, "service", "O que você precisa para o animal? Faça um pedido por vez.",
    procedureOptions(catalog).map(item => choice(item.id, item.title, item.description)));
}

export function startProcedure(ctx, procedureId) {
  ctx.progress.chat.animal = { requestTypeIds: [procedureId] };
  return dates(ctx);
}

export async function advance(ctx, input) {
  const { progress, session } = ctx;
  const { chat } = progress;
  if (chat.step === "calendar") {
    if (input.calendar && chat.calendar?.selected) {
      const { selected } = chat.calendar;
      const active = await ctx.calendar();
      if (!active.enabled || active.id !== chat.calendar.id || active.phoneNumberId !== chat.to) return dates(ctx, "", true);
      await closeCalendar(ctx);
      progress.booking = selected;
      if (!(await bookingStillOpen(ctx))) {
        delete progress.booking;
        return dates(ctx, "Essa vaga mudou. Escolha outra data ou outro horário.");
      }
      if (progress.animals?.length) return review(ctx);
      const reply = species(ctx);
      const summary = [displayScheduleDate(selected.date), selected.slotTime, selected.locationName, selected.locationAddress].filter(Boolean).join(" · ");
      reply.text = "📅 " + summary.slice(0, 450) + "\n\n" + reply.text;
      reply.content.interactive.body.text = reply.text;
      return reply;
    }
    if (chat.calendar?.queued) return { skip: true };
    if (input.text?.toUpperCase() === "LISTA") return dates(ctx, "", true);
    return dates(ctx, "Use o botão abaixo ou digite LISTA.");
  }
  if (["date", "slot"].includes(chat.step) && input.text?.toUpperCase() === "AGENDA") {
    delete chat.calendarList;
    return dates(ctx);
  }
  const invalid = message => display(chat, chat.page, message);
  if (input.mediaId || input.withheld || input.text?.includes(hiddenNumber) || (input.text || "").replace(/\D/g, "").length >= 8) {
    return invalid("Não envie CPF, fotos ou documentos aqui. Leve os documentos no dia do atendimento.");
  }
  if (input.text && ["area", "breed"].includes(chat.step)) return directory(ctx, chat.step, input.text);
  const { repeat, value } = readAnswer(chat, input);
  if (repeat) return repeat;
  const animal = chat.animal;
  switch (chat.step) {
    case "service": return startProcedure(ctx, value);
    case "date": return slots(ctx, value);
    case "slot":
      if (value === "change") return dates(ctx);
      progress.booking = value;
      return progress.animals?.length ? review(ctx) : species(ctx);
    case "species":
      animal.species = value;
      return prompt(chat, "sex", "É macho ou fêmea?", ANIMAL_SEX_OPTIONS.map(sex =>
        choice(sex, sex === "Macho" ? "♂️ Macho" : sex === "Fêmea" ? "♀️ Fêmea" : sex)));
    case "sex":
      animal.sex = value;
      return directory(ctx, "breed");
    case "breed":
      if (value === false) return directory(ctx, "breed");
      animal.breedType = value ? DEFINED_BREED_TYPE : UNDEFINED_BREED_TYPE;
      animal.breedDescription = value || "";
      return prompt(chat, "name", "Digite o nome do animal. Se ele não tem nome, toque abaixo.", [choice(null, "Sem nome")]);
    case "name":
      if (value && (value.length > 80 || !/\p{L}/u.test(value))) return invalid("Digite só o nome ou toque em Sem nome.");
      animal.name = value || "";
      return directory(ctx, "area");
    case "area": {
      if (value === false) return directory(ctx, "area");
      animal.neighborhood = value;
      const result = saveAnimal({ ...ctx, payload: animal });
      if (!progress.animals?.length) return invalid(result.data.aviso + " Toque em Início para recomeçar.");
      delete progress.animals[0].hasChip;
      return progress.notify ? review(ctx) : owner(ctx);
    }
    case "owner":
      progress.tutorship = value;
      if (value === AnimalTutorship.WITH_TUTOR) return prompt(chat, "tutor", "Digite o nome completo de quem cuida do animal. Usaremos este celular para contato.");
      return notices(ctx);
    case "tutor":
      if (validateTutorName(value) || !/^\p{L}[\p{L}\p{M} .’'-]+$/u.test(value)) return invalid("Digite apenas o nome completo do tutor.");
      progress.tutor = { tutor: value, phone: session.phone };
      return notices(ctx);
    case "notices": {
      const result = continueFromNotices({ ...ctx, payload: { notify: value, phone: session.phone } }, { renderAnimalStep: () => review(ctx) });
      return result.content ? result : invalid("Não foi possível ativar os avisos. Toque em Não para continuar.");
    }
    case "review":
      if (value === "correct") return prompt(chat, "correct", "O que você quer mudar?", [
        choice("date", "Dia ou horário"), choice("animal", "Animal ou bairro"), choice("owner", "Tutor ou avisos"), choice("review", "Voltar ao resumo"),
      ]);
      return value === "next" ? receptionNotice(ctx) : null;
    case "correct":
      if (value === "date") return dates(ctx);
      if (value === "animal") return species(ctx);
      return value === "owner" ? owner(ctx) : review(ctx);
    case "reception":
      if (value === "review") return review(ctx);
      return value === "ack" ? declaration(ctx) : null;
    case "terms":
      if (value === "review") return review(ctx);
      if (value === "more") return declaration(ctx, chat.offset);
      return value === "submit" ? confirm(ctx) : null;
    default: return null;
  }
}
