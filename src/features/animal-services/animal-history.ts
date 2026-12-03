import { RequestKind, RequestStatus } from "../../../shared/request-contract.js";
import { AnimalRecordType } from "../../../shared/animal-history-contract.js";
import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import type { AnimalHistoryItem, AnimalProcedure, ClinicalMedication, ClinicalVisit } from "./animal-service-types";

export enum AnimalHistoryTone { DANGER = "danger", TRANSFER = "transfer", SUCCESS = "success", SCHEDULED = "scheduled", NEUTRAL = "neutral" }

const deathTypes: string[] = [RequestKind.DEATH, AnimalRecordType.DEATH_REQUEST];
const transferTypes: string[] = [RequestKind.TRANSFER, AnimalRecordType.TRANSFER_REQUEST];

const historyTitles: Record<string, string> = {
  [RequestKind.DEATH]: "Registro de óbito",
  [RequestKind.TRANSFER]: "Troca de tutor",
  [AnimalRecordType.DEATH_REQUEST]: "Solicitação de óbito",
  [AnimalRecordType.TRANSFER_REQUEST]: "Solicitação de troca de tutor",
  [AnimalRecordType.PROCEDURE_REQUEST]: "Solicitação de procedimento",
  [AnimalRecordType.SURGERY_DONE]: "Cirurgia realizada",
  [AnimalRecordType.REQUEST]: "Solicitação",
};

export function animalHistoryTitle(item: Partial<AnimalHistoryItem> = {}): string {
  return historyTitles[item.type || ""] || item.title || item.type || "Evento";
}

export function animalScheduleLabel(item: AnimalProcedure | null) {
  const schedule = item?.schedule;
  if (!schedule) return "";
  return [displayScheduleDate(schedule.date), schedule.slotTime, schedule.locationName].filter(Boolean).join(" · ");
}

export function medicationDetails(medication: ClinicalMedication): string[] {
  return [
    medication.dose && `Dose: ${medication.dose}`,
    medication.route && `Via: ${medication.route}`,
    medication.interval && `Intervalo: ${medication.interval}`,
    medication.duration && `Duração: ${medication.duration}`,
  ].filter(Boolean);
}

export function clinicalVisitLines(visit: ClinicalVisit): string[] {
  return [
    [visit.professionalName, visit.professionalRegistry].filter(Boolean).join(" · "),
    visit.weightKg != null && "Peso: " + visit.weightKg.toLocaleString("pt-BR") + " kg",
    visit.anamnesis && "Anamnese: " + visit.anamnesis, visit.exam && "Exame: " + visit.exam,
    visit.anesthesia && "Anestesia: " + visit.anesthesia,
    ...visit.medications.map((medication) => [`Medicamento: ${medication.name}`, ...medicationDetails(medication)].join(" · ")),
    ...visit.vaccines.map((vaccine) => ["Vacina: " + vaccine.name, vaccine.lot && "Lote: " + vaccine.lot,
      vaccine.manufacturer && "Fabricante: " + vaccine.manufacturer, vaccine.nextDose && "Próxima dose: " + vaccine.nextDose].filter(Boolean).join(" · ")),
  ].filter((line): line is string => Boolean(line));
}

export function animalHistoryTone(item: Partial<AnimalHistoryItem> = {}): AnimalHistoryTone {
  if (deathTypes.includes(item.type)) return AnimalHistoryTone.DANGER;
  if (transferTypes.includes(item.type)) return AnimalHistoryTone.TRANSFER;
  if (item.type === AnimalRecordType.SURGERY_DONE) return AnimalHistoryTone.SUCCESS;
  if (item.status === RequestStatus.SCHEDULED) return AnimalHistoryTone.SCHEDULED;
  return AnimalHistoryTone.NEUTRAL;
}
