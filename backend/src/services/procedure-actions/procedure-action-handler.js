import { pool } from "../../db/index.js";
import {
  ProcedureAction, ProcedureActionErrorCode, REQUESTED_SCHEDULE_KEY, isClosedRequest, resolveRequestProcedures, scheduleFromRequest,
} from "../../../../shared/request-procedure-contract.js";
import { RequestTag, isProcedureRequest } from "../../../../shared/request-contract.js";
import { loadRequestSettings } from "../../repositories/request-settings.js";
import { appendRequestHistory } from "../../repositories/request-history.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { lockRequestForUpdate } from "../locked-request.js";
import { notifyRequestChanges } from "../request-change-notifications.js";
import { visibleRequest } from "../request-visibility.js";
import { applyProcedureAttendance } from "../registered-animals/animal-transitions.js";
import { assertMaterializedRequestSize } from "../documents/request-documents.js";
import { withDocumentReviewState } from "../documents/document-review-state.js";
import { parseProcedureActionInput } from "./procedure-action-input.js";
import { applyProcedureAction } from "./procedure-action-apply.js";
import { deriveProcedureRequestState, storeResolvedProcedures } from "./procedure-request-state.js";
import { assertQuickAttendanceAccess, prepareQuickAttendance, quickAttendanceOptions, saveQuickAttendanceVisits } from "./quick-attendance.js";
import { PROCEDURE_ACTION_PERMISSIONS } from "../../../../shared/config-permission-contract.js";
import { userHasWorkspaceAction } from "../config-permission.js";

function fail(message, status = 409) {
  throw Object.assign(new Error(message), { status });
}

function timestamp(value) {
  return value ? new Date(value).toISOString() : "";
}

async function saveProcedureAction(client, { request, input, user, settings, professional }) {
  const animals = resolveRequestProcedures(request, settings.requestTypes);
  const quick = input.action === ProcedureAction.QUICK_ATTENDANCE;
  const { visits, supplementalProcedures } = quick
    ? await prepareQuickAttendance(client, { request, animals, visits: input.visits, user, professional, requestTypes: settings.requestTypes })
    : { visits: [], supplementalProcedures: [] };
  const { request: updatedRequest, events, outcomes, previousSchedule, closed: close } = await applyProcedureAction(client,
    { request, animals, input, user, settings, supplementalProcedures });
  if (!events.length) return { request, outcomes, closed: close };
  const state = deriveProcedureRequestState(updatedRequest, animals, { close });
  if (!Object.hasOwn(state.workflow, REQUESTED_SCHEDULE_KEY)) state.workflow[REQUESTED_SCHEDULE_KEY] = scheduleFromRequest(request);
  let tags = request.tags || [];
  if (input.action === ProcedureAction.RESCHEDULE) {
    tags = [...new Set([...tags, RequestTag.RESCHEDULED])];
    state.workflow.previousSchedule = previousSchedule?.date || "";
  }
  const history = events.map((event, index) => ({ ...event, status: state.status,
    ...(index === events.length - 1 && state.status !== request.status ? { previousStatus: request.status } : {}),
  }));
  if (input.action === ProcedureAction.REGISTER_ARRIVAL && updatedRequest.cpf && !request.cpf) {
    const result = await client.query(
      "UPDATE requests SET cpf = $3 WHERE id = $1 AND municipality_id = $2 AND cpf IS NULL AND tutor_id IS NULL",
      [request.id, request.municipality_id, updatedRequest.cpf],
    );
    if (result.rowCount !== 1) fail("O cadastro do tutor mudou. Atualize o processo.");
  }
  const primaryChip = animals[0]?.confirmedMicrochip || request.animal_microchip;
  const { rows } = await client.query(
    `UPDATE requests SET animals = $1, status = $2, schedule_date = $3, schedule_location_name = $4, schedule_address = $5,
      schedule_address_url = $6, workflow_data = $7, history = COALESCE(history, '[]'::jsonb) || $8::jsonb,
      animal_microchip = $9, tags = $10, updated_at = GREATEST(clock_timestamp(), updated_at + interval '1 millisecond')
     WHERE id = $11 AND municipality_id = $12 RETURNING *`,
    [JSON.stringify(storeResolvedProcedures(animals)), state.status, state.schedule_date, state.schedule_location_name, state.schedule_address,
      state.schedule_address_url, JSON.stringify(state.workflow), JSON.stringify(history), primaryChip, JSON.stringify(tags), request.id, request.municipality_id],
  );
  const saved = rows[0];
  assertMaterializedRequestSize(saved);
  if (input.action === ProcedureAction.SAVE || close || quick) {
    for (const { animal, animalIndex, procedure, chip } of outcomes) {
      const animalId = animal.id || (animalIndex === 0 ? request.animal_id : "");
      if (animalId) await applyProcedureAttendance(client, { request: saved, user, animalId, animalIndex, procedure, chip: quick ? undefined : chip });
    }
  }
  if (quick) await saveQuickAttendanceVisits(client, visits);
  return { request: saved, outcomes, closed: close };
}

const professionalOf = (req) => ({ name: req.authUser?.name, registry: req.authUser?.professional_registry });

export async function getQuickAttendanceOptions(req, res) {
  const municipalityId = req.operationalMunicipalityId;
  try {
    await assertQuickAttendanceAccess(req.user, municipalityId, professionalOf(req), pool);
    res.set("Cache-Control", "no-store").json(await quickAttendanceOptions(municipalityId, pool));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível carregar os medicamentos." });
  }
}

// POST /requests/:id/procedures/action applies one operation to the current process version.
export async function handleProcedureAction(req, res) {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: "Identificador do processo inválido." });
  let input;
  const professional = professionalOf(req);
  try {
    input = parseProcedureActionInput(req.body, professional);
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
  let client;
  let committed = false;
  let saved;
  let settings;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const request = await lockRequestForUpdate(client, { id: req.params.id, municipalityId: req.operationalMunicipalityId });
    if (!request) fail("Não encontrado", 404);
    if (input.action === ProcedureAction.QUICK_ATTENDANCE) {
      await assertQuickAttendanceAccess(req.user, request.municipality_id, professional, client);
    } else if (!(await userHasWorkspaceAction(req.user, request.municipality_id, PROCEDURE_ACTION_PERMISSIONS[input.action], client))) {
      fail("Sem permissão para executar esta ação na solicitação.", 403);
    }
    if (!isProcedureRequest(request.request_type)) fail("Este processo não tem procedimentos.");
    if (timestamp(input.expectedUpdatedAt) !== timestamp(request.updated_at)) fail("O processo foi atualizado. Reabra para conferir a situação atual.");
    if (isClosedRequest(request)) fail("Este atendimento já foi encerrado.");
    settings = await loadRequestSettings(request.municipality_id, client);
    const result = await saveProcedureAction(client, { request, input, user: req.user, settings, professional });
    saved = result.request;
    await client.query("COMMIT");
    committed = true;
    client.release();
    client = null;
    if ([ProcedureAction.REGISTER_ARRIVAL, ProcedureAction.RECORD_WEIGHT, ProcedureAction.CONFIRM_MICROCHIP].includes(input.action)) {
      return res.json(withDocumentReviewState(visibleRequest(saved, req.user), settings));
    }
    const notificationFeedback = await notifyRequestChanges(request, saved, {
      appendHistory: appendRequestHistory, procedureAction: input.action === ProcedureAction.QUICK_ATTENDANCE
        ? (result.closed ? ProcedureAction.CLOSE : ProcedureAction.SAVE) : input.action, outcomes: result.outcomes,
    });
    res.json(withDocumentReviewState({ ...visibleRequest(saved, req.user), ...notificationFeedback }, settings));
  } catch (err) {
    if (committed) return res.json(withDocumentReviewState({ ...visibleRequest(saved, req.user),
      notificationResults: [], notificationDispatchFailed: true }, settings));
    if (client) await client.query("ROLLBACK").catch(() => {});
    const code = Object.values(ProcedureActionErrorCode).includes(err.code) ? err.code : undefined;
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível atualizar o procedimento.", code });
  } finally {
    if (client) client.release();
  }
}
