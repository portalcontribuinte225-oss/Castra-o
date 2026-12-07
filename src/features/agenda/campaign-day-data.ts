import { getItemMunicipalityId } from "../../domain";
import type { AnyRecord } from "../../types";
import { RequestDocumentStage, RequestDocumentStageLabel } from "../../../shared/document-reuse-contract.js";
import { ProcedureStatus, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { procedureReceptionVisit, receptionSlotKey, receptionVisits } from "../../../shared/request-reception-contract.js";
import { buildScheduleOccurrences, matchesScheduleOccurrence, scheduleDate, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import { processAnimalLabel, procedureStatusLabels } from "../process-modal/process-labels";

export function campaignDayRows(stop: ReturnType<typeof buildScheduleOccurrences>[number], requests: AnyRecord[], requestTypes: AnyRecord[]) {
  const rows = requests.filter((request) => getItemMunicipalityId(request) === stop.municipalityId).flatMap((request) => {
    const animals = resolveRequestProcedures(request, requestTypes);
    const visits = receptionVisits(request, animals);
    return animals.flatMap((animal, index) => {
      const bySlot = new Map<string, typeof animal.procedures>();
      for (const procedure of animal.procedures) {
        const schedule = procedure.schedule;
        if (!schedule || scheduleDate(schedule.date) !== scheduleDate(stop.date) || !matchesScheduleOccurrence(stop, schedule.occurrenceKey) || procedure.status === ProcedureStatus.REMOVED) continue;
        const key = receptionSlotKey(schedule);
        const group = bySlot.get(key);
        if (group) group.push(procedure);
        else bySlot.set(key, [procedure]);
      }
      return [...bySlot.entries()].map(([slotKey, procedures]) => {
        const schedule = procedures[0].schedule;
        const slot = stop.slots.find(({ time }) => time === schedule.slotTime);
        const visit = procedureReceptionVisit(visits, index, procedures[0]);
        const documents = request.documentStage || request.workflowData?.documentStage || request.workflow_data?.documentStage;
        const statuses = [...new Set<string>(procedures.map(({ status }) => procedureStatusLabels[status] || status))];
        return {
          key: JSON.stringify([request.id, index, slotKey]), request, animalIndex: index, slotKey,
          time: schedule.slotTime || "", label: scheduleSlotLabel({ time: schedule.slotTime, endTime: schedule.endTime || slot?.endTime }),
          animal: processAnimalLabel(animal, index), procedures: procedures.map(({ name }) => name).join(", "),
          documentStatus: RequestDocumentStageLabel[documents] || "—", weight: visit?.weight || "", arrived: Boolean(visit?.record?.arrivedAt),
          status: statuses.join(" / "), canConfirm: procedures.every(({ status }) => status === ProcedureStatus.WAITING)
            && documents !== RequestDocumentStage.PENDING && documents !== RequestDocumentStage.CORRECTION,
          canArrive: Boolean(visit?.animalId && !visit.record?.arrivedAt),
        };
      });
    });
  });
  return rows.sort((a, b) => a.time.localeCompare(b.time) || String(a.request.protocol).localeCompare(String(b.request.protocol)));
}

export type CampaignDayRow = ReturnType<typeof campaignDayRows>[number];
