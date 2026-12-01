// The replies of the START: the menu, the procedure request (AttendanceMenuFixedOption.PROCEDURES) and the notices below. The
// options of the menu come from the settings of the municipality (attendance-settings-contract.js).
export const START_MENU_REPLY = "menu";

// Automatic notices of the START: the handoff to the team, and the service of an inactive municipality being unavailable.
export const WhatsappStartNotice = Object.freeze({
  ATTENDANT_CONFIRMATION: "attendant_confirmation",
  SERVICE_UNAVAILABLE: "service_unavailable",
});

export const WhatsappStartReplyState = Object.freeze({
  PENDING: "pending",
  SENDING: "sending",
  SENT: "sent",
  FAILED: "failed",
  SKIPPED: "skipped",
  UNCERTAIN: "uncertain",
});
