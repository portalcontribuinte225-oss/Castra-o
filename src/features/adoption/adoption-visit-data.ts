import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";

export interface AdoptionScheduleSelection {
  date: string;
  occurrenceKey: string;
  time: string;
  operationId: string;
}

export interface PublicAdoptionVisit {
  date: string;
  time: string;
  locationName: string;
  locationAddress: string;
  status: typeof AdoptionVisitStatus[keyof typeof AdoptionVisitStatus];
  animalName: string;
}

export interface AdoptionVisit extends Omit<PublicAdoptionVisit, "animalName"> {
  id: string;
  adoptionId: string;
  municipalityId: string;
  interestId: string;
  occurrenceKey: string;
  visitAt: string;
  animalName?: string;
  invitationStatus: string | null;
  invitationError: string | null;
}

export const adoptionVisitLabels: Record<AdoptionVisit["status"], string> = {
  [AdoptionVisitStatus.PENDING]: "Aguardando confirmação",
  [AdoptionVisitStatus.CONFIRMED]: "Confirmada",
  [AdoptionVisitStatus.CANCELLED]: "Cancelada",
  [AdoptionVisitStatus.NO_ADOPTION]: "Realizada sem adoção",
  [AdoptionVisitStatus.COMPLETED]: "Realizada",
};
