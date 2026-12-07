import { scheduleDate, scheduleRuleOccurrences, ScheduleKind, SchedulePeriod } from "../../../shared/schedule-contract.js";
import { formatCep, normalizeText } from "../../utils";

export function campaignRecurrenceDates(start: string, end: string, day: number) {
  if (!scheduleDate(start) || !scheduleDate(end) || start > end) throw Error("Informe um período válido para gerar o itinerário.");
  const dates = scheduleRuleOccurrences({ id: "", kind: ScheduleKind.CAMPAIGN, period: SchedulePeriod.RECURRING,
    start, end, weekdays: [day], repeatEvery: 1 }, { limit: 1001 });
  if (!dates.length || dates.length > 1000) throw Error("Informe um período com 1 a 1.000 paradas previstas.");
  return dates.map(({ date }) => scheduleDate(date));
}

export function parseCampaignItinerary(source: string, neighborhoods: string[]) {
  const lines = source.replace(/^\ufeff/, "").split(/\r?\n/).filter((line) => line.trim());
  const separator = lines[0]?.includes(";") ? ";" : ",";
  const fields = new RegExp(`(?:^|${separator})(?:"((?:[^"]|"")*)"|([^${separator}]*))`, "g");
  if (normalizeText(lines[0]?.split(separator)[0]?.replaceAll('"', "").trim()) === "data") lines.shift();
  if (!lines.length || lines.length > 1000) throw Error("Importe de 1 a 1.000 paradas.");
  const dates = new Set<string>();
  return lines.map((line, index) => {
    const [rawDate, neighborhood, locationAddress, cep, addressUrl] = Array.from(line.matchAll(fields), (match) => (match[1] ?? match[2]).replaceAll('""', '"').trim());
    const date = scheduleDate(rawDate);
    const locationName = neighborhoods.find((value) => normalizeText(value) === normalizeText(neighborhood));
    if (!date || dates.has(date) || !locationName || !locationAddress || (cep && !/^\d{5}-?\d{3}$/.test(cep))) {
      throw Error(`Confira a data, o bairro, o endereço e o CEP da parada ${index + 1}.`);
    }
    dates.add(date);
    return { date, locationName, locationAddress, locationCep: formatCep(cep || ""), addressUrl: addressUrl || "" };
  });
}
