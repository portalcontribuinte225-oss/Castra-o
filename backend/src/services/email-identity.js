import { EmailImageStatus } from "../../../shared/email-contract.js";
import { EmailVariable } from "../../../shared/email-uses-contract.js";
import { loadMunicipalityIdentity } from "../repositories/municipality-identity.js";
import { MunicipalityImage, hasMunicipalityImage, municipalityImageUrl } from "./municipality-images.js";
import { readEmailImageOrigin } from "./public-url.js";

const MAX_IDENTITY_TEXT_LENGTH = 200;
// Who the e-mails come from when there is no municipality to name: the recovery of the platform staff.
const PLATFORM_SENDER_NAME = "CastraGestão Animal";
const text = (value) => String(value ?? "").trim().slice(0, MAX_IDENTITY_TEXT_LENGTH);
// The sender is the department, else the municipality.
const senderNameOf = (identity) => text(identity.department_name) || text(identity.name) || PLATFORM_SENDER_NAME;

function imageStatus(identity, image, publicUrl) {
  if (!hasMunicipalityImage(identity, image)) return EmailImageStatus.MISSING;
  return publicUrl ? EmailImageStatus.READY : EmailImageStatus.NO_PUBLIC_URL;
}

// The identity is cosmetic: when it cannot be read the message still goes, just without it and in the name of the platform.
export async function loadEmailIdentityParams(municipalityId, { database, env = process.env } = {}) {
  const platform = { [EmailVariable.SENDER_NAME]: PLATFORM_SENDER_NAME };
  if (!municipalityId) return platform;
  try {
    const identity = await loadMunicipalityIdentity(municipalityId, database);
    if (!identity) return platform;
    const publicUrl = readEmailImageOrigin(env);
    return {
      [EmailVariable.SENDER_NAME]: senderNameOf(identity),
      [EmailVariable.MUNICIPALITY_NAME]: text(identity.name),
      [EmailVariable.MUNICIPALITY_BRASAO_URL]: municipalityImageUrl(identity, MunicipalityImage.BRASAO, publicUrl),
      [EmailVariable.DEPARTMENT_NAME]: text(identity.department_name),
      [EmailVariable.DEPARTMENT_LOGO_URL]: municipalityImageUrl(identity, MunicipalityImage.DEPARTMENT_LOGO, publicUrl),
      [EmailVariable.MUNICIPALITY_CONTACT]: text(identity.contact),
      [EmailVariable.MUNICIPALITY_EMAIL]: text(identity.email),
    };
  } catch {
    return platform;
  }
}

// What the municipal screen shows under "Identificação nos e-mails" and in the preview of each message: sender and footer contacts.
export async function loadEmailIdentitySummary(municipalityId, publicUrl, { database } = {}) {
  const identity = await loadMunicipalityIdentity(municipalityId, database);
  if (!identity) return null;
  return {
    name: text(identity.name),
    departmentName: text(identity.department_name),
    senderName: senderNameOf(identity),
    contact: text(identity.contact),
    email: text(identity.email),
    brasao: imageStatus(identity, MunicipalityImage.BRASAO, publicUrl),
    departmentLogo: imageStatus(identity, MunicipalityImage.DEPARTMENT_LOGO, publicUrl),
  };
}
