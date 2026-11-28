import { EmailImageStatus } from "../../../shared/email-contract.js";
import { EmailVariable } from "../../../shared/email-uses-contract.js";
import { loadMunicipalityIdentity } from "../repositories/municipality-identity.js";
import { MunicipalityImage, hasMunicipalityImage, municipalityImageUrl } from "./municipality-images.js";
import { readPublicUrl } from "./public-url.js";

const MAX_IDENTITY_TEXT_LENGTH = 200;
const text = (value) => String(value ?? "").trim().slice(0, MAX_IDENTITY_TEXT_LENGTH);

function imageStatus(identity, image, publicUrl) {
  if (!hasMunicipalityImage(identity, image)) return EmailImageStatus.MISSING;
  return publicUrl ? EmailImageStatus.READY : EmailImageStatus.NO_PUBLIC_URL;
}

// The identity is cosmetic: when it cannot be read the message still goes, just without it.
export async function loadEmailIdentityParams(municipalityId, { database, env = process.env } = {}) {
  if (!municipalityId) return {};
  try {
    const identity = await loadMunicipalityIdentity(municipalityId, database);
    if (!identity) return {};
    const publicUrl = readPublicUrl(env).url;
    return {
      [EmailVariable.MUNICIPALITY_NAME]: text(identity.name),
      [EmailVariable.MUNICIPALITY_BRASAO_URL]: municipalityImageUrl(identity, MunicipalityImage.BRASAO, publicUrl),
      [EmailVariable.DEPARTMENT_NAME]: text(identity.department_name),
      [EmailVariable.DEPARTMENT_LOGO_URL]: municipalityImageUrl(identity, MunicipalityImage.DEPARTMENT_LOGO, publicUrl),
      [EmailVariable.MUNICIPALITY_CONTACT]: text(identity.contact),
      [EmailVariable.MUNICIPALITY_EMAIL]: text(identity.email),
    };
  } catch {
    return {};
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
