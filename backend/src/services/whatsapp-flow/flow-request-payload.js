import { combineRequestFees, deriveRequestTypeFields, resolveRequestTypes } from "../../../../shared/request-types-contract.js";
import { AnimalTutorship } from "../../../../shared/request-tutorship-contract.js";
import { NoticesAnswer } from "./flow-contract.js";

// The request the Flow registers, in the same shape the site's public form sends (buildProcedureRequestPayload): the server applies
// its own rules to it as to any other.
export function buildFlowRequestBody({ catalog, progress }) {
  const withTutor = progress.tutorship !== AnimalTutorship.WITHOUT_TUTOR;
  const tutor = withTutor ? progress.tutor || {} : {};
  const noticesOn = progress.notify === NoticesAnswer.YES;
  // Without a tutor the contacts go only for the notices; with one they are the tutor's.
  const contacts = withTutor ? { phone: tutor.phone || "", email: tutor.email || "" }
    : noticesOn ? { phone: progress.contacts?.phone || "", email: progress.contacts?.email || "" } : { phone: "", email: "" };
  const booking = progress.booking || {};
  const animals = progress.animals || [];
  const types = resolveRequestTypes({ animals }, catalog.requestTypes);
  const tutorship = progress.tutorship;
  return {
    tutor: tutor.tutor || "",
    neighborhood: tutor.neighborhood || "Bairro não informado",
    address: tutor.address || "Endereço não informado",
    type: deriveRequestTypeFields(types).requestType,
    fee: combineRequestFees(types),
    phone: contacts.phone,
    cpf: tutor.cpf || "",
    email: contacts.email,
    cep: tutor.cep || "",
    city: tutor.city || "",
    state: tutor.state || "",
    preferredSchedule: booking.date || "",
    municipalityId: catalog.municipalityId,
    scheduleTime: booking.slotTime || "",
    scheduleSlotTime: booking.slotTime || "",
    scheduleLocationName: booking.locationName || "",
    scheduleAddress: booking.locationAddress || "",
    scheduleAddressUrl: booking.addressUrl || "",
    scheduleMunicipality: tutor.city || "",
    responsibleUnit: "",
    veterinarian: "",
    latitude: "",
    longitude: "",
    workflowData: {
      isFarmer: false,
      scheduleTime: booking.slotTime || "",
      scheduleSlotTime: booking.slotTime || "",
      scheduleOccurrenceKey: booking.occurrenceKey || "",
      tutorship,
      followUp: { enabled: noticesOn, email: noticesOn ? contacts.email : "", phone: noticesOn ? contacts.phone : "" },
    },
    animalId: "",
    animals: animals.map((animal) => ({ ...animal, tutorship })),
    documents: [...Object.values(progress.documents || {}), ...(progress.photo ? [progress.photo] : [])]
      .map(({ documentId, documentName, fileName, fileType, fileSize, dataUrl, status, message, confidence }) =>
        ({ documentId, documentName, fileName, fileType, fileSize, dataUrl, status, message, confidence })),
    reusedDocuments: [],
    declarationAccepted: progress.declarationAccepted === true,
  };
}
