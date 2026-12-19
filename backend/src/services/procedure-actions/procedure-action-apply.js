import {
  CLOSED_WITHOUT_ATTENDANCE, POSITIVE_CLOSURE, ProcedureAction, ProcedureActionErrorCode, ProcedureStatus, animalPrescriptionRecords, distinctProcedureSchedules,
  isMicrochipProcedure, isOpenProcedure, needsProcedureAssignment,
} from "../../../../shared/request-procedure-contract.js";
import { RequestHistoryCategory, RequestHistoryEvent, RequestScheduleHistoryTitle } from "../../../../shared/request-history-contract.js";
import { RequestStatus } from "../../../../shared/request-contract.js";
import { procedureGroupScheduleSelection, scheduleDate } from "../../../../shared/schedule-contract.js";
import { DocumentSequence } from "../../../../shared/document-number-contract.js";
import { nextDocumentNumber } from "../../repositories/document-numbers.js";
import { checkProcedureSchedule } from "../schedule/schedule-booking.js";
import { assertRequiredDocumentsApproved } from "../documents/document-review-state.js";
import { RECEPTION_WORKFLOW_KEY, procedureReceptionVisit, receptionVisits } from "../../../../shared/request-reception-contract.js";
import { applyReception, requireWeighedVisit } from "./procedure-reception.js";
import { MicrochipDeclaration, MicrochipStatus, MIN_MICROCHIP_LENGTH } from "../../../../shared/animal-contract.js";
import { findOwnedAnimal } from "../../repositories/registered-animals.js";
import { confirmAnimalMicrochip } from "../registered-animals/animal-transitions.js";
import { requireLiveAnimal } from "../registered-animals/animal-data.js";

function fail(message, status = 409, code) {
  throw Object.assign(new Error(message), { status, code });
}

const nameOf = (animal, index) => animal.name || `Animal ${index + 1}`;
const scheduleText = (schedule) => [schedule?.date, schedule?.slotTime, schedule?.locationName].filter(Boolean).join(" · ");
const sameSlot = (a, b) => scheduleDate(a?.date) === scheduleDate(b.date) && a?.occurrenceKey === b.occurrenceKey && a?.slotTime === b.slotTime;

function findTarget(animals, { animalIndex, requestTypeId }) {
  const animal = animals[animalIndex];
  const procedure = animal?.procedures.find((item) => item.requestTypeId === requestTypeId);
  if (!procedure) fail("Procedimento não encontrado neste processo.", 404);
  return { animal, procedure };
}

function requireAssignment(request) {
  if (needsProcedureAssignment(request)) {
    fail("Atribua um setor e um usuário ao processo antes de continuar.");
  }
}

async function applySchedule(client, { request, animals, input, settings, now, stamp, addEvent }) {
  const open = animals.flatMap((animal) => animal.procedures.filter(isOpenProcedure));
  if (!open.length) fail("O processo não tem procedimentos pendentes para agendar.");
  const reschedule = input.action === ProcedureAction.RESCHEDULE;
  const confirmed = request.status === RequestStatus.SCHEDULED || open.some(({ status }) => status === ProcedureStatus.SCHEDULED);
  if (confirmed && !reschedule) fail("A situação do agendamento mudou. Atualize o processo.");
  requireAssignment(request);
  assertRequiredDocumentsApproved(settings, request, animals);
  const previous = distinctProcedureSchedules(animals);
  const booking = { request, animals, now };
  const reservation = confirmed ? null : await checkProcedureSchedule(client, { ...booking, selection: procedureGroupScheduleSelection(previous) });
  if (reschedule && reservation?.schedule) {
    fail("A reserva atual está disponível. Use Confirmar Agenda.", 409, ProcedureActionErrorCode.RESERVATION_AVAILABLE);
  }
  const { schedule, error, status } = reschedule ? await checkProcedureSchedule(client, { ...booking, selection: input.schedule }) : reservation;
  if (!schedule) fail(error, reschedule ? status : 409, reschedule ? undefined : ProcedureActionErrorCode.RESERVATION_UNAVAILABLE);
  if (reschedule && open.every((procedure) => procedure.status === ProcedureStatus.SCHEDULED && sameSlot(procedure.schedule, schedule))) {
    fail("Escolha um horário diferente do agendamento atual.");
  }
  const staysPending = reschedule && !confirmed;
  for (const procedure of open) Object.assign(procedure, stamp, { schedule, status: staysPending ? ProcedureStatus.WAITING : ProcedureStatus.SCHEDULED });
  const detail = [reschedule && previous.length ? `Anterior: ${previous.map(scheduleText).join(" / ")}` : "",
    `Horário: ${scheduleText(schedule)}`, input.schedule?.reason ? `Motivo: ${input.schedule.reason}` : "",
    staysPending ? "Aguardando confirmação" : ""].filter(Boolean).join(" · ");
  addEvent(reschedule ? RequestScheduleHistoryTitle.CHANGED : RequestScheduleHistoryTitle.CONFIRMED, detail, RequestHistoryCategory.SCHEDULE,
    reschedule ? RequestHistoryEvent.SCHEDULE_CHANGED : RequestHistoryEvent.SCHEDULE_CONFIRMED);
  return { previousSchedule: previous[0] };
}

function applyHealth(animals, edits, stamp, addEvent) {
  for (const { animalIndex, conditions, allergies, microchip } of edits) {
    const animal = animals[animalIndex];
    if (!animal) fail("Animal não encontrado neste processo.", 404);
    if (!animal.procedures.some(isOpenProcedure)) fail("Os procedimentos deste animal já foram encerrados.");
    let changed = false;
    for (const [key, value] of Object.entries({ doencas: conditions, alergias: allergies })) {
      if (value === undefined || value === (animal[key] || "")) continue;
      animal[key] = value;
      changed = true;
    }
    if (microchip !== undefined) {
      const procedures = animal.procedures.filter((item) => isOpenProcedure(item) && isMicrochipProcedure(item.name, item.requestTypeId));
      if (!procedures.length) fail("O código do microchip só pode ser salvo no procedimento de microchipagem.", 400);
      for (const procedure of procedures) {
        if (microchip === (procedure.microchip || "")) continue;
        Object.assign(procedure, stamp, { microchip });
        changed = true;
      }
    }
    if (changed) addEvent("Informações de saúde atualizadas", nameOf(animal, animalIndex), RequestHistoryCategory.HEALTH);
  }
}

function setConfirmedMicrochip(animal, chip) {
  Object.assign(animal, { hasChip: MicrochipDeclaration.YES, microchip: chip, confirmedMicrochip: chip, microchipStatus: MicrochipStatus.CONFIRMED });
}

function applyOutcomes({ request, animals, input, stamp, addEvent }) {
  const absent = input.action === ProcedureAction.NO_SHOW;
  if (!absent && input.results.length) requireAssignment(request);
  const visits = !absent && input.results.length ? receptionVisits(request, animals) : [];
  applyHealth(animals, input.health, stamp, addEvent);
  return input.results.map((target) => {
    const { animal, procedure } = findTarget(animals, target);
    if (procedure.status !== ProcedureStatus.SCHEDULED) fail("Só é possível registrar resultado para procedimentos agendados.");
    if (!absent) requireWeighedVisit(visits, target.animalIndex, [target.requestTypeId]);
    const quickVisit = input.visits?.find(({ animalIndex, requestTypeIds }) => animalIndex === target.animalIndex && requestTypeIds.includes(target.requestTypeId));
    const microchipping = !absent && isMicrochipProcedure(procedure.name, procedure.requestTypeId);
    const chip = microchipping ? quickVisit?.microchip ?? procedure.microchip : "";
    if (microchipping) {
      if (!chip || chip.length < MIN_MICROCHIP_LENGTH) fail("Informe o código do microchip aplicado ou lido (mínimo de 4 caracteres).", 400);
      setConfirmedMicrochip(animal, chip);
      procedure.microchip = chip;
    }
    Object.assign(procedure, stamp, { status: absent ? ProcedureStatus.NO_SHOW : ProcedureStatus.DONE });
    const detail = [nameOf(animal, target.animalIndex), procedure.name, chip && `Microchip: ${chip}`].filter(Boolean).join(" · ");
    const title = absent ? "Não comparecimento registrado" : procedure.supplemental ? "Procedimento complementar realizado" : "Procedimento realizado";
    addEvent(title, detail, RequestHistoryCategory.SCHEDULE);
    return { ...target, animal, procedure, chip };
  });
}

function applyRemoval({ request, animals, input, stamp, addEvent }) {
  const { animal, procedure } = findTarget(animals, input.target);
  if (!isOpenProcedure(procedure)) fail("Este procedimento já tem um resultado.");
  const visit = procedureReceptionVisit(receptionVisits(request, animals), input.target.animalIndex, procedure);
  if (visit?.record?.arrivedAt) fail("O procedimento não pode ser removido após o registro de chegada.");
  Object.assign(procedure, stamp, { status: ProcedureStatus.REMOVED, removalReason: input.reason });
  addEvent("Procedimento removido", `${nameOf(animal, input.target.animalIndex)} · ${procedure.name} · Motivo: ${input.reason}`, RequestHistoryCategory.SCHEDULE);
}

async function applyPrescriptions(client, { request, animals, input, stamp, addEvent }) {
  for (const { animalIndex, ...draft } of input.prescriptions) {
    const animal = animals[animalIndex];
    if (!animal) fail("Animal não encontrado neste processo.", 404);
    const procedure = draft.requestTypeId && findTarget(animals, { animalIndex, requestTypeId: draft.requestTypeId }).procedure;
    if (procedure?.status === ProcedureStatus.REMOVED) fail("Este procedimento foi removido.");
    const records = animalPrescriptionRecords(animal);
    const active = records.findLast((entry) => !entry.archived);
    const fields = ["text", "requestTypeId", "professionalName", "professionalRegistry"];
    if ((!draft.text && !active) || (active && fields.every((key) => (active[key] || "") === (draft[key] || "")))) continue;
    animal.prescriptions = records.map((entry) => entry === active ? { ...entry, archived: true } : entry);
    for (const item of animal.procedures) delete item.prescription;
    if (draft.text) {
      const number = await nextDocumentNumber(client, { municipalityId: request.municipality_id, sequence: DocumentSequence.PRESCRIPTION });
      animal.prescriptions.push({ ...draft, number, issuedAt: stamp.updatedAt, issuedBy: stamp.updatedBy });
    }
    addEvent(!draft.text ? "Receita removida" : active ? "Receita alterada" : "Receita emitida",
      [nameOf(animal, animalIndex), procedure?.name].filter(Boolean).join(" · "), RequestHistoryCategory.HEALTH);
  }
}

function closeAttendance({ request, animals, addEvent }) {
  const procedures = animals.flatMap((animal) => animal.procedures);
  if (animals.some(({ procedures: items }) => !items.length) || !procedures.length
    || procedures.some(isOpenProcedure) || ![RequestStatus.NEW, RequestStatus.SCHEDULED].includes(request.status)) {
    fail("Classifique todos os procedimentos antes de encerrar o atendimento.");
  }
  const done = procedures.filter(({ status }) => status === ProcedureStatus.DONE).length;
  const removed = procedures.filter(({ status }) => status === ProcedureStatus.REMOVED).length;
  addEvent(done ? POSITIVE_CLOSURE : CLOSED_WITHOUT_ATTENDANCE, `${done} realizado(s) · ${procedures.length - done - removed} não realizado(s) · ${removed} removido(s)`,
    RequestHistoryCategory.PROCESS, RequestHistoryEvent.ATTENDANCE_CLOSED);
}

export async function applyProcedureAction(client, { request, animals, input, settings, user, supplementalProcedures = [], now = new Date() }) {
  const stamp = { updatedAt: now.toISOString(), updatedBy: user.id };
  const events = [];
  const addEvent = (title, notes, category, event, details) => events.push({
    title, notes, category, ...(event ? { event } : {}), ...details, by: user.id, at: now,
  });
  const context = { request, animals, input, settings, now, stamp, addEvent };
  if ([ProcedureAction.CONFIRM_SCHEDULE, ProcedureAction.RESCHEDULE, ProcedureAction.CLOSE].includes(input.action)
    && (!animals.length || animals.some(({ procedures }) => !procedures.length))) {
    fail("Confira os procedimentos dos animais no cadastro deste processo.");
  }
  let outcomes = [];
  let previousSchedule;
  let closed = false;
  let updatedRequest = request;
  switch (input.action) {
    case ProcedureAction.CONFIRM_MICROCHIP: {
      const animal = animals[input.animalIndex];
      if (!animal?.id || !animal.declaredMicrochip) fail("O animal não tem microchip declarado para conferência.");
      const municipalityId = request.municipality_id;
      const record = await findOwnedAnimal(client, { id: animal.id, municipalityId, internal: true, lock: true });
      requireLiveAnimal(record);
      if ((record.microchip || record.metadata?.declaredMicrochip) !== animal.declaredMicrochip) {
        fail("O microchip da ficha mudou. Confira o registro do animal.");
      }
      const confirmed = await confirmAnimalMicrochip(client, { animal: record, microchip: animal.declaredMicrochip,
        municipalityId, user, requestId: request.id });
      if (animal.confirmedMicrochip === confirmed.microchip) return { request, events, outcomes, closed };
      setConfirmedMicrochip(animal, confirmed.microchip);
      for (const procedure of animal.procedures) {
        if (isOpenProcedure(procedure) && isMicrochipProcedure(procedure.name, procedure.requestTypeId)) procedure.microchip = confirmed.microchip;
      }
      addEvent("Microchip conferido", nameOf(animal, input.animalIndex), RequestHistoryCategory.HEALTH);
      break;
    }
    case ProcedureAction.REGISTER_ARRIVAL:
    case ProcedureAction.RECORD_WEIGHT:
      updatedRequest = applyReception(context);
      return { request: updatedRequest, events, outcomes, closed };
    case ProcedureAction.CONFIRM_SCHEDULE:
    case ProcedureAction.RESCHEDULE:
      ({ previousSchedule } = await applySchedule(client, context));
      if (input.action === ProcedureAction.RESCHEDULE && request.workflow_data?.[RECEPTION_WORKFLOW_KEY]) {
        const { [RECEPTION_WORKFLOW_KEY]: _reception, ...workflow } = request.workflow_data;
        updatedRequest = { ...request, workflow_data: workflow };
      }
      break;
    case ProcedureAction.SAVE:
    case ProcedureAction.NO_SHOW:
      outcomes = applyOutcomes(context);
      break;
    case ProcedureAction.REMOVE:
      applyRemoval(context);
      break;
    case ProcedureAction.PRESCRIPTION:
      await applyPrescriptions(client, context);
      break;
    case ProcedureAction.QUICK_ATTENDANCE:
      assertRequiredDocumentsApproved(settings, request, animals);
      // A procedure added during the visit joins its time and is registered as done together with the scheduled ones.
      for (const { animalIndex, ...procedure } of supplementalProcedures) {
        animals[animalIndex].procedures.push({ ...procedure, status: ProcedureStatus.SCHEDULED, microchip: "", prescription: null,
          rejection: null, supplemental: true });
      }
      outcomes = applyOutcomes(context);
      for (const { animalIndex, microchip } of input.visits) {
        if (!microchip) continue;
        const animal = animals[animalIndex];
        const animalId = animal.id || (animalIndex === 0 ? request.animal_id : "");
        const municipalityId = request.municipality_id;
        const registered = await findOwnedAnimal(client, { id: animalId, municipalityId, internal: true, lock: true });
        requireLiveAnimal(registered);
        const confirmed = await confirmAnimalMicrochip(client, { animal: registered, microchip, municipalityId, user, requestId: request.id });
        setConfirmedMicrochip(animal, confirmed.microchip);
        if (registered.microchip !== confirmed.microchip) {
          addEvent("Microchip conferido", nameOf(animal, animalIndex), RequestHistoryCategory.HEALTH);
        }
      }
      if (animals.every(({ procedures }) => procedures.length && !procedures.some(isOpenProcedure))) {
        closeAttendance(context);
        closed = true;
      }
      break;
    case ProcedureAction.CLOSE:
      outcomes = applyOutcomes(context);
      closeAttendance(context);
      closed = true;
      break;
  }
  if (!events.length) fail("Nenhuma alteração para salvar.");
  return { request: updatedRequest, events, outcomes, previousSchedule, closed };
}
