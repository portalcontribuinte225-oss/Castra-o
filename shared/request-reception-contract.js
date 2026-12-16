import { RequestOrigin } from "./request-contract.js";
import { ProcedureStatus } from "./request-procedure-contract.js";
import { attendanceWeight } from "./quick-attendance-contract.js";
import { scheduleDate } from "./schedule-contract.js";

export const RECEPTION_WORKFLOW_KEY = "procedureReception";

export const WHATSAPP_INTAKE_KEY = "whatsappIntake";

export function receptionIntake(request) {
  const workflow = request.workflow_data || request.workflowData;
  const intake = workflow?.[WHATSAPP_INTAKE_KEY];
  const municipalityId = request.municipality_id || request.municipalityId;
  if (request.origin !== RequestOrigin.WHATSAPP || !municipalityId || intake?.municipalityId !== municipalityId
    || !intake.acknowledgedAt || !Array.isArray(intake.documents) || typeof intake.needsCpf !== "boolean") return null;
  return intake;
}

export function receptionSlotKey(schedule) {
  const date = scheduleDate(schedule?.date);
  if (!date) return "";
  return JSON.stringify([date, schedule.occurrenceKey || "", schedule.slotTime || "", schedule.occurrenceKey ? "" : schedule.locationName || ""]);
}

export function procedureReceptionVisit(visits, animalIndex, procedure) {
  const slotKey = receptionSlotKey(procedure.schedule);
  return visits.find((visit) => visit.animalIndex === animalIndex && visit.slotKey === slotKey);
}

export function receptionVisits(request, animals) {
  const workflow = request.workflow_data || request.workflowData;
  const records = Array.isArray(workflow?.[RECEPTION_WORKFLOW_KEY]) ? workflow[RECEPTION_WORKFLOW_KEY] : [];
  return animals.flatMap((animal, animalIndex) => {
    const animalId = animal.id || (animalIndex === 0 ? request.animal_id : "");
    const visits = new Map();
    for (const procedure of animal.procedures || []) {
      const slotKey = receptionSlotKey(procedure.schedule);
      if (!slotKey || procedure.status !== ProcedureStatus.SCHEDULED) continue;
      if (!visits.has(slotKey)) {
        const record = animalId ? records.find((item) => item?.animalId === animalId && item.slotKey === slotKey) : undefined;
        const weight = record?.arrivedAt ? attendanceWeight(record.weight) || "" : "";
        visits.set(slotKey, { animal, animalId, animalIndex, slotKey, schedule: procedure.schedule, procedures: [], record, weight });
      }
      visits.get(slotKey).procedures.push(procedure);
    }
    return [...visits.values()];
  });
}
