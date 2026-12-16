import { ANIMAL_SEX_OPTIONS, isValidMicrochip } from "../../../../shared/animal-contract.js";
import { DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE } from "../../../../shared/breed-options-contract.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { validateTutorName } from "../../../../shared/tutor-identity-contract.js";
import { isEmailAddress } from "../../../../shared/notification-contract.js";
import { isValidCpf } from "../../utils.js";
import { FlowScreen, NoticesAnswer } from "../whatsapp-flow/flow-contract.js";
import { breedChoices, procedureOptions } from "../whatsapp-flow/flow-catalog.js";
import { saveAnimal } from "../whatsapp-flow/screen-animal.js";
import { continueFromNotices } from "../whatsapp-flow/screen-notices.js";
import { renderPhoto } from "../whatsapp-flow/screen-documents.js";
import { choice, display, prompt, readAnswer } from "./prompts.js";
import { dates, slots } from "./agenda.js";
import { attachment, confirm, declaration, review } from "./finish.js";

const named = name => choice(name, name);
const skip = [choice(null, "Pular")];
const neighborhoods = catalog => catalog.neighborhoodNames.map(named);

function notices(chat) {
  return prompt(chat, "notices", "Quer receber avisos sobre a solicitação?", [
    choice(NoticesAnswer.YES, "Sim"), choice(NoticesAnswer.NO, "Não"),
  ]);
}

export function begin(ctx) {
  const { catalog, progress } = ctx;
  if (!catalog.requestTypes.length || !catalog.species.length || !catalog.neighborhoodNames.length) return null;
  return prompt(progress.chat, "service",
    "*Proteção Animal • FUNDAI*\nEscolha um procedimento para um animal. Envie apenas os dados solicitados. Digite MENU para cancelar ou PORTAL para usar o site.",
    procedureOptions(catalog).map(item => choice(item.id, item.title, item.description)));
}

export function startProcedure(ctx, procedureId) {
  ctx.progress.chat.animal = { requestTypeIds: [procedureId] };
  return dates(ctx);
}

export async function advance(ctx, input) {
  const { progress, catalog, session } = ctx;
  const { chat } = progress;
  const { repeat, value } = readAnswer(chat, input);
  if (repeat) return repeat;
  if (input.mediaId && !["photo", "document"].includes(chat.step)) return display(chat, chat.page, "Aguarde a etapa de anexos.");
  const animal = chat.animal;
  const invalid = message => display(chat, chat.page, message);
  switch (chat.step) {
    case "service":
      return startProcedure(ctx, value);
    case "date": return slots(ctx, value);
    case "slot":
      if (value === "change") return dates(ctx);
      progress.booking = value;
      if (progress.animals?.length) return review(ctx);
      return prompt(chat, "species", "Qual é a espécie do animal?", catalog.species.map(item => named(item.name)));
    case "species":
      animal.species = value;
      return prompt(chat, "sex", "Qual é o sexo do animal?", ANIMAL_SEX_OPTIONS.map(named));
    case "sex":
      animal.sex = value;
      return prompt(chat, "breed", "Qual é a raça?", [choice(null, "Sem raça definida"), ...breedChoices(animal, catalog).map(item => named(item.name))]);
    case "breed":
      animal.breedType = value ? DEFINED_BREED_TYPE : UNDEFINED_BREED_TYPE;
      animal.breedDescription = value || "";
      return prompt(chat, "name", "Qual é o nome do animal?", [choice(null, "Sem nome")]);
    case "name":
      if (value?.length > 80) return invalid("Use até 80 caracteres.");
      animal.name = value || "";
      return prompt(chat, "chip", "Se o animal já tem microchip, digite o número.", [choice(null, "Sem microchip")]);
    case "chip":
      if (value && !isValidMicrochip(value)) return invalid("Confira o código do microchip.");
      animal.hasChip = Boolean(value);
      animal.microchip = value || "";
      return prompt(chat, "area", "Em que bairro o animal costuma ficar?", neighborhoods(catalog));
    case "area": {
      animal.neighborhood = value;
      const result = saveAnimal({ ...ctx, payload: animal });
      if (!progress.animals?.length) return invalid(result.data.aviso + " Digite MENU para recomeçar.");
      return prompt(chat, "owner", "O animal tem tutor?", [
        choice(AnimalTutorship.WITH_TUTOR, "Sim, tem tutor"), choice(AnimalTutorship.WITHOUT_TUTOR, "Não tem tutor"),
      ]);
    }
    case "owner":
      progress.tutorship = value;
      if (value === AnimalTutorship.WITH_TUTOR) return prompt(chat, "tutor", "Digite o nome completo do tutor.");
      return catalog.phoneEnabled ? notices(chat) : prompt(chat, "email", "Informe um e-mail para avisos, se desejar.", skip);
    case "tutor":
      if (validateTutorName(value)) return invalid(validateTutorName(value));
      progress.tutor = { tutor: value, phone: session.phone };
      return prompt(chat, "cpf", "Informe o CPF do tutor para identificar o cadastro.");
    case "cpf": {
      const cpf = value.replace(/\D/g, "");
      if (!isValidCpf(cpf)) return invalid("CPF inválido. Confira os 11 dígitos.");
      progress.tutor.cpf = cpf;
      return prompt(chat, "home", "Em qual bairro o tutor mora?", neighborhoods(catalog));
    }
    case "home":
      progress.tutor.neighborhood = value;
      return prompt(chat, "email", "Usaremos este WhatsApp como contato. Deseja informar um e-mail? Digite ou toque em Pular.", skip);
    case "email":
      if (value && (value.length > 254 || !isEmailAddress(value))) return invalid("Confira o e-mail.");
      chat.email = value || "";
      if (progress.tutor) progress.tutor.email = chat.email;
      return notices(chat);
    case "notices": {
      const result = continueFromNotices({ ...ctx, payload: { notify: value, phone: session.phone, email: chat.email } }, { renderAnimalStep: renderPhoto });
      if (result.screen === FlowScreen.NOTICES) return invalid("Sem canal disponível para avisos. Selecione Não ou reinicie com MENU e informe o e-mail.");
      return prompt(chat, "photo", "Envie uma foto do animal ou toque em Pular.", skip);
    }
    case "photo":
    case "document": return attachment(ctx, input, value === null);
    case "review":
      if (value === "date") return dates(ctx);
      return value === "read" ? declaration(ctx) : null;
    case "terms":
      if (value === "review") return review(ctx);
      if (value === "more") return declaration(ctx, chat.offset);
      return value === "submit" ? confirm(ctx) : null;
    default: return null;
  }
}
