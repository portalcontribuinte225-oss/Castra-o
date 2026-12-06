import { randomUUID } from "node:crypto";
import { ANIMAL_SEX_OPTIONS, isValidMicrochip } from "../../../../shared/animal-contract.js";
import { DOSE_UNITS, MEDICATION_SETTINGS_CONFIG_KEY, hasWeightRange, positiveMedicationDecimal } from "../../../../shared/medication-settings-contract.js";
import {
  AttendanceDoseSource, MAX_ATTENDANCE_MEDICATIONS, attendanceWeight, suggestAttendanceDose,
} from "../../../../shared/quick-attendance-contract.js";
import { MAX_REQUEST_ANIMALS, MAX_REQUEST_TYPES_PER_ANIMAL } from "../../../../shared/request-types-contract.js";
import { hasMicrochipProcedure, isMicrochipProcedure, ProcedureStatus, submissionRequestTypes } from "../../../../shared/request-procedure-contract.js";
import { receptionVisits } from "../../../../shared/request-reception-contract.js";
import { requireWeighedVisit } from "./procedure-reception.js";
import { lockConfigValue, readConfigValue } from "../../repositories/config-values.js";
import { insertClinicalVisit } from "../../repositories/clinical-visits.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { userHasWorkspaceAction } from "../config-permission.js";
import { WorkspaceAction } from "../../../../shared/config-permission-contract.js";
import { loadMedicationOptions, medicationView } from "../medication-settings/medication-catalog.js";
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
  const medications = (catalog ?? []).map(medicationView).map(({ rules, procedureIds, ...medication }) => {
    const usableRules = rules.filter((rule) => hasWeightRange(rule)
      && rule.speciesIds.every((id) => options.species.some((species) => species.id === id)));
    const links = procedureIds.filter((id) => options.procedures.some((procedure) => procedure.id === id));
    return { ...medication, procedureIds: links, rules: usableRules };
  });
  return { species: options.species, medications, sexes: ANIMAL_SEX_OPTIONS,
    microchipProcedures: options.procedures.filter(({ name, id }) => isMicrochipProcedure(name, id)) };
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
    const supplementalMicrochipTypeId = visit.supplementalMicrochipTypeId;
    if (supplementalMicrochipTypeId !== undefined && (typeof supplementalMicrochipTypeId !== "string"
      || !supplementalMicrochipTypeId.trim() || supplementalMicrochipTypeId.length > 200)) {
      throw httpError(400, "Selecione um procedimento complementar válido.");
    }
    if (typeof microchip !== "string" || (microchip && !isValidMicrochip(microchip))) {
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
    if (new Set(medications.map(({ medicationId }) => medicationId)).size !== medications.length) {
      throw httpError(400, "Revise os medicamentos repetidos deste animal.");
    }
    return { animalIndex: visit.animalIndex, weight, requestTypeIds, microchip: microchip.toUpperCase(), medications, supplementalMicrochipTypeId };
  });
  const targets = visits.flatMap(({ animalIndex, requestTypeIds, supplementalMicrochipTypeId }) =>
    [...requestTypeIds, ...(supplementalMicrochipTypeId ? [supplementalMicrochipTypeId] : [])].map((id) => JSON.stringify([animalIndex, id])));
  if (new Set(targets).size !== targets.length) throw httpError(400, "O lote contém procedimentos repetidos.");
  return visits;
}

export async function prepareQuickAttendance(client, { request, animals, visits, user, professional, settings }) {
  const municipalityId = request.municipality_id;
  if (visits.some(({ medications }) => medications.length)) await lockConfigValue(client, MEDICATION_SETTINGS_CONFIG_KEY, municipalityId);
  const options = await quickAttendanceOptions(municipalityId, client);
  const reception = receptionVisits(request, animals);
  const prepared = [];
  const completedSlots = new Set();
  const supplementedAnimals = new Set();
  const eligibleTypes = submissionRequestTypes(settings.requestTypes, municipalityId, true);
  for (const { animalIndex, weight, microchip, requestTypeIds, medications, supplementalMicrochipTypeId } of visits) {
    const animal = animals[animalIndex];
    const animalId = animal?.id || (animalIndex === 0 ? request.animal_id : "");
    if (!animal || !isUuid(animalId)) throw httpError(409, "Abra a solicitação e confira o cadastro do animal.");
    const performed = requestTypeIds.map((id) => animal.procedures.find(({ requestTypeId }) => requestTypeId === id));
    if (performed.some((procedure) => procedure?.status !== ProcedureStatus.SCHEDULED)) {
      throw httpError(409, "Selecione apenas procedimentos agendados deste animal.");
    }
    const { weight: recordedWeight, slotKey, record, schedule } = requireWeighedVisit(reception, animalIndex, requestTypeIds);
    if (recordedWeight !== weight) throw httpError(409, "O peso aferido foi alterado. Atualize o atendimento e revise as doses.");
    const visitKey = JSON.stringify([animalId, slotKey]);
    if (completedSlots.has(visitKey)) throw httpError(400, "Selecione uma única linha por animal e horário.");
    completedSlots.add(visitKey);
    const type = supplementalMicrochipTypeId && eligibleTypes.find(({ id }) => id === supplementalMicrochipTypeId);
    if (supplementalMicrochipTypeId && (!type || !isMicrochipProcedure(type.name, type.id) || hasMicrochipProcedure(animal) || supplementedAnimals.has(animalId))) {
      throw httpError(409, "A microchipagem complementar não está disponível para este animal.");
    }
    if (Boolean(microchip) !== (Boolean(type) || performed.some(({ name, requestTypeId }) => isMicrochipProcedure(name, requestTypeId)))) {
      throw httpError(400, "Informe o microchip somente quando a microchipagem for realizada.");
    }
    const registered = medications.length || type
      ? animalView(await findOwnedAnimal(client, { id: animalId, municipalityId, internal: true, lock: true }))
      : null;
    if (medications.length && !registered) throw httpError(409, "Confira o cadastro do animal antes de registrar os medicamentos.");
    if (type && registered.confirmedMicrochip) throw httpError(409, "Este animal já tem um microchip confirmado.");
    if (type) supplementedAnimals.add(animalId);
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
      ...(type && { supplementalMicrochip: { animalIndex, requestTypeId: type.id, name: type.name, schedule, microchip } }),
      visit: { weightKg: Number(recordedWeight), weighedAt: record?.weighedAt,
        medications: clinicalMedications, vaccines: [], requestTypeIds: type ? [...requestTypeIds, type.id] : requestTypeIds, professionalName: professional.name,
        professionalRegistry: professional.registry?.trim() || undefined } });
  }
  return prepared;
}

export async function saveQuickAttendanceVisits(client, visits) {
  for (const visit of visits) {
    if (!(await insertClinicalVisit(client, visit))) throw httpError(409, "O registro clínico já existe. Atualize o processo.");
  }
}
