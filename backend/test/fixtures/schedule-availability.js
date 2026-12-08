import { allocateScheduleBookings, requestScheduleBookings } from "../../../shared/schedule-contract.js";

export function allocateScheduleAvailability(days, requests) {
  return allocateScheduleBookings(days, requests.flatMap((request) => requestScheduleBookings(request)));
}
