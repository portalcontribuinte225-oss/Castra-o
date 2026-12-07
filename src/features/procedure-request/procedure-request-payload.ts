import type { AnyRecord } from "../../types";
import { animalRequestTypeIds, combineRequestFees, deriveRequestTypeFields } from "../../../shared/request-types-contract.js";
import { buildDocumentSubmission } from "../registered-animals/document-selection";
import type { RegisteredRequestContext, ReusableDocumentCandidate } from "../registered-animals/registered-animal-types";
import { getAvailableScheduleSlot, selectScheduleOccurrence } from "../registered-animals/use-schedule-availability";
import type { useScheduleAvailability } from "../registered-animals/use-schedule-availability";
import { buildFollowUpPayload } from "../request-follow-up/follow-up";
import { MicrochipDeclaration, normalizeChip } from "../../../shared/animal-contract.js";
import { scheduleLocationAddress } from "../../../shared/schedule-contract.js";

interface PayloadOptions {
  sent: AnyRecord;
  currentUser: AnyRecord;
  animals: AnyRecord[];
  scheduleDays: ReturnType<typeof useScheduleAvailability>['days'];
  selectedRequestTypes: AnyRecord[];
  registeredContext?: RegisteredRequestContext | null;
  tutorship: string;
  followUpMunicipalityId: string;
  noticesEnabled: boolean;
  tutorContacts: Parameters<typeof buildFollowUpPayload>[1];
  phoneEnabled: boolean;
  uploadedDocumentsToSend: AnyRecord[];
  reusedDocuments: Record<string, ReusableDocumentCandidate>;
}

export async function buildProcedureRequestPayload({
  sent, currentUser, scheduleDays, animals, selectedRequestTypes, registeredContext, tutorship,
  followUpMunicipalityId, noticesEnabled, tutorContacts, phoneEnabled, uploadedDocumentsToSend, reusedDocuments,
}: PayloadOptions) {
  const count = Math.max(animals.length, 1);
  const selectedScheduleDay = selectScheduleOccurrence(scheduleDays, sent.schedule, sent.scheduleOccurrenceKey, count);
  const selectedScheduleTime = getAvailableScheduleSlot(selectedScheduleDay, count)?.time || selectedScheduleDay?.startTime || "";
  const { requestType } = deriveRequestTypeFields(selectedRequestTypes);
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
  const addressString = [sent.address, sent.neighborhood, sent.city, sent.state, sent.cep].filter(Boolean).join(", ");
  const hasGpsCoords = sent.latitude && sent.longitude;
  const { latitude, longitude } = hasGpsCoords
    ? { latitude: sent.latitude, longitude: sent.longitude }
    : (mapsApiKey && addressString ? await geocodeAddress(addressString, mapsApiKey) : { latitude: "", longitude: "" });
  const tutorshipAnswer = tutorship ? { tutorship } : {};
  const declaration = (animal: AnyRecord) => animal.hasChip === MicrochipDeclaration.YES
    ? { hasChip: MicrochipDeclaration.YES, declaredMicrochip: normalizeChip(animal.microchip) } : {};
  return {
    tutor: sent.tutor || (currentUser.role === "tutor" ? currentUser.name : ""),
    neighborhood: sent.neighborhood || "Bairro não informado",
    address: sent.address.trim() || "Endereço não informado",
    type: requestType,
    fee: combineRequestFees(selectedRequestTypes),
    phone: sent.phone || "",
    cpf: sent.cpf || "",
    email: sent.email || "",
    cep: sent.cep || "",
    city: sent.city || "",
    state: sent.state || "",
    preferredSchedule: sent.schedule || "",
    municipalityId: followUpMunicipalityId || selectedScheduleDay?.municipalityId || "",
    scheduleTime: selectedScheduleTime,
    scheduleSlotTime: selectedScheduleTime,
    scheduleLocationName: selectedScheduleDay?.locationName || "",
    scheduleAddress: scheduleLocationAddress(selectedScheduleDay),
    scheduleAddressUrl: selectedScheduleDay?.addressUrl || "",
    scheduleMunicipality: selectedScheduleDay?.municipality || sent.city || "",
    responsibleUnit: selectedScheduleDay?.responsibleUnit || selectedScheduleDay?.unit || "",
    veterinarian: selectedScheduleDay?.veterinarian || selectedScheduleDay?.responsible || "",
    latitude,
    longitude,
    workflowData: {
      isFarmer: sent.isFarmer,
      scheduleTime: selectedScheduleTime,
      scheduleSlotTime: selectedScheduleTime,
      scheduleOccurrenceKey: selectedScheduleDay?.occurrenceKey || "",
      ...tutorshipAnswer,
      followUp: buildFollowUpPayload({ enabled: noticesEnabled }, tutorContacts, phoneEnabled),
    },
    animalId: registeredContext?.animal.id || "",
    animals: registeredContext ? [{ id: registeredContext.animal.id, requestTypeIds: animalRequestTypeIds(animals[0]),
      ...(animals[0]?.id === registeredContext.animal.id && !registeredContext.animal.microchip
        && !registeredContext.animal.declaredMicrochip && !registeredContext.animal.confirmedMicrochip ? declaration(animals[0]) : {}),
    }] : animals.map(({ hasChip, microchip, ...animal }) => ({
      ...animal,
      ...declaration({ hasChip, microchip }),
      ...tutorshipAnswer,
      name: animal.name || "",
      age: animal.birthDate || animal.age || "",
    })),
    ...buildDocumentSubmission(uploadedDocumentsToSend, reusedDocuments),
  };
}

async function geocodeAddress(addressString, apiKey) {
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(addressString)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url);
    const data = await res.json();
    const loc = data.results?.[0]?.geometry?.location;
    return loc ? { latitude: String(loc.lat), longitude: String(loc.lng) } : { latitude: "", longitude: "" };
  } catch {
    return { latitude: "", longitude: "" };
  }
}
