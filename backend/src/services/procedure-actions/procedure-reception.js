import { ProcedureAction, needsProcedureAssignment } from "../../../../shared/request-procedure-contract.js";
import { REQUEST_CONTACT_CPF_KEY } from "../../../../shared/request-contract.js";
import { normalizeCpf, isValidCpf } from "../../utils.js";
import { RECEPTION_WORKFLOW_KEY, WHATSAPP_INTAKE_KEY, receptionIntake, receptionVisits } from "../../../../shared/request-reception-contract.js";
import { RequestHistoryCategory, RequestHistoryEvent } from "../../../../shared/request-history-contract.js";
import { scheduleDate, scheduleLocalDate } from "../../../../shared/schedule-contract.js";
import { assertRequiredDocumentsApproved } from "../documents/document-review-state.js";
import { httpError } from "../http-error.js";

function checkOriginals(request, intake, answer, stamp) {
  if (answer?.documentsChecked !== true) throw httpError(400, "Confira os documentos e marque a conferência antes de registrar a chegada.");
  const workflow = { ...request.workflow_data };
  const updated = { ...request, workflow_data: workflow };
  if (intake.needsCpf) {
    if (answer.phoneChecked !== true || !request.phone) throw httpError(400, "Confirme o celular com o tutor.");
    if (!/^[\d. -]{11,18}$/.test(answer.cpf || "") || !isValidCpf(answer.cpf)) throw httpError(400, "Informe o CPF válido do tutor.");
    const cpf = normalizeCpf(answer.cpf);
    if ((request.cpf && normalizeCpf(request.cpf) !== cpf) || request.tutor_id) throw httpError(409, "Confira o vínculo do tutor antes de continuar.");
    updated.cpf = cpf;
    delete workflow[REQUEST_CONTACT_CPF_KEY];
  }
  workflow[WHATSAPP_INTAKE_KEY] = { ...intake, checkedAt: stamp.updatedAt, checkedBy: stamp.updatedBy };
  return updated;
}

export function applyReception({ request, animals, input, settings, now, stamp, addEvent }) {
  const visits = receptionVisits(request, animals);
  const visit = visits.find(({ animalIndex, slotKey }) => animalIndex === input.animalIndex && slotKey === input.slotKey);
  if (!visit?.animalId || scheduleDate(visit.schedule.date) !== scheduleLocalDate(now)) {
    throw httpError(409, "Confira o animal e o agendamento confirmado para hoje.");
  }
  if (needsProcedureAssignment(request)) throw httpError(409, "Defina o setor e o responsável antes de registrar a recepção.");
  assertRequiredDocumentsApproved(settings, request, animals);
  const label = [visit.animal.name || `Animal ${visit.animalIndex + 1}`, visit.schedule.date, visit.schedule.slotTime].filter(Boolean).join(" · ");
  let record;
  if (input.action === ProcedureAction.REGISTER_ARRIVAL) {
    if (visit.record?.arrivedAt) return request;
    const intake = receptionIntake(request);
    const checking = intake && !intake.checkedAt;
    if (checking) request = checkOriginals(request, intake, input.intake, stamp);
    record = { animalId: visit.animalId, slotKey: visit.slotKey, arrivedAt: stamp.updatedAt, arrivedBy: stamp.updatedBy };
    addEvent("Chegada registrada", checking ? label + " · Documentos conferidos na recepção" : label, RequestHistoryCategory.SCHEDULE, RequestHistoryEvent.ARRIVAL_REGISTERED);
  } else {
    if (!visit.record?.arrivedAt) throw httpError(409, "Registre a chegada antes do peso aferido.");
    if (visit.weight === input.weight) return request;
    record = { ...visit.record, weight: input.weight, weighedAt: stamp.updatedAt, weighedBy: stamp.updatedBy };
    const { animalId, weight, weighedAt } = record;
    addEvent("Peso aferido", `${label} · ${input.weight.replace(".", ",")} kg`, RequestHistoryCategory.HEALTH,
      RequestHistoryEvent.WEIGHT_RECORDED, { weightMeasurement: { animalId, weight, weighedAt } });
  }
  const others = visits.filter((entry) => entry !== visit && entry.record).map(({ record: previous }) => previous);
  return { ...request, workflow_data: { ...request.workflow_data, [RECEPTION_WORKFLOW_KEY]: [...others, record] } };
}

export function requireWeighedVisit(visits, animalIndex, procedureIds) {
  const visit = visits.find((entry) => entry.animalIndex === animalIndex
    && procedureIds.every((id) => entry.procedures.some(({ requestTypeId }) => requestTypeId === id)));
  if (!visit?.weight) throw httpError(409, "Confirme a chegada e o peso aferido do animal neste horário antes de registrar o atendimento.");
  return visit;
}
