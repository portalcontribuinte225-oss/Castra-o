import { DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE } from "../../../../shared/breed-options-contract.js";
import { ANIMAL_SEX_OPTIONS, MicrochipDeclaration, isValidMicrochip, MICROCHIP_FORMAT_MESSAGE } from "../../../../shared/animal-contract.js";
import { MAX_REQUEST_TYPES_PER_ANIMAL } from "../../../../shared/request-types-contract.js";
import { FlowYesNo } from "./flow-contract.js";
import { text } from "./flow-response.js";
import { matchNeighborhood } from "./flow-catalog.js";

const BREED_TYPES = Object.freeze([DEFINED_BREED_TYPE, UNDEFINED_BREED_TYPE]);
const MAX_NEIGHBORHOOD = 120;
// The site stores the health answers as "Sim"/"Não", and "Come só ração?" as the kind of food.
const HEALTH_VALUES = Object.freeze({ [FlowYesNo.YES]: "Sim", [FlowYesNo.NO]: "Não" });
const FOOD_VALUES = Object.freeze({ [FlowYesNo.YES]: "Ração", [FlowYesNo.NO]: "Diversos" });
const flowAnswer = (values, stored) => Object.keys(values).find((key) => values[key] === stored) || "";

const ids = (value) => [...new Set((Array.isArray(value) ? value : []).filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim()))];

// The animal of the form as the Flow sends it.
export function readAnimalForm(payload) {
  return {
    hasChip: payload.hasChip === true, microchip: payload.hasChip === true ? text(payload.microchip) : "",
    requestTypeIds: ids(payload.requestTypeIds), species: text(payload.species), sex: text(payload.sex), breedType: text(payload.breedType),
    breedDescription: text(payload.breedDescription), breedDescription_texto: text(payload.breedDescription_texto),
    neighborhood: text(payload.neighborhood), neighborhood_texto: text(payload.neighborhood_texto), name: text(payload.name),
    coat: text(payload.coat), age: text(payload.age), dewormed: text(payload.dewormed), vaccinated: text(payload.vaccinated),
    illnessHistory: text(payload.illnessHistory), food: text(payload.food),
  };
}

export const blankAnimalForm = () => readAnimalForm({});

// A saved animal back in the form, to edit it or to repeat it.
export function animalAsForm(animal) {
  return {
    ...blankAnimalForm(), hasChip: animal.hasChip === MicrochipDeclaration.YES, microchip: animal.microchip || "",
    requestTypeIds: ids(animal.requestTypeIds), species: animal.species || "", sex: animal.sex || "",
    breedType: animal.breedType || "", breedDescription: animal.breedDescription || "", neighborhood: animal.neighborhood || "",
    name: animal.name || "", coat: animal.coat || "", age: animal.age || "", dewormed: flowAnswer(HEALTH_VALUES, animal.dewormed),
    vaccinated: flowAnswer(HEALTH_VALUES, animal.vaccinated), illnessHistory: flowAnswer(HEALTH_VALUES, animal.illnessHistory), food: flowAnswer(FOOD_VALUES, animal.food),
  };
}

const breedOf = (form) => (form.breedType === DEFINED_BREED_TYPE ? form.breedDescription || form.breedDescription_texto : "");
const neighborhoodOf = (form) => form.neighborhood || form.neighborhood_texto;

// The rules of the site's animal step, with its words; `label` is " do animal N" (or " do animal" when it is the only one).
export function animalFormIssues(form, catalog, label) {
  const issues = [];
  if (form.hasChip && !isValidMicrochip(form.microchip)) issues.push(MICROCHIP_FORMAT_MESSAGE);
  const known = new Set(catalog.requestTypes.map((type) => type.id));
  if (!form.requestTypeIds.length) issues.push(`Escolha ao menos um procedimento${label}.`);
  else if (form.requestTypeIds.length > MAX_REQUEST_TYPES_PER_ANIMAL) issues.push(`Escolha no máximo ${MAX_REQUEST_TYPES_PER_ANIMAL} procedimentos${label}.`);
  else if (form.requestTypeIds.some((id) => !known.has(id))) issues.push(`Escolha os procedimentos da lista${label}.`);
  if (!catalog.species.some((item) => item.name === form.species)) issues.push(`Selecione a espécie${label}.`);
  if (!ANIMAL_SEX_OPTIONS.includes(form.sex)) issues.push(`Selecione o sexo${label}.`);
  if (!BREED_TYPES.includes(form.breedType)) issues.push(`Informe se a raça é definida ou indefinida${label}.`);
  const neighborhood = neighborhoodOf(form);
  if (!neighborhood) issues.push(`Informe o bairro${label}.`);
  else if (neighborhood.length > MAX_NEIGHBORHOOD) issues.push(`Bairro${label} muito longo.`);
  else if (catalog.neighborhoodNames.length && !matchNeighborhood(catalog, neighborhood)) issues.push(`Escolha um bairro da lista${label}.`);
  return issues;
}

// The animal as the site sends it with the request.
export function formAsAnimal(form, catalog) {
  const neighborhood = neighborhoodOf(form);
  return {
    name: form.name, species: form.species, sex: form.sex, breedType: form.breedType, breedDescription: breedOf(form),
    weight: "", age: form.age, birthDate: "", coat: form.coat,
    neighborhood: catalog.neighborhoodNames.length ? matchNeighborhood(catalog, neighborhood) : neighborhood,
    hasChip: "", microchip: "", dewormed: HEALTH_VALUES[form.dewormed] || "", vaccinated: HEALTH_VALUES[form.vaccinated] || "",
    illnessHistory: HEALTH_VALUES[form.illnessHistory] || "", food: FOOD_VALUES[form.food] || "", requestTypeIds: [...form.requestTypeIds],
  };
}
