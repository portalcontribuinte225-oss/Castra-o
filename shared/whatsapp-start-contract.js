export const WhatsappStartOption = Object.freeze({
  PROCEDURES: "request_procedures",
  TRACK: "track_request",
  MICROCHIP: "consult_microchip",
  ADOPTIONS: "see_adoptions",
  ATTENDANT: "talk_to_attendant",
});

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
