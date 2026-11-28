import { NoticeField, NotificationEvent, NotificationLabel } from "./notification-contract.js";
import { AuthPurpose } from "./auth-contract.js";

export const EmailUseKind = Object.freeze({ NOTICE: "notice", ACCESS: "access" });

// Names of the variables an EmailJS template can use.
export const EmailVariable = Object.freeze({
  TO_EMAIL: "to_email",
  TO_NAME: "to_name",
  MUNICIPALITY_NAME: "municipality_name",
  MUNICIPALITY_BRASAO_URL: "municipality_brasao_url",
  DEPARTMENT_NAME: "department_name",
  DEPARTMENT_LOGO_URL: "department_logo_url",
  MUNICIPALITY_CONTACT: "municipality_contact",
  MUNICIPALITY_EMAIL: "municipality_email",
  CODE: "code",
  VALIDITY_MINUTES: "validity_minutes",
  CHANGED_FIELDS: "changed_fields",
});

const variable = EmailVariable;
const field = NoticeField;
const commonVariables = [
  variable.TO_EMAIL, variable.TO_NAME, variable.MUNICIPALITY_NAME, variable.MUNICIPALITY_BRASAO_URL,
  variable.DEPARTMENT_NAME, variable.DEPARTMENT_LOGO_URL, variable.MUNICIPALITY_CONTACT, variable.MUNICIPALITY_EMAIL,
];
const visitFields = [field.SCHEDULE_DATE, field.SCHEDULE_TIME, field.SCHEDULE_LOCATION_NAME];
const appointmentFields = [...visitFields, field.SCHEDULE_ADDRESS];
const codeVariables = [variable.CODE, variable.VALIDITY_MINUTES];

function emailUse(key, kind, variables = [], { defaultActive = false } = {}) {
  return Object.freeze({
    key, kind, label: NotificationLabel[key], defaultActive,
    variables: Object.freeze([
      ...commonVariables,
      ...(kind === EmailUseKind.NOTICE ? [field.PROTOCOL] : []),
      ...variables,
    ]),
  });
}

// The integration screen and the sender use this same list of variables for each template.
export const emailUses = Object.freeze([
  emailUse(NotificationEvent.REQUEST_REGISTERED, EmailUseKind.NOTICE, [...visitFields, field.SCHEDULE_CONFIRMED, field.TRACKING_URL]),
  emailUse(NotificationEvent.DOCUMENTS_REVIEWED, EmailUseKind.NOTICE, [field.DOCUMENT_NAME, field.DOCUMENT_STATUS]),
  emailUse(NotificationEvent.SCHEDULE_CONFIRMED, EmailUseKind.NOTICE, appointmentFields),
  emailUse(NotificationEvent.SCHEDULE_REMINDER, EmailUseKind.NOTICE, appointmentFields),
  emailUse(NotificationEvent.SCHEDULE_CHANGED, EmailUseKind.NOTICE, appointmentFields),
  emailUse(NotificationEvent.NO_SHOW, EmailUseKind.NOTICE, visitFields),
  emailUse(NotificationEvent.COMPLETED, EmailUseKind.NOTICE),
  emailUse(NotificationEvent.REQUEST_REJECTED, EmailUseKind.NOTICE, [field.REQUEST_TYPE, field.REJECTION_REASON]),
  emailUse(AuthPurpose.PASSWORD_RESET, EmailUseKind.ACCESS, codeVariables, { defaultActive: true }),
  emailUse(AuthPurpose.VERIFY_EMAIL, EmailUseKind.ACCESS, codeVariables),
  emailUse(AuthPurpose.REQUEST_TRACKING, EmailUseKind.ACCESS, codeVariables),
  emailUse(AuthPurpose.CONTACT_CHANGED, EmailUseKind.ACCESS, [variable.CHANGED_FIELDS]),
]);

export function getEmailUse(key) {
  return emailUses.find((use) => use.key === key) || null;
}
