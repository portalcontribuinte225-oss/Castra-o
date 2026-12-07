import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { MICROCHIP_PROCEDURE_ID } from "../../../shared/request-procedure-contract.js";
import { ScheduleKind, SchedulePeriod, scheduleRuleOccurrences } from "../../../shared/schedule-contract.js";
import { REQUEST_TYPES_CONFIG_KEY } from "./request-type-defaults.js";
import { activeNeighborhoods, normalizeNeighborhoodName } from "./neighborhood-defaults.js";

export const DEFAULT_MUNICIPALITY_SLUG = "padrao";
export const DEFAULT_MUNICIPALITY_CEP = "88820001";
export const DEFAULT_MANAGER_EMAIL = "rodrigo@portalcontribuinte.com";
export const DEFAULT_MEDICATION_NAMES = Object.freeze([
  "Xilazina", "Cetamina", "Fentanil", "Midazolam", "Penicilina", "Dipirona", "Maxican", "Enrofloxacina",
]);
export const DOCUMENT_TYPES_KEY = "castragestao:document-types";

export async function readDefaultMunicipalityData() {
  const folder = new URL("../data/default-municipality/", import.meta.url);
  const [names, crest, logo] = await Promise.all([
    readFile(new URL("neighborhoods.json", folder), "utf8"),
    readFile(new URL("crest.jpg", folder)),
    readFile(new URL("department-logo.png", folder)),
  ]);
  return { names: JSON.parse(names), crest: `data:image/jpeg;base64,${crest.toString("base64")}`,
    departmentLogo: `data:image/png;base64,${logo.toString("base64")}` };
}

export function defaultMunicipalityNeighborhoods(names, municipalityId) {
  return names.map((name) => ({ id: `padrao-bairro-${normalizeNeighborhoodName(name).replace(/[^a-z0-9]+/g, "-")}`, name, active: true, municipalityId }));
}

export function defaultMunicipalityDocuments(configs) {
  const residence = configs[DOCUMENT_TYPES_KEY][0];
  return [
    { id: "documento_identificacao_foto", name: "Documento de identificação pessoal com foto", required: false, active: true,
      accept: residence.accept, maxSizeMb: residence.maxSizeMb },
    residence,
  ];
}

export function defaultMunicipalityRequestTypes(configs, breedIds, documents) {
  return configs[REQUEST_TYPES_CONFIG_KEY].filter(({ id }) => id !== MICROCHIP_PROCEDURE_ID)
    .map((type) => ({ ...type, breedIds, documents: documents.map((document) => ({ ...document, required: false })) }));
}

export function defaultMunicipalitySchedules(neighborhoods, municipalityId) {
  const active = activeNeighborhoods(neighborhoods, municipalityId)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  if (!active.length) throw new Error("Cadastre ao menos um bairro ativo para criar a agenda Buscão.");

  const recursIn2027 = { kind: ScheduleKind.REGULAR, period: SchedulePeriod.RECURRING, active: true,
    start: "2027-01-01", end: "2027-12-31", repeatEvery: 1 };
  const standard = { ...recursIn2027, id: "padrao-agenda-2027", description: "Agenda padrão",
    weekdays: [1, 2, 3, 4], slots: [{ time: "08:00", vacancies: 10 }] };
  const slots = Array.from({ length: 5 }, (_, index) => {
    const startHour = 8 + index * 2;
    return { time: `${String(startHour).padStart(2, "0")}:00`, endTime: `${startHour + 2}:00`, vacancies: 10 };
  });
  const fridays = scheduleRuleOccurrences({ ...recursIn2027, id: "buscao-2027", weekdays: [5], slots });
  const occurrences = fridays.map(({ date }) => {
    const draw = createHash("sha256").update(date).digest().readUInt32BE(0);
    const { name } = active[draw % active.length];
    return { id: date, date, locationName: name, locationAddress: `Local de demonstração · ${name}`, locationCep: DEFAULT_MUNICIPALITY_CEP };
  });
  return [standard, { id: "buscao-2027", description: "Buscão", kind: ScheduleKind.CAMPAIGN,
    period: SchedulePeriod.SINGLE_DAY, active: true, slots, occurrences }];
}
