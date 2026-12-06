export enum AnimalService { RECORD = "record", TRANSFER = "transfer", DEATH = "death" }

export interface AnimalSummary {
  id: string;
  name?: string;
  species?: string;
  sex?: string;
  microchip?: string | null;
  confirmedMicrochip?: string;
  declaredMicrochip?: string;
  status?: string;
}

export type ClinicalMedication = { name: string; dose: string; route: string; interval: string; duration: string };
export type RecordedClinicalMedication = ClinicalMedication & { id: string; occurredAt: string | null };
export type ClinicalVaccine = { name: string; lot: string; manufacturer: string; nextDose: string };

export interface ClinicalVisit {
  weightKg: number | null;
  anamnesis?: string;
  exam?: string;
  anesthesia?: string;
  medications: ClinicalMedication[];
  vaccines: ClinicalVaccine[];
  professionalName: string;
  professionalRegistry?: string;
}

export interface AnimalHistoryItem {
  id: string;
  type?: string;
  title?: string;
  status?: string;
  notes?: string;
  protocol?: string;
  request_id?: string;
  adoption_id?: string;
  occurred_at?: string;
  author?: string;
  clinical?: ClinicalVisit;
}

export interface AnimalTutorSnapshot {
  id: string;
  name?: string;
  cpfEnding?: string;
  phone?: string;
  email?: string;
  address?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  active?: boolean;
  startedAt?: string;
  endedAt?: string;
}

export interface AnimalProcedure {
  name: string;
  status: string;
  protocol?: string;
  at?: string;
  schedule?: { date: string; slotTime?: string; locationName?: string };
}

export interface AnimalHistoryDocument {
  id: string;
  requestId: string;
  protocol?: string;
  name: string;
}

export interface AnimalHistoryPage {
  history: AnimalHistoryItem[];
  nextCursor: string | null;
}

export interface AnimalHistory extends AnimalHistoryPage {
  animal: AnimalSummary;
  tutor: AnimalTutorSnapshot | null;
  nextSchedule: AnimalProcedure | null;
  latestProcedure: AnimalProcedure | null;
  formerTutors: AnimalTutorSnapshot[];
  procedures: AnimalProcedure[];
  medications?: RecordedClinicalMedication[];
  receipts: { number?: string; protocol?: string; issuedAt?: string; professionalName?: string; professionalRegistry?: string; text?: string; archived?: boolean }[];
  documents: AnimalHistoryDocument[];
}

export interface ClinicalAnimalList {
  items: (AnimalSummary & { tutorName: string; cpf: string; entryProtocol: string })[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<keyof ClinicalAnimalFilters, Record<string, number>>;
}

export type ClinicalAnimalFilters = { species: string[]; microchip: string[]; tutor: string[] };

export interface AnimalDeathPayload {
  death_date: string;
  death_cause: string;
  notes: string;
}

export interface AnimalTransferPayload {
  target_tutor_name: string;
  target_tutor_cpf: string;
  target_tutor_phone: string;
  target_tutor_email: string;
  target_tutor_cep: string;
  target_tutor_address: string;
  target_tutor_neighborhood: string;
  target_tutor_city: string;
  target_tutor_state: string;
  notes: string;
}

export interface CreatedAnimalRequest {
  protocol?: string;
}
