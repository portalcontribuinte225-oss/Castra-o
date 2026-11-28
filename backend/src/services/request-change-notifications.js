import { DeliveryStatus, NotificationChannel, NotificationEvent, NotificationLabel } from "../../../shared/notification-contract.js";
import { ProcedureAction } from "../../../shared/request-procedure-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { RequestHistoryCategory } from "../../../shared/request-history-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import { selectNotificationEvents } from "./notifications/notification-events.js";
import { dispatchNotification } from "./notifications/dispatch-notification.js";
import { documentReviewNotice } from "./notifications/notification-message.js";

const channelLabels = {
  [NotificationChannel.EMAIL]: "E-mail", [NotificationChannel.WHATSAPP]: "WhatsApp", [NotificationChannel.SMS]: "SMS",
};
const deliveryLabels = {
  [DeliveryStatus.SENT]: "aceito para envio", [DeliveryStatus.FAILED]: "falha no envio", [DeliveryStatus.SKIPPED]: "não enviado",
};

export function requestForProcedure(request, { procedure, animal }) {
  const schedule = procedure.schedule;
  const workflow = { ...request.workflow_data, scheduleSlotTime: schedule?.slotTime || "", scheduleTime: schedule?.slotTime || "" };
  return {
    ...request,
    animal_name: animal?.name || request.animal_name,
    species: animal?.species || request.species,
    schedule_date: schedule?.date || "",
    schedule_time: schedule?.slotTime || "",
    schedule_location_name: schedule?.locationName || "",
    schedule_address: schedule?.address || "",
    schedule_address_url: schedule?.addressUrl || "",
    workflow_data: workflow,
  };
}

function deliveries(before, after, action, outcomes, reviewedDocuments) {
  if (!action) {
    const notices = selectNotificationEvents(before, after).map((event) => ({ event, request: after }));
    if (reviewedDocuments.length) {
      const document_notice = documentReviewNotice(reviewedDocuments, after.documentStage);
      notices.push({ event: NotificationEvent.DOCUMENTS_REVIEWED, request: { ...after, document_notice } });
    }
    return notices;
  }
  if (action === ProcedureAction.CONFIRM_SCHEDULE) return [{ event: NotificationEvent.SCHEDULE_CONFIRMED, request: after }];
  if (action === ProcedureAction.RESCHEDULE) return after.status === RequestStatus.SCHEDULED ? [{ event: NotificationEvent.SCHEDULE_CHANGED, request: after }] : [];
  if (action === ProcedureAction.CLOSE) {
    return selectNotificationEvents(before, after).filter((event) => [NotificationEvent.COMPLETED, NotificationEvent.REQUEST_REJECTED].includes(event))
      .map((event) => ({ event, request: after }));
  }
  if (action !== ProcedureAction.NO_SHOW) return [];
  const visits = new Map();
  for (const outcome of outcomes) {
    const { date, occurrenceKey, slotTime, locationName, address } = outcome.procedure.schedule || {};
    const key = JSON.stringify([scheduleDate(date), slotTime || "", occurrenceKey || [locationName || "", address || ""]]);
    const visit = visits.get(key) || { procedure: outcome.procedure, names: new Set(), species: new Set() };
    if (outcome.animal?.name) visit.names.add(outcome.animal.name);
    if (outcome.animal?.species) visit.species.add(outcome.animal.species);
    visits.set(key, visit);
  }
  return [...visits.values()].map(({ procedure, names, species }) => ({ event: NotificationEvent.NO_SHOW,
    request: requestForProcedure(after, { procedure, animal: { name: [...names].join(", "), species: [...species].join(", ") } }),
  }));
}

// Notification feedback is returned after the operation has already been committed.
export async function recordNotificationResults(notificationResults, request, { appendHistory, failedEvents = [] }) {
  const feedback = { notificationResults };
  if (failedEvents.length) feedback.notificationDispatchFailed = true;
  const generalFailures = failedEvents.map((event) => ({ event, status: DeliveryStatus.FAILED,
    reason: "Não foi possível preparar a notificação." }));
  const entries = [...notificationResults, ...generalFailures].map((result) => ({
    status: request.status, by: "sistema", at: new Date(), category: RequestHistoryCategory.PROCESS,
    title: NotificationLabel[result.event],
    notes: result.channel ? `${channelLabels[result.channel]}: ${deliveryLabels[result.status]}.${result.reason ? ` ${result.reason}` : ""}` : result.reason,
    notification: result,
  }));
  if (entries.length) {
    try {
      await appendHistory(entries, request.id, request.municipality_id);
      request.history = [...(Array.isArray(request.history) ? request.history : []), ...entries];
    } catch {
      feedback.notificationHistoryFailed = true;
    }
  }
  return feedback;
}

export async function notifyRequestChanges(before, after, { appendHistory, dispatch = dispatchNotification, procedureAction, outcomes = [], reviewedDocuments = [] }) {
  if (after.workflow_data?.followUp?.enabled !== true) return { notificationResults: [] };
  const results = [];
  const failedEvents = [];
  for (const { event, request } of deliveries(before, after, procedureAction, outcomes, reviewedDocuments)) {
    try {
      results.push(...await dispatch({ event, request }));
    } catch {
      failedEvents.push(event);
    }
  }
  return recordNotificationResults(results, after, { appendHistory, failedEvents });
}
