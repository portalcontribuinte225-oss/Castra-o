import { NO_SHOW_CANCEL_REASON, NotificationEvent } from "../../../../shared/notification-contract.js";
import { RequestStatus, requestStatusOf } from "../../../../shared/request-contract.js";

function workflow(request) {
  return request.workflow_data || request.workflowData || {};
}

function scheduleSignature(request) {
  const data = workflow(request);
  return JSON.stringify([
    request.schedule_date || request.preferredSchedule || "",
    data.scheduleSlotTime || data.scheduleTime || request.schedule_slot_time || request.schedule_time || "",
    data.scheduleOccurrenceKey || "",
    request.schedule_location_name || request.scheduleLocationName || "",
    request.schedule_address || request.scheduleAddress || "",
    request.schedule_address_url || request.scheduleAddressUrl || "",
    request.schedule_municipality || request.scheduleMunicipality || "",
  ]);
}

export function selectNotificationEvents(before, after) {
  const events = [];
  if (after.status === RequestStatus.SCHEDULED) {
    if (before.status !== RequestStatus.SCHEDULED) events.push(NotificationEvent.SCHEDULE_CONFIRMED);
    else if (scheduleSignature(before) !== scheduleSignature(after)) events.push(NotificationEvent.SCHEDULE_CHANGED);
  }
  if (before.status === RequestStatus.SCHEDULED && after.status === RequestStatus.CANCELLED && workflow(after).cancelReason === NO_SHOW_CANCEL_REASON) events.push(NotificationEvent.NO_SHOW);
  if (after.status === RequestStatus.REJECTED && requestStatusOf(before) !== RequestStatus.REJECTED) events.push(NotificationEvent.REQUEST_REJECTED);
  if (after.status === RequestStatus.COMPLETED && before.status !== RequestStatus.COMPLETED) events.push(NotificationEvent.COMPLETED);
  return events;
}
