import { ProcedureStatus, animalPrescriptionRecords, resolveRequestProcedures } from "../../../../shared/request-procedure-contract.js";
import { isProcedureRequest } from "../../../../shared/request-contract.js";
import { scheduleDate } from "../../../../shared/schedule-contract.js";
import { documentsVisibleToUser } from "../documents/document-policy.js";

export function animalRequestFacts(requests, animalId, user, now = new Date(), requestTypes = []) {
  const procedures = [], receipts = [], documents = [];
  for (const request of requests) {
    if (isProcedureRequest(request.request_type)) {
      const animals = resolveRequestProcedures(request, requestTypes);
      const animal = animals.find((row) => row.id === animalId) || (request.animal_id === animalId && !animals[0]?.id ? animals[0] : null);
      if (animal) {
        procedures.push(...animal.procedures.map(({ status, name, schedule, updatedAt }) => ({
          status, name, schedule: schedule ? { ...schedule, date: scheduleDate(schedule.date) } : null,
          at: updatedAt || request.updated_at || request.created_at, protocol: request.protocol,
        })));
        for (const receipt of animalPrescriptionRecords(animal)) {
          const { number, issuedAt, professionalName, professionalRegistry, text, archived } = receipt;
          receipts.push({ number, issuedAt, professionalName, professionalRegistry, text, archived, protocol: request.protocol });
        }
      }
    }
    for (const doc of documentsVisibleToUser(request.documents, user) || []) {
      documents.push({ requestId: request.id, protocol: request.protocol, id: doc.attachmentId, name: doc.name || "Documento" });
    }
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (key) => parts.find((part) => part.type === key)?.value;
  const date = [get("year"), get("month"), get("day")].join("-");
  const time = [get("hour"), get("minute")].join(":");
  const nextSchedule = procedures
    .filter(({ status, schedule }) => status === ProcedureStatus.SCHEDULED && schedule?.date
      && (schedule.date > date || (schedule.date === date && (!schedule.slotTime || schedule.slotTime >= time))))
    .sort((a, b) => a.schedule.date.localeCompare(b.schedule.date) || (a.schedule.slotTime || "").localeCompare(b.schedule.slotTime || ""))[0] || null;
  const latestProcedure = procedures.filter((entry) => entry.status === ProcedureStatus.DONE)
    .sort((a, b) => new Date(b.at) - new Date(a.at))[0] || null;
  return { procedures, receipts, documents, nextSchedule, latestProcedure };
}
