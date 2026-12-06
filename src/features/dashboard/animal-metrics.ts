import type { AnyRecord } from "../../types";
import { parseAnyDate } from "../../analytics";
import { normalizeText } from "../../utils";
import { RequestOrigin } from "../../../shared/request-contract.js";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { attendanceWeight } from "../../../shared/quick-attendance-contract.js";
import { scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { getAdoptionInterestCount } from "../adoption/adoption-interest-count";
import { NOT_INFORMED_LABEL, type ChartItem } from "./dashboard-data";
import { daysBetween, fromInputDate, isInRange, type PeriodRange, type SeriesGrouping } from "./dashboard-period";
import { average, percent, sum } from "./metric-math";
import { arrivedInRange, servedAnimalsOf } from "./request-outcome";
import { countSeries, type SeriesPoint } from "./time-series";

export interface AnimalProfile {
  species: ChartItem[];
  sex: ChartItem[];
}

export interface AnimalCounts {
  requested: number;
  served: number;
  microchipShare: number | null;
}

export interface AdoptionSummary {
  waiting: number;
  interests: number;
  averageDaysToAdopt: number | null;
}

const ORIGIN_LABELS: Record<string, string> = {
  [RequestOrigin.PUBLIC]: "Formulário público",
  [RequestOrigin.INTERNAL]: "Cadastro interno",
  [RequestOrigin.WHATSAPP]: "WhatsApp",
};

// Counts values typed in different ways ("Cão", " cão") as one, shown as first written; blanks count as "Não informado".
export function countLabels(values: unknown[]): ChartItem[] {
  const totals = new Map<string, ChartItem>();
  values.forEach((value) => {
    const label = String(value ?? "").trim() || NOT_INFORMED_LABEL;
    const key = normalizeText(label).toLowerCase();
    const item = totals.get(key) || { label, value: 0 };
    totals.set(key, { ...item, value: item.value + 1 });
  });
  return [...totals.values()].sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "pt-BR"));
}

// The animals of the requests that arrived in the period, by species and sex.
export function animalProfile(requests: AnyRecord[], range: PeriodRange): AnimalProfile {
  const animals = animalsOf(arrivedInRange(requests, range));
  return {
    species: countLabels(animals.map((animal) => animal?.species)),
    sex: countLabels(animals.map((animal) => animal?.sex)),
  };
}

const weightBands = [
  { label: "Menos de 5 kg", below: 5 },
  { label: "5 a menos de 10 kg", below: 10 },
  { label: "10 a menos de 20 kg", below: 20 },
  { label: "20 kg ou mais", below: Infinity },
];

export function animalWeightBands(requests: AnyRecord[], range: PeriodRange): ChartItem[] {
  const latest = new Map<string, { measuredAt: number; weight: number }>();
  for (const request of requests) {
    if (!Array.isArray(request.weightMeasurements)) continue;
    for (const measurement of request.weightMeasurements) {
      const weight = attendanceWeight(measurement?.weight);
      const measuredAt = Date.parse(measurement?.weighedAt);
      if (!measurement?.animalId || !weight || !Number.isFinite(measuredAt)) continue;
      const day = fromInputDate(scheduleLocalDate(new Date(measuredAt)));
      if (!isInRange(day, range)) continue;
      const key = JSON.stringify([request.municipality_id || request.municipalityId, measurement.animalId]);
      const previous = latest.get(key);
      if (!previous || measuredAt > previous.measuredAt) latest.set(key, { measuredAt, weight: Number(weight) });
    }
  }
  const bands = weightBands.map(({ label }) => ({ label, value: 0 }));
  for (const { weight } of latest.values()) {
    const index = weightBands.findIndex(({ below }) => weight < below);
    bands[index].value++;
  }
  return bands;
}

function animalsOf(requests: AnyRecord[]): AnyRecord[] {
  return requests.flatMap((request) => (Array.isArray(request.animals) ? request.animals : []));
}

// The animals of the requests that arrived in the period, the animals of the visits done in it, and how many of the first
// already carry a microchip.
export function animalCounts(requests: AnyRecord[], range: PeriodRange): AnimalCounts {
  const requested = animalsOf(arrivedInRange(requests, range));
  const served = requests.reduce((total, request) => total
    + servedAnimalsOf(request).filter(({ dates }) => dates.some((date) => isInRange(date, range))).length, 0);
  const chipped = requested.filter((animal) => String(animal?.microchip || animal?.microchipNumber || "").trim()).length;
  return { requested: requested.length, served, microchipShare: percent(chipped, requested.length) };
}

// Where the requests of the period came from: the public form, WhatsApp or the staff's own registration.
export function requestOrigins(requests: AnyRecord[], range: PeriodRange): ChartItem[] {
  const arrived = arrivedInRange(requests, range);
  return [RequestOrigin.PUBLIC, RequestOrigin.WHATSAPP, RequestOrigin.INTERNAL].map((origin) => ({
    label: ORIGIN_LABELS[origin],
    value: arrived.filter((request) => (request.origin || RequestOrigin.PUBLIC) === origin).length,
  }));
}

function isAdopted(animal: AnyRecord): boolean {
  return animal.status === AdoptionStatus.ADOPTED;
}

function adoptedDateOf(animal: AnyRecord): Date | null {
  return parseAnyDate(animal.adopted_at || animal.adoptedAt || animal.updatedAt || animal.updated_at);
}

export function adoptionsInRange(animals: AnyRecord[], range: PeriodRange): number {
  return animals.filter((animal) => isAdopted(animal) && isInRange(adoptedDateOf(animal), range)).length;
}

// The animals still waiting for a family today, the interest they drew, and how long the adoptions of the period took.
export function adoptionSummary(animals: AnyRecord[], range: PeriodRange): AdoptionSummary {
  const waiting = animals.filter((animal) => !isAdopted(animal));
  const days = animals
    .filter((animal) => isAdopted(animal) && isInRange(adoptedDateOf(animal), range))
    .map((animal) => {
      const joined = parseAnyDate(animal.createdAt || animal.created_at);
      const adopted = adoptedDateOf(animal);
      return joined && adopted ? daysBetween(joined, adopted) : null;
    })
    .filter((value): value is number => value !== null && value >= 0);
  return { waiting: waiting.length, interests: sum(waiting.map(getAdoptionInterestCount)), averageDaysToAdopt: average(days) };
}

export function adoptionSeries(animals: AnyRecord[], range: PeriodRange, grouping: SeriesGrouping, now: Date): SeriesPoint[] {
  return countSeries({ adoptions: animals.filter(isAdopted).map(adoptedDateOf) }, range, grouping, now);
}
