import { randomUUID } from "node:crypto";
import { ANIMAL_SEX_OPTIONS } from "../../../../shared/animal-contract.js";
import { DOSE_UNITS, MEDICATION_SETTINGS_CONFIG_KEY, positiveMedicationDecimal } from "../../../../shared/medication-settings-contract.js";
import {
  AttendanceDoseSource, MAX_ATTENDANCE_MEDICATIONS, attendanceWeight, suggestAttendanceDose,
} from "../../../../shared/quick-attendance-contract.js";
import { MAX_REQUEST_ANIMALS, MAX_REQUEST_TYPES_PER_ANIMAL } from "../../../../shared/request-types-contract.js";
import { isMicrochipProcedure, ProcedureStatus } from "../../../../shared/request-procedure-contract.js";
import { receptionVisits } from "../../../../shared/request-reception-contract.js";
import { requireWeighedVisit } from "./procedure-reception.js";
import { lockConfigValue, readConfigValue } from "../../repositories/config-values.js";
import { insertClinicalVisit } from "../../repositories/clinical-visits.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { userHasWorkspaceAction } from "../config-permission.js";
import { WorkspaceAction } from "../../../../shared/config-permission-contract.js";
import { loadMedicationOptions } from "../medication-settings/medication-catalog.js";
import { httpError } from "../http-error.js";
import { animalView } from "../registered-animals/animal-data.js";

export async function assertQuickAttendanceAccess(user, municipalityId, professional, database) {
  if (!(await userHasWorkspaceAction(user, municipalityId, WorkspaceAction.QUICK_ATTENDANCE, database))) {
    throw httpError(403, "Sem permissão para realizar atendimento rápido.");
  }
  if (!professional?.name?.trim()) throw httpError(403, "Cadastre o nome do profissional para registrar um atendimento.");
}

export async function quickAttendanceOptions(municipalityId, database) {
  const [catalog, options] = await Promise.all([
    readConfigValue(MEDICATION_SETTINGS_CONFIG_KEY, municipalityId, database),
    loadMedicationOptions(municipalityId, database),
  ]);
  const medications = (catalog ?? []).map(({ id, name, version, limits, concentration, rules, procedureIds = [] }) => {
    const approved = rules.filter(({ approval }) => approval);
    const allReferencesAvailable = approved.every((rule) =>
      rule.speciesIds.every((id) => options.species.some((species) => species.id === id))
      && rule.breedIds.every((id) => options.breeds.some((breed) => breed.id === id && rule.speciesIds.includes(breed.speciesId))));
    const usableRules = allReferencesAvailable ? approved.map(({ approval: _approval, ...rule }) => rule) : [];
    const links = procedureIds.filter((id) => options.procedures.some((procedure) => procedure.id === id));
    return { id, name, version, limits, concentration, procedureIds: links, rules: usableRules };
  });
  return { species: options.species, breeds: options.breeds, medications, sexes: ANIMAL_SEX_OPTIONS };
}

export function parseQuickAttendance(data) {
  if (!Array.isArray(data.visits) || !data.visits.length || data.visits.length > MAX_REQUEST_ANIMALS * MAX_REQUEST_TYPES_PER_ANIMAL) {
    throw httpError(400, "Selecione os animais que deseja finalizar.");
  }
  const visits = data.visits.map((visit) => {
    const weight = attendanceWeight(visit?.weight);
    if (!weight || !Number.isInteger(visit.animalIndex) || visit.animalIndex < 0 || visit.animalIndex >= MAX_REQUEST_ANIMALS) {
      throw httpError(400, "Revise o animal e o peso aferido.");
    }
    const requestTypeIds = visit.requestTypeIds;
    if (!Array.isArray(requestTypeIds) || !requestTypeIds.length || requestTypeIds.length > MAX_REQUEST_TYPES_PER_ANIMAL
      || requestTypeIds.some((id) => typeof id !== "string" || !id.trim() || id.length > 200)
      || new Set(requestTypeIds).size !== requestTypeIds.length) throw httpError(400, "Selecione os procedimentos realizados.");
    const microchip = visit.microchip;
    if (typeof microchip !== "string" || (microchip && !/^[A-Za-z0-9]{4,32}$/.test(microchip))) {
      throw httpError(400, "Informe um microchip válido.");
    }
    if (!Array.isArray(visit.medications) || visit.medications.length > MAX_ATTENDANCE_MEDICATIONS) {
      throw httpError(400, "Revise os medicamentos aplicados.");
    }
    const medications = visit.medications.map((entry) => {
      const quantity = positiveMedicationDecimal(entry?.quantity);
      if (!quantity || !isUuid(entry.medicationId) || !Number.isSafeInteger(entry.version) || entry.version < 1
        || !DOSE_UNITS.includes(entry.unit) || !Object.values(AttendanceDoseSource).includes(entry.source)) {
        throw httpError(400, "Revise a dose e a unidade dos medicamentos aplicados.");
      }
      return { medicationId: entry.medicationId, version: entry.version, unit: entry.unit, quantity, source: entry.source };
    });
    return { animalIndex: visit.animalIndex, weight, requestTypeIds, microchip: microchip.toUpperCase(), medications };
  });
  const targets = visits.flatMap(({ animalIndex, requestTypeIds }) => requestTypeIds.map((id) => JSON.stringify([animalIndex, id])));
  if (new Set(targets).size !== targets.length) throw httpError(400, "O lote contém procedimentos repetidos.");
  return visits;
}

export async function prepareQuickAttendance(client, { request, animals, visits, user, professional }) {
  const municipalityId = request.municipality_id;
  if (visits.some(({ medications }) => medications.length)) await lockConfigValue(client, MEDICATION_SETTINGS_CONFIG_KEY, municipalityId);
  const options = await quickAttendanceOptions(municipalityId, client);
  const reception = receptionVisits(request, animals);
  const prepared = [];
  const completedSlots = new Set();
  for (const { animalIndex, weight, microchip, requestTypeIds, medications } of visits) {
    const animal = animals[animalIndex];
    const animalId = animal?.id || (animalIndex === 0 ? request.animal_id : "");
    if (!animal || !isUuid(animalId)) throw httpError(409, "Abra a solicitação e confira o cadastro do animal.");
    const performed = requestTypeIds.map((id) => animal.procedures.find(({ requestTypeId }) => requestTypeId === id));
    if (performed.some((procedure) => procedure?.status !== ProcedureStatus.SCHEDULED)) {
      throw httpError(409, "Selecione apenas procedimentos agendados deste animal.");
    }
    const { weight: recordedWeight, slotKey } = requireWeighedVisit(reception, animalIndex, requestTypeIds);
    if (recordedWeight !== weight) throw httpError(409, "O peso aferido foi alterado. Atualize o atendimento e revise as doses.");
    const visitKey = JSON.stringify([animalId, slotKey]);
    if (completedSlots.has(visitKey)) throw httpError(400, "Selecione uma única linha por animal e horário.");
    completedSlots.add(visitKey);
    if (Boolean(microchip) !== performed.some(({ name }) => isMicrochipProcedure(name))) {
      throw httpError(400, "Informe o microchip somente quando a microchipagem for realizada.");
    }
    const automatic = medications.some(({ source }) => source === AttendanceDoseSource.SUGGESTED);
    const registered = automatic
      ? animalView(await findOwnedAnimal(client, { id: animalId, municipalityId, internal: true, lock: true }))
      : null;
    const clinicalMedications = medications.map(({ medicationId, quantity, unit, version, source }) => {
      const medication = options.medications.find(({ id }) => id === medicationId);
      if (!medication || medication.version !== version) throw httpError(409, "O catálogo mudou. Atualize a tela e revise os medicamentos.");
      if (source === AttendanceDoseSource.SUGGESTED) {
        const dose = suggestAttendanceDose(medication, registered, recordedWeight, options);
        if (dose?.quantity !== quantity || dose.unit !== unit) {
          throw httpError(409, "A dose sugerida mudou. Confira os dados do animal e revise a dose antes de finalizar.");
        }
      }
      return { name: medication.name, dose: `${quantity} ${unit}`, medicationId, quantity, unit, source, version };
    });
    prepared.push({ id: randomUUID(), animalId, municipalityId, userId: user.id, requestId: request.id,
      visit: { weightKg: Number(recordedWeight), medications: clinicalMedications, vaccines: [], requestTypeIds, professionalName: professional.name,
        professionalRegistry: professional.registry?.trim() || undefined } });
  }
  return prepared;
}

export async function saveQuickAttendanceVisits(client, visits) {
  for (const visit of visits) {
    if (!(await insertClinicalVisit(client, visit))) throw httpError(409, "O registro clínico já existe. Atualize o processo.");
  }
}
