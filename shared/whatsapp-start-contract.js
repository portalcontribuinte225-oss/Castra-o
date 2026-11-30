export const WhatsappStartMode = Object.freeze({ DRAFT: "draft", PUBLISHED: "published" });

export const WhatsappStartOption = Object.freeze({
  PROCEDURES: "request_procedures",
  TRACK: "track_request",
  MICROCHIP: "consult_microchip",
  ADOPTIONS: "see_adoptions",
  ATTENDANT: "talk_to_attendant",
});

export const START_MENU_REPLY = "menu";

export const WhatsappStartReplyState = Object.freeze({
  PENDING: "pending",
  SENDING: "sending",
  SENT: "sent",
  FAILED: "failed",
  SKIPPED: "skipped",
  UNCERTAIN: "uncertain",
});
