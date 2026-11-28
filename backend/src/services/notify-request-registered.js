import { NotificationEvent } from "../../../shared/notification-contract.js";
import { buildAccessUrl, isPubliclyTrackableRequest, normalizeRequestProtocol } from "../../../shared/request-access-contract.js";
import { pool } from "../db/index.js";
import { dispatchNotification } from "./notifications/dispatch-notification.js";
import { readPublicUrl } from "./public-url.js";
import { recordNotificationResults } from "./request-change-notifications.js";

export async function loadAccessLink(request, database = pool, env = process.env) {
  if (!isPubliclyTrackableRequest(request) || !normalizeRequestProtocol(request.protocol)) return null;
  const municipality = await database.query("SELECT slug FROM municipalities WHERE id = $1 AND active = TRUE", [request.municipality_id]);
  const url = buildAccessUrl({ publicUrl: readPublicUrl(env).url, slug: municipality.rows[0]?.slug });
  if (!url) return null;
  return { url };
}

// "Solicitação registrada": sent once the request is saved and answered, public or at the counter, with or without a tutor, to
// whoever accepted the notices. Without the link the notice still goes; a channel that fails never touches the request.
export async function notifyRequestRegistered(request, { appendHistory, dispatch = dispatchNotification, accessLink = loadAccessLink }) {
  if (request.workflow_data?.followUp?.enabled !== true) return { notificationResults: [] };
  const event = NotificationEvent.REQUEST_REGISTERED;
  let results = [];
  const failedEvents = [];
  try {
    const link = await accessLink(request).catch(() => null);
    results = await dispatch({ event, request: { ...request, access_link: link } });
  } catch {
    failedEvents.push(event);
  }
  return recordNotificationResults(results, request, { appendHistory, failedEvents });
}
