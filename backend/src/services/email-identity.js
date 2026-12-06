import { EmailImageStatus } from "../../../shared/email-contract.js";
import { EmailVariable } from "../../../shared/email-uses-contract.js";
import { loadMunicipalityIdentity } from "../repositories/municipality-identity.js";
import { MunicipalityImage, hasMunicipalityImage, municipalityImageUrl } from "./municipality-images.js";
import { readPublicUrl } from "./public-url.js";

const MAX_IDENTITY_TEXT_LENGTH = 200;
// Who the e-mails come from when there is no municipality to name: the recovery of the platform staff.
const PLATFORM_SENDER_NAME = "CastraGestão Animal";
const text = (value) => String(value ?? "").trim().slice(0, MAX_IDENTITY_TEXT_LENGTH);

function imageStatus(identity, image, publicUrl) {
  if (!hasMunicipalityImage(identity, image)) return EmailImageStatus.MISSING;
  return publicUrl ? EmailImageStatus.READY : EmailImageStatus.NO_PUBLIC_URL;
}

// The identity is cosmetic: when it cannot be read the message still goes, just without it and in the name of the platform.
// The sender is the department, else the municipality.
export async function loadEmailIdentityParams(municipalityId, { database, env = process.env } = {}) {
  const platform = { [EmailVariable.SENDER_NAME]: PLATFORM_SENDER_NAME };
  if (!municipalityId) return platform;
  try {
    const identity = await loadMunicipalityIdentity(municipalityId, database);
    if (!identity) return platform;
    const publicUrl = readPublicUrl(env).url;
    const municipalityName = text(identity.name);
    const departmentName = text(identity.department_name);
    return {
      [EmailVariable.SENDER_NAME]: departmentName || municipalityName || PLATFORM_SENDER_NAME,
      [EmailVariable.MUNICIPALITY_NAME]: municipalityName,
      [EmailVariable.MUNICIPALITY_BRASAO_URL]: municipalityImageUrl(identity, MunicipalityImage.BRASAO, publicUrl),
      [EmailVariable.DEPARTMENT_NAME]: departmentName,
      [EmailVariable.DEPARTMENT_LOGO_URL]: municipalityImageUrl(identity, MunicipalityImage.DEPARTMENT_LOGO, publicUrl),
      [EmailVariable.MUNICIPALITY_CONTACT]: text(identity.contact),
      [EmailVariable.MUNICIPALITY_EMAIL]: text(identity.email),
    };
  } catch {
    return platform;
  }
}

// What the municipal screen shows under "Identificação nos e-mails".
export async function loadEmailIdentitySummary(municipalityId, publicUrl, { database } = {}) {
  const identity = await loadMunicipalityIdentity(municipalityId, database);
  if (!identity) return null;
  return {
    name: text(identity.name),
    departmentName: text(identity.department_name),
    brasao: imageStatus(identity, MunicipalityImage.BRASAO, publicUrl),
    departmentLogo: imageStatus(identity, MunicipalityImage.DEPARTMENT_LOGO, publicUrl),
  };
}
