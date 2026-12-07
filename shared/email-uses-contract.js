import { NotificationEvent, NotificationLabel } from "./notification-contract.js";
import { AuthPurpose } from "./auth-contract.js";

export const EmailUseKind = Object.freeze({ NOTICE: "notice", ACCESS: "access" });
export const AccreditationEmailUse = Object.freeze({ APPROVED: "accreditation_approved", REJECTED: "accreditation_rejected" });

// The variables of the single EmailJS template (docs/emailjs-template.html). Every e-mail sends all of them: the template draws the
// layout and the identity of the municipality, the system writes the content. `paragraphs` is a list of texts and `details` a list of
// `{ label, value }` rows; what a message does not use goes empty and its block stays out of the e-mail.
export const EmailVariable = Object.freeze({
  TO_EMAIL: "to_email",
  SUBJECT: "subject",
  SENDER_NAME: "sender_name",
  TITLE: "title",
  GREETING: "greeting",
  PARAGRAPHS: "paragraphs",
  HAS_DETAILS: "has_details",
  DETAILS: "details",
  CODE: "code",
  ACTION_URL: "action_url",
  ACTION_LABEL: "action_label",
  MUNICIPALITY_NAME: "municipality_name",
  MUNICIPALITY_BRASAO_URL: "municipality_brasao_url",
  DEPARTMENT_NAME: "department_name",
  DEPARTMENT_LOGO_URL: "department_logo_url",
  MUNICIPALITY_CONTACT: "municipality_contact",
  MUNICIPALITY_EMAIL: "municipality_email",
});

function emailUse(key, kind, { defaultActive = false, label = NotificationLabel[key] } = {}) {
  return Object.freeze({ key, kind, label, defaultActive });
}

// The messages the system sends by e-mail. The screen lists them to be turned on or off; their texts are in the e-mail message builder.
export const emailUses = Object.freeze([
  emailUse(NotificationEvent.REQUEST_REGISTERED, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.DOCUMENTS_REVIEWED, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.SCHEDULE_CONFIRMED, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.SCHEDULE_REMINDER, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.SCHEDULE_CHANGED, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.NO_SHOW, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.COMPLETED, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.REQUEST_REJECTED, EmailUseKind.NOTICE),
  emailUse(AccreditationEmailUse.APPROVED, EmailUseKind.NOTICE, { label: "Credenciamento deferido" }),
  emailUse(AccreditationEmailUse.REJECTED, EmailUseKind.NOTICE, { label: "Credenciamento indeferido" }),
  emailUse(AuthPurpose.PASSWORD_RESET, EmailUseKind.ACCESS, { defaultActive: true }),
  emailUse(AuthPurpose.VERIFY_EMAIL, EmailUseKind.ACCESS),
  emailUse(AuthPurpose.REQUEST_TRACKING, EmailUseKind.ACCESS),
  emailUse(AuthPurpose.CONTACT_CHANGED, EmailUseKind.ACCESS),
  emailUse(AuthPurpose.TUTOR_DATA_UPDATED, EmailUseKind.ACCESS),
]);

export function getEmailUse(key) {
  return emailUses.find((use) => use.key === key) || null;
}
