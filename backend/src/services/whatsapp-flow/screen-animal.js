import { MicrochipDeclaration } from "../../../../shared/animal-contract.js";
import { DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE, withoutStaleBreed } from "../../../../shared/breed-options-contract.js";
import { MAX_REQUEST_ANIMALS } from "../../../../shared/request-types-contract.js";
import { NO_BREED_ID, AnimalListAction, FlowScreen } from "./flow-contract.js";
import { breedChoices, flowOptions, neighborhoodField, procedureOptions, speciesOptions } from "./flow-catalog.js";
import { notice, screen, shownText, text } from "./flow-response.js";
import { PROCEDURES_CHANGED_NOTICE, syncDocumentsWithProcedures } from "./flow-progress.js";
import { animalAsForm, animalFormIssues, blankAnimalForm, formAsAnimal, readAnimalForm } from "./animal-form.js";

const animalId = (index) => `animal_${index + 1}`;
const indexOfAnimal = (id, animals) => { const index = Number(/^animal_(\d+)$/.exec(String(id || ""))?.[1]) - 1; return index >= 0 && index < animals.length ? index : -1; };
const breedContext = (catalog) => ({ requestTypes: catalog.requestTypes, breeds: catalog.breeds, speciesOptions: catalog.species });
const joinNotices = (...messages) => messages.filter(Boolean).join(" ");

function hasAnimalDetails({ name, coat, age, dewormed, vaccinated, illnessHistory, food }) {
  return [name, coat, age, dewormed, vaccinated, illnessHistory, food].some(Boolean);
}

function procedureNames(animal, catalog) {
  return catalog.requestTypes.filter((type) => (animal.requestTypeIds || []).includes(type.id)).map((type) => type.name).join(", ");
}

// One screen, two modes: the form of one animal, or the list of the animals with what can be done with it.
function renderAnimal(ctx, { message = "" } = {}) {
  const { catalog, progress } = ctx;
  const animals = progress.animals || [];
  const form = progress.form?.animal || blankAnimalForm();
  const editing = Number.isInteger(progress.form?.index);
  const breeds = breedChoices(form, catalog);
  const neighborhood = neighborhoodField(catalog);
  const actions = [
    ...(animals.length < MAX_REQUEST_ANIMALS ? [{ id: AnimalListAction.ADD, title: "Adicionar outro animal" }, { id: AnimalListAction.REPEAT, title: "Repetir os dados do anterior", description: "Mesma espécie, raça, bairro e procedimentos." }] : []),
    ...(animals.length > 1 ? [{ id: AnimalListAction.APPLY_TO_ALL, title: "Aplicar a todos", description: "Os procedimentos do Animal 1 para todos os animais." }] : []),
    { id: AnimalListAction.EDIT, title: "Editar um animal" },
    { id: AnimalListAction.REMOVE, title: "Remover um animal" },
    { id: AnimalListAction.CONTINUE, title: "Continuar", description: progress.scheduleFirst ? "Informar o responsável." : "Ir para a escolha da data." },
  ];
  return screen(FlowScreen.ANIMAL, {
    ...notice(message),
    ...(progress.scheduleFirst ? {
      init_microchip: form.microchip || "",
      init_hasChip: Boolean(form.hasChip),
      chip_visible: Boolean(form.hasChip),
    } : {}),
    modo_form: Boolean(progress.form),
    mostrar_extra: progress.form?.showExtra === true || (editing && hasAnimalDetails(form)),
    titulo_animal: editing ? `Editando animal ${progress.form.index + 1}` : `Animal ${animals.length + 1}`,
    procedimentos: procedureOptions(catalog), especies: speciesOptions(catalog),
    racas: flowOptions([
      ...(progress.scheduleFirst ? [{ id: NO_BREED_ID, title: "Sem raça definida" }] : []),
      ...breeds.map((breed) => ({ id: breed.name, title: breed.name })),
    ]),
    raca_visivel: form.breedType === DEFINED_BREED_TYPE, raca_lista_visivel: breeds.length > 0, raca_texto_visivel: breeds.length === 0,
    bairros: neighborhood.options, bairro_lista_visivel: neighborhood.listed,
    init_requestTypeIds: form.requestTypeIds, init_species: form.species, init_sex: form.sex, init_breedType: form.breedType,
    init_breedDescription: progress.scheduleFirst && form.breedType === UNDEFINED_BREED_TYPE ? NO_BREED_ID : breeds.some((breed) => breed.name === form.breedDescription) ? form.breedDescription : "",
    init_breedDescription_texto: breeds.length ? "" : form.breedDescription || form.breedDescription_texto,
    init_neighborhood: neighborhood.listed ? form.neighborhood || form.neighborhood_texto : "",
    init_neighborhood_texto: neighborhood.listed ? "" : form.neighborhood || form.neighborhood_texto,
    init_name: form.name, init_coat: form.coat, init_age: form.age, init_dewormed: form.dewormed, init_vaccinated: form.vaccinated,
    init_illnessHistory: form.illnessHistory, init_food: form.food,
    lista_texto: shownText(animals.map((animal, index) => `${index + 1}. **${animal.name || `Animal ${index + 1}`}** · ${animal.species} · ${procedureNames(animal, catalog)}`).join("\n")),
    acoes: flowOptions(actions),
    animais: flowOptions(animals.map((animal, index) => ({ id: animalId(index), title: `${index + 1}. ${animal.name || animal.species || "Animal"}` }))),
    botao: progress.form ? "Salvar animal" : "Confirmar",
  });
}

// The first time, the form of the first animal; afterwards the list.
export function renderAnimalStep(ctx, options) {
  const { progress } = ctx;
  if (!(progress.animals || []).length && !progress.form) progress.form = { index: null, animal: blankAnimalForm() };
  return renderAnimal(ctx, options);
}

// The request's animals with the one in the form in its place: what the documents follow.
const animalsWithForm = (progress, catalog) => {
  const animals = [...(progress.animals || [])];
  const draft = formAsAnimal(progress.form.animal, catalog);
  if (Number.isInteger(progress.form.index)) animals[progress.form.index] = draft; else animals.push(draft);
  return animals;
};

// A procedure checked or unchecked: the breeds follow it and the documents of other procedures are dropped.
export function changeAnimalProcedures(ctx) {
  const { catalog, progress, payload } = ctx;
  const form = withoutStaleBreed(readAnimalForm(payload), breedContext(catalog));
  progress.form = { ...progress.form, animal: form };
  const dropped = syncDocumentsWithProcedures(progress, animalsWithForm(progress, catalog));
  return renderAnimal(ctx, { message: dropped ? PROCEDURES_CHANGED_NOTICE : "" });
}

// Another species offers other breeds: the chosen one is cleared.
export function changeAnimalSpecies(ctx) {
  const { progress, payload } = ctx;
  const form = readAnimalForm(payload);
  const previous = progress.form?.animal?.species || "";
  progress.form = { ...progress.form, animal: form.species !== previous ? { ...form, ...(progress.scheduleFirst ? { breedType: "" } : {}), breedDescription: "", breedDescription_texto: "" } : form };
  return renderAnimal(ctx);
}

export function saveAnimal(ctx) {
  const { catalog, progress, payload } = ctx;
  const animals = progress.animals || [];
  const index = Number.isInteger(progress.form?.index) ? progress.form.index : animals.length;
  const form = readAnimalForm(payload);
  progress.form = { ...progress.form, animal: form };
  const total = Math.max(animals.length, index + 1);
  const issues = animalFormIssues(form, catalog, total > 1 ? ` do animal ${index + 1}` : " do animal");
  if (progress.scheduleFirst && form.breedType === DEFINED_BREED_TYPE &&
      !breedChoices(form, catalog).some((breed) => breed.name === form.breedDescription)) issues.push("Escolha uma raça da espécie selecionada.");
  if (issues.length) return renderAnimal(ctx, { message: issues[0] });
  const next = [...animals];
  next[index] = formAsAnimal(form, catalog);
  if (progress.scheduleFirst) {
    next[index].hasChip = form.hasChip ? MicrochipDeclaration.YES : MicrochipDeclaration.NO;
    next[index].microchip = form.hasChip ? form.microchip : "";
  }
  progress.animals = next;
  progress.form = null;
  const dropped = syncDocumentsWithProcedures(progress);
  return renderAnimal(ctx, { message: dropped ? PROCEDURES_CHANGED_NOTICE : `Animal ${index + 1} salvo.` });
}

// The choices of the list. "Continuar" goes on to the agenda with at least one animal.
export async function chooseAnimalAction(ctx, { renderSchedule }) {
  const { catalog, progress, payload } = ctx;
  const animals = progress.animals || [];
  const choice = text(payload.escolha);
  const target = indexOfAnimal(payload.animal, animals);
  const full = animals.length >= MAX_REQUEST_ANIMALS;
  if ((choice === AnimalListAction.ADD || choice === AnimalListAction.REPEAT) && full) {
    return renderAnimal(ctx, { message: `Você chegou ao limite de ${MAX_REQUEST_ANIMALS} animais nesta solicitação.` });
  }
  if (choice === AnimalListAction.ADD) { progress.form = { index: null, animal: blankAnimalForm() }; return renderAnimal(ctx); }
  if (choice === AnimalListAction.REPEAT && animals.length) {
    const last = animalAsForm(animals[animals.length - 1]);
    progress.form = { index: null, showExtra: hasAnimalDetails(last), animal: { ...blankAnimalForm(), species: last.species, breedType: last.breedType,
      breedDescription: last.breedDescription, neighborhood: last.neighborhood, requestTypeIds: last.requestTypeIds } };
    return renderAnimal(ctx);
  }
  if (choice === AnimalListAction.APPLY_TO_ALL && animals.length > 1) {
    const first = animals[0].requestTypeIds || [];
    progress.animals = animals.map((animal, index) => (index === 0 ? animal : withoutStaleBreed({ ...animal, requestTypeIds: [...first] }, breedContext(catalog))));
    const dropped = syncDocumentsWithProcedures(progress);
    return renderAnimal(ctx, { message: joinNotices("Os procedimentos do Animal 1 foram aplicados a todos.", dropped && PROCEDURES_CHANGED_NOTICE) });
  }
  if (choice === AnimalListAction.EDIT || choice === AnimalListAction.REMOVE) {
    if (target < 0) return renderAnimal(ctx, { message: "Escolha qual animal." });
    if (choice === AnimalListAction.EDIT) { progress.form = { index: target, animal: animalAsForm(animals[target]) }; return renderAnimal(ctx); }
    progress.animals = animals.filter((_, index) => index !== target);
    const dropped = syncDocumentsWithProcedures(progress);
    if (!progress.animals.length) progress.form = { index: null, animal: blankAnimalForm() };
    return renderAnimal(ctx, { message: joinNotices(`Animal ${target + 1} removido.`, dropped && PROCEDURES_CHANGED_NOTICE) });
  }
  if (choice === AnimalListAction.CONTINUE) {
    if (!animals.length) return renderAnimalStep(ctx, { message: "Informe os dados de ao menos um animal." });
    return renderSchedule(ctx);
  }
  return renderAnimal(ctx, { message: "Escolha o que fazer agora." });
}

// Back from the agenda: the list as it is now (the form when there is no animal yet).
export function returnToAnimals(ctx) {
  const { progress } = ctx;
  if ((progress.animals || []).length) progress.form = null;
  return renderAnimalStep(ctx);
}
