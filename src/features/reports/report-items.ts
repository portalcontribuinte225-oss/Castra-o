import { isValidCpf, normalizeSearchKey, onlyDigits } from "../../utils";
import { getItemMunicipalityId, normalizeRequest, requestResultLabel, requestTypeLabels } from "../../domain";
import type { AnyRecord } from "../../types";
import { attendanceWeight } from "../../../shared/quick-attendance-contract.js";
import { MicrochipStatus, normalizeChip } from "../../../shared/animal-contract.js";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { findRequestClosure } from "../../../shared/request-history-contract.js";
import { isProcedureRequest, RequestOrigin } from "../../../shared/request-contract.js";
import { isClosedRequest, ProcedureStatus, resolveRequestProcedures, scheduleFromRequest } from "../../../shared/request-procedure-contract.js";
import { buildScheduleOccurrences, matchesScheduleOccurrence, scheduleDate, ScheduleKind, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { getRequestStage, requestStageLabels } from "../request-filters/request-stage";
import { buildAssigneeOptions, requestAssigneeKey } from "../request-filters/request-filters";
import { createdDateOf } from "../dashboard/request-outcome";
import { toInputDate } from "../dashboard/dashboard-period";
import { campaign, charged, chipLabels, free, maskCpf, noTutor, outcomeLabels, regular, safeText, unavailable, withTutor,
  type DateField, type ReportItem } from "./report-model";

const dateText = (date: Date | null) => date ? toInputDate(date) : "";
const label = (value: unknown) => String(value || "").trim() || unavailable;

function dayOf(input: string) {
  if (!input) return "";
  const recorded = scheduleDate(input);
  if (recorded) return recorded;
  const stamp = new Date(input);
  return Number.isFinite(stamp.getTime()) ? scheduleLocalDate(stamp) : "";
}

// The current API omits animal size. Keep measured mass separate from any recorded size.
function weightBand(request: AnyRecord, animal: AnyRecord) {
  const records = Array.isArray(request.weightMeasurements) ? request.weightMeasurements : [];
  const latest = records.filter((record) => animal.id && record.animalId === animal.id && attendanceWeight(record.weight))
    .sort((a, b) => String(b.weighedAt).localeCompare(String(a.weighedAt)))[0];
  const kg = Number(attendanceWeight(latest?.weight || animal.weight));
  if (!kg) return unavailable;
  if (kg < 5) return "Menos de 5 kg";
  if (kg < 10) return "5 a menos de 10 kg";
  if (kg < 20) return "10 a menos de 20 kg";
  return "20 kg ou mais";
}

function scheduleLookup(days: AnyRecord[], rules: AnyRecord[]) {
  const cache = new Map<string, ReturnType<typeof buildScheduleOccurrences>>();
  return (town: string, slot: AnyRecord) => {
    const day = scheduleDate(slot?.date);
    if (!day) return { scheduled: "", agenda: unavailable, location: unavailable };
    const key = town + ":" + day;
    if (!cache.has(key)) {
      const belongs = (item: AnyRecord) => getItemMunicipalityId(item) === town;
      cache.set(key, buildScheduleOccurrences(days.filter(belongs), rules.filter(belongs), day, day));
    }
    const matches = cache.get(key)!;
    const occurrence = slot.occurrenceKey ? matches.find((o) => matchesScheduleOccurrence(o, slot.occurrenceKey)) : matches[0];
    const kind = slot.kind || occurrence?.kind;
    return { scheduled: day, agenda: !kind ? unavailable : kind === ScheduleKind.CAMPAIGN ? campaign : regular,
      location: label(slot.locationName || occurrence?.locationName) };
  };
}

// Old protocols can predate per-animal procedures. Never assign the cartesian product of all types to every animal.
function animalsForReport(request: AnyRecord, catalog: AnyRecord[], workflow: AnyRecord) {
  const types = [...catalog];
  const names = requestTypeLabels(request);
  names.forEach((name, index) => {
    const id = workflow.requestTypeIds?.[index] || name;
    if (!types.some((type) => type.id === id)) types.push({ id, name });
  });
  const animals = request.animals.length ? request.animals : [{}];
  const resolved = resolveRequestProcedures({ ...request, animals }, types);
  return resolved.map((animal, index) => {
    if (!isProcedureRequest(request.type) || animal.procedures.length || Array.isArray(animals[index].procedures)
      || (animals.length > 1 && names.length !== 1)) return animal;
    const legacy = { ...animals[index], requestTypeIds: names.map((name, i) => workflow.requestTypeIds?.[i] || name) };
    return resolveRequestProcedures({ ...request, animals: [legacy] }, types)[0];
  });
}

interface ReportSource {
  requests?: AnyRecord[]; selectedMunicipalityId?: string; requestTypes?: AnyRecord[]; municipalities?: AnyRecord[];
  teams?: AnyRecord; scheduleDays?: AnyRecord[]; scheduleRules?: AnyRecord[];
}

export function buildReportItems({ requests = [], selectedMunicipalityId = "", requestTypes = [], municipalities = [],
  teams = {}, scheduleDays = [], scheduleRules = [] }: ReportSource) {
  const lookup = scheduleLookup(scheduleDays, scheduleRules);
  const normalized = requests.filter((request) => !selectedMunicipalityId || getItemMunicipalityId(request) === selectedMunicipalityId)
    .map(normalizeRequest);
  const assignees = new Map(buildAssigneeOptions(normalized, teams.users).map((option) => [option.value, option.label]));
  const result: ReportItem[] = [];
  normalized.forEach((request, requestIndex) => {
    const town = getItemMunicipalityId(request);
    const requestKey = JSON.stringify([town, request.id || (request.protocol === "SEM-ID" ? requestIndex : request.protocol)]);
    const workflow = request.workflowData || request.workflow_data || {};
    const catalog = requestTypes.filter((type) => !getItemMunicipalityId(type) || getItemMunicipalityId(type) === town);
    const names = requestTypeLabels(request);
    const municipality = municipalities.find((entry) => entry.id === town)?.name || request.municipalityName || unavailable;
    const closedAt = isClosedRequest(request) ? dayOf(findRequestClosure(request.rawHistory, request.status)?.at) : "";
    const closed = closedAt || (isClosedRequest(request) ? dayOf(request.updatedAt) : "");
    const created = dateText(createdDateOf(request));
    const stage = requestStageLabels[getRequestStage(request)];
    const resultLabel = safeText(String(requestResultLabel(request)));
    const items: ReportItem[] = [];
    for (const [index, animal] of animalsForReport(request, catalog, workflow).entries()) {
      const animalId = animal.id || animal.animalId || (index === 0 && request.animal_id);
      const band = weightBand(request, animal);
      const animalKey = request.animals.length ? (animalId ? JSON.stringify([town, animalId]) : JSON.stringify([requestKey, index])) : "";
      const without = (animal.tutorship || workflow.tutorship || request.tutorship) === AnimalTutorship.WITHOUT_TUTOR;
      const cpf = without ? "" : onlyDigits(String(request.cpf || ""));
      const valid = isValidCpf(cpf);
      const cpfLabel = without ? noTutor : valid ? maskCpf(cpf)
        : request.origin === RequestOrigin.WHATSAPP && !cpf ? "CPF pendente" : "CPF não informado";
      const tutor = without ? noTutor : safeText(String(request.tutor));
      const saved = animal.procedures.find((p) => p.status === ProcedureStatus.DONE && p.microchip)?.microchip;
      const confirmed = animal.confirmedMicrochip || saved;
      const chip = normalizeChip(confirmed || animal.declaredMicrochip || animal.microchip || animal.microchipNumber
        || (index === 0 && (request.animal_microchip || (!request.animals.some((a) => a.microchip) && request.animalMicrochip))));
      const chipState = !chip ? chipLabels.absent : confirmed || animal.microchipStatus === MicrochipStatus.CONFIRMED ? chipLabels.confirmed : chipLabels.declared;
      const search = [request.protocol, tutor, cpf, request.email, request.phone, animal.name, chip]
        .filter(Boolean).map((value) => normalizeSearchKey(String(value))).join(" ");
      const procedures = animal.procedures.filter((p) => p.status !== ProcedureStatus.REMOVED);
      for (const proc of procedures.length ? procedures : [null]) {
        const typeId = proc?.requestTypeId;
        const nameIndex = Array.isArray(workflow.requestTypeIds) ? workflow.requestTypeIds.indexOf(typeId) : -1;
        const type = proc ? workflow.requestTypeNames?.[nameIndex] || proc.name || typeId
          : animal.procedures.length ? "" : names.join(", ");
        const status = proc?.status || "";
        const slot = lookup(town, proc ? proc.schedule : scheduleFromRequest(request));
        const doneAt = status === ProcedureStatus.DONE ? dayOf(proc.updatedAt) : "";
        const performed = status === ProcedureStatus.DONE ? doneAt || slot.scheduled || closed : "";
        const estimated: DateField[] = [];
        if (!closedAt && closed) estimated.push("closed");
        if (!doneAt && performed) estimated.push("performed");
        const snapshot = Array.isArray(workflow.reportFees) && workflow.reportFees.find((entry) => typeId && entry?.id === typeId && typeof entry.charged === "boolean");
        const feeText = String(snapshot ? snapshot.charged ? snapshot.amount || charged : free : request.fee || request.billingAmount || "").trim();
        const chargeKey = JSON.stringify([requestKey, snapshot ? typeId : ""]);
        const fee = snapshot?.charged ? charged : !feeText ? unavailable : feeText === free ? free : charged;
        items.push({
          request: requestKey, animal: animalKey, tutor: valid ? JSON.stringify([town, cpf]) : JSON.stringify([requestKey, cpfLabel]),
          procedure: proc ? JSON.stringify([requestKey, index, typeId]) : "", status, estimated, search,
          chargeKey, feeText, itemCount: 0, unidentifiedAnimal: !!animalKey && !animalId, cpf: valid ? cpf : "",
          values: {
            municipality, protocol: request.protocol, created, tutor, cpf: cpfLabel, animal: label(animal.name),
            chip, chipState, species: label(animal.species), sex: label(animal.sex),
            breed: label(animal.breedDescription || animal.breed || animal.breedType), size: label(animal.size), weightBand: band,
            ownership: without ? noTutor : withTutor, tutorArea: label(request.neighborhood), animalArea: label(animal.neighborhood),
            type, stage, result: resultLabel, outcome: outcomeLabels[status] || "", ...slot, performed, closed,
            assignee: assignees.get(requestAssigneeKey(request)) || unavailable,
            team: label(request.assignedSectorName), fee,
          },
        });
      }
    }
    const sizes = new Map<string, number>();
    for (const item of items) sizes.set(item.chargeKey, (sizes.get(item.chargeKey) || 0) + 1);
    for (const item of items) {
      item.itemCount = sizes.get(item.chargeKey)!;
      result.push(item);
    }
  });
  return result;
}
