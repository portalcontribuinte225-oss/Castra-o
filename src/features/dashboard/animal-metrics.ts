import type { AnyRecord } from "../../types";
import { normalizeText } from "../../utils";
import { RequestOrigin } from "../../../shared/request-contract.js";
import { attendanceWeight } from "../../../shared/quick-attendance-contract.js";
import { NOT_INFORMED_LABEL, type ChartItem } from "./dashboard-data";
import { isInRange, municipalDay, type PeriodRange } from "./dashboard-period";
import { percent } from "./metric-math";
import { arrivedInRange, servedAnimalsOf } from "./request-outcome";

export interface AnimalProfile {
  species: ChartItem[];
  sex: ChartItem[];
}

export interface AnimalCounts {
  requested: number;
  served: number;
  microchipShare: number | null;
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
      const day = municipalDay(new Date(measuredAt));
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
  const items = [RequestOrigin.PUBLIC, RequestOrigin.WHATSAPP, RequestOrigin.INTERNAL].map((origin) => ({
    label: ORIGIN_LABELS[origin],
    value: arrived.filter((request) => (request.origin || RequestOrigin.PUBLIC) === origin).length,
  }));
  const otherOrigins = arrived.filter((request) => request.origin && !Object.prototype.hasOwnProperty.call(ORIGIN_LABELS, request.origin)).length;
  return otherOrigins ? [...items, { label: "Outras origens", value: otherOrigins }] : items;
}
