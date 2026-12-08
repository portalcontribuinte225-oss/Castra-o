import { getItemMunicipalityId, IN_PROCEDURE_LABEL, normalizeScheduleDateText, requestResultLabel, requestTypeLabel, requestTypeLabels, statusLabels } from "../../domain";
import type { AnyRecord } from "../../types";
import { groupBy } from "../../group-by";
import { RequestStatus, RequestTag, isProcedureRequest, requestStatusOf } from "../../../shared/request-contract.js";
import { ProcedureStatus, deriveRequestStatus, hasStoredProcedures, scheduleFromRequest } from "../../../shared/request-procedure-contract.js";
import { receptionSlotKey } from "../../../shared/request-reception-contract.js";
import { allocateScheduleBookings, buildScheduleOccurrences, requestScheduleBookings, scheduleDate, scheduleSlotTime } from "../../../shared/schedule-contract.js";
import { addCalendarDays, agendaRange, calendarDate, calendarKey } from "./agenda-calendar";
import type { CalendarRange } from "./agenda-calendar";
import { AdoptionVisitStatus, adoptionVisitBooking } from "../../../shared/adoption-contract.js";
import { adoptionVisitLabels } from "../adoption/adoption-visit-data";
import type { AdoptionVisit } from "../adoption/adoption-visit-data";

export type AgendaVisit = {
  id: string;
  date: string;
  time: string;
  location: string;
  animalNames: string[];
  typeLabels: string[];
  status: string;
  label: string;
} & ({ request: AnyRecord; adoption?: never } | { request?: never; adoption: AdoptionVisit });

export function agendaAdoptionVisits(visits: AdoptionVisit[]): AgendaVisit[] {
  return visits.map((adoption) => ({
    id: `adoption:${adoption.id}`, adoption, date: adoption.date, time: adoption.time,
    location: adoption.locationName, animalNames: [], typeLabels: ["Visita de adoção"],
    status: adoption.status === AdoptionVisitStatus.PENDING ? RequestStatus.NEW
      : adoption.status === AdoptionVisitStatus.CONFIRMED ? RequestStatus.SCHEDULED : RequestStatus.COMPLETED,
    label: adoptionVisitLabels[adoption.status],
  }));
}

type Occurrence = ReturnType<typeof buildScheduleOccurrences>[number];
type OccupiedOccurrence = ReturnType<typeof allocateScheduleBookings>[number] & Occurrence;

export type AgendaDay = {
  places: OccupiedOccurrence[];
  visits: AgendaVisit[];
  total: number;
  occupied: number;
  available: number;
  percent: number;
};
export type GetAgendaDay = (date: string) => AgendaDay;
export type OpenAgendaDay = (date: string, trigger: HTMLButtonElement) => void;
export type OpenAgendaProcess = (request: AnyRecord, trigger: HTMLButtonElement) => void;

const isProcedure = (request: AnyRecord) => isProcedureRequest(request.request_type ?? request.type);
const scopedKey = (municipality: string, key: string) => JSON.stringify([municipality, key]);
const normalizeDate = (value: string) => scheduleDate(normalizeScheduleDateText(value));

function storedVisits(request: AnyRecord, typeNames: Map<string, string>): AgendaVisit[] {
  const groups = new Map<string, {
    date: string; time: string; location: string; receptionKey: string; animals: Set<string>; types: Set<string>; procedures: AnyRecord[];
  }>();
  const municipality = getItemMunicipalityId(request);
  const workflow = request.workflowData || request.workflow_data || {};
  const ids = Array.isArray(workflow.requestTypeIds) ? workflow.requestTypeIds : [];
  const names = Array.isArray(workflow.requestTypeNames) ? workflow.requestTypeNames : [];
  for (const animal of request.animals) {
    for (const procedure of Array.isArray(animal.procedures) ? animal.procedures : []) {
      const date = normalizeDate(procedure?.schedule?.date);
      if (!date || procedure.status === ProcedureStatus.REMOVED) continue;
      const { slotTime, locationName = "", occurrenceKey = "" } = procedure.schedule;
      const time = scheduleSlotTime(slotTime);
      const key = JSON.stringify([date, time, occurrenceKey || locationName]);
      const group = groups.get(key) || { date, time, location: locationName, receptionKey: receptionSlotKey(procedure.schedule),
        animals: new Set<string>(), types: new Set<string>(), procedures: [] };
      if (animal.name) group.animals.add(animal.name);
      const typeId = procedure.requestTypeId;
      const typeName = names[ids.indexOf(typeId)] || procedure.name || typeNames.get(scopedKey(municipality, typeId)) || typeNames.get(scopedKey("", typeId));
      const labels = typeName ? [requestTypeLabel({ type: typeName })] : requestTypeLabels(request);
      for (const label of labels) group.types.add(label);
      group.procedures.push(procedure);
      groups.set(key, group);
    }
  }
  const requestStatus = requestStatusOf(request);
  return [...groups].map(([key, group]) => {
    const outcome = deriveRequestStatus([{ procedures: group.procedures }]);
    const status = outcome?.status || requestStatus;
    const label = status === requestStatus ? requestResultLabel(request, group.receptionKey) : outcome?.cancelReason || statusLabels[status];
    return {
      id: JSON.stringify([municipality, request.id, key]), request, date: group.date, time: group.time, location: group.location,
      animalNames: [...group.animals], typeLabels: [...group.types], status, label,
    };
  });
}

export function buildAgendaVisits(requests: AnyRecord[], requestTypes: AnyRecord[] = []): AgendaVisit[] {
  const typeNames = new Map(requestTypes.map((type) => [scopedKey(getItemMunicipalityId(type), type.id), type.name] as const));
  return requests.filter(isProcedure).flatMap((request): AgendaVisit[] => {
    if (hasStoredProcedures(request)) return storedVisits(request, typeNames);
    const schedule = scheduleFromRequest(request);
    const date = normalizeDate(schedule?.date);
    if (!date) return [];
    return [{
      id: JSON.stringify([getItemMunicipalityId(request), request.id, date]), request, date,
      time: scheduleSlotTime(schedule.slotTime || request.scheduleSlotTime || request.scheduleTime),
      location: schedule.locationName, animalNames: (request.animals || []).map((animal) => animal.name).filter(Boolean),
      typeLabels: requestTypeLabels(request), status: requestStatusOf(request), label: requestResultLabel(request),
    }];
  }).sort((left, right) => left.date.localeCompare(right.date) || (left.time || "24:00").localeCompare(right.time || "24:00"));
}

export function agendaDayCapacity(
  days: AnyRecord[], rules: AnyRecord[], requests: AnyRecord[], range: CalendarRange, today: string, adoptionVisits: AdoptionVisit[] = [],
) {
  const occurrences = buildScheduleOccurrences(days, rules, range.from, range.to);
  const historyThrough = calendarKey(addCalendarDays(calendarDate(today), -1));
  const bookings = requests.filter(isProcedure).flatMap((request) => {
    const municipality = getItemMunicipalityId(request);
    return requestScheduleBookings(request, historyThrough).map((booking) => ({ ...booking, municipality }));
  });
  const visitBookings = adoptionVisits.filter(({ status }) => status !== AdoptionVisitStatus.CANCELLED)
    .map((visit) => ({ ...adoptionVisitBooking(visit), municipality: visit.municipalityId }));
  const byDateAndTown = groupBy([...bookings, ...visitBookings], (booking) => scopedKey(booking.municipality, normalizeDate(booking.date)));
  const places = [...groupBy(occurrences, (day) => scopedKey(day.municipalityId, normalizeDate(day.date)))].flatMap(
    ([key, matching]) => allocateScheduleBookings(matching, byDateAndTown.get(key) || []) as OccupiedOccurrence[],
  );
  return groupBy(places, (day) => normalizeDate(day.date));
}

export function agendaDays(capacity: ReturnType<typeof agendaDayCapacity>, visits: AgendaVisit[]): GetAgendaDay {
  const byDate = groupBy(visits, (visit) => visit.date);
  return (date) => {
    const places = capacity.get(date) || [];
    const total = places.reduce((sum, day) => sum + day.vacancies, 0);
    const available = places.reduce((sum, day) => sum + day.remaining, 0);
    const occupied = total - available;
    return { places, total, occupied, available, percent: total ? Math.round(occupied * 100 / total) : 0, visits: byDate.get(date) || [] };
  };
}

export function agendaTimeRows(days: AgendaDay[]) {
  const times = new Set(days.flatMap(({ places, visits }) => [
    ...places.flatMap((place) => place.slots.map((slot) => slot.time)), ...visits.map((visit) => visit.time),
  ]));
  return [...times].sort((left, right) => (left || "24:00").localeCompare(right || "24:00"));
}

export function summarizeAgenda(visits: AgendaVisit[], today: string, range: CalendarRange) {
  const week = agendaRange(calendarDate(today), "week");
  const planned = visits.filter(({ status }) => status !== RequestStatus.CANCELLED && status !== RequestStatus.REJECTED);
  const inPeriod = visits.filter(({ date }) => date >= range.from && date <= range.to);
  return {
    today: planned.filter(({ date }) => date === today).length,
    week: planned.filter(({ date }) => date >= week.from && date <= week.to).length,
    completed: inPeriod.filter(({ status }) => status === RequestStatus.COMPLETED).length,
    cancelled: inPeriod.filter(({ status }) => status === RequestStatus.CANCELLED).length,
  };
}

export function agendaVisitTone({ status, request, label }: AgendaVisit) {
  if (status === RequestStatus.COMPLETED) return "success";
  if (status === RequestStatus.CANCELLED || status === RequestStatus.REJECTED) return "danger";
  if (status === RequestStatus.SCHEDULED && label === IN_PROCEDURE_LABEL) return "in-procedure";
  if (request?.tags?.includes(RequestTag.RESCHEDULED)) return "info";
  return status === RequestStatus.SCHEDULED ? "scheduled" : "pending";
}

export function occupancyLevel(percent: number) {
  if (percent >= 100) return "full";
  if (percent >= 80) return "high";
  return percent >= 50 ? "mid" : "low";
}
