import type { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";

export interface DashboardAdoptionRequest {
  municipalityId: string;
  from?: string;
  to?: string;
  reservationsFrom?: string;
  reservationsThrough?: string;
}

export interface DashboardVisitReservation {
  municipalityId: string;
  date: string;
  occurrenceKey: string;
  time: string;
  count: number;
}

export interface DashboardAdoption {
  available: number;
  inProgress: number;
  interests: number;
  upcomingVisits: number;
  adoptions: { date: string; count: number; waitingDays: number; timedCount: number }[];
  visits: { status: typeof AdoptionVisitStatus[keyof typeof AdoptionVisitStatus]; count: number }[];
  reservations: DashboardVisitReservation[];
}

export type DashboardAdoptionState =
  | { loading: true }
  | { loading: false; error: string; retry: () => void }
  | { loading: false; data: DashboardAdoption };
