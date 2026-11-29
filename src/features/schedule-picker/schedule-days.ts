import { generateScheduleDaysFromRule, normalizeScheduleDay, parseScheduleDate } from "../../domain";

export function mergeScheduleDaysWithRules(days = [], rules = []) {
  const byDate = new Map(
    (Array.isArray(days) ? days : [])
      .map(normalizeScheduleDay)
      .filter((day) => day.date)
      .map((day) => [day.date, day])
  );

  (Array.isArray(rules) ? rules : [])
    .filter((rule) => rule && rule.active !== false && !rule.unavailable)
    .flatMap((rule) => {
      try {
        return generateScheduleDaysFromRule(rule).map(normalizeScheduleDay);
      } catch {
        return [];
      }
    })
    .forEach((day) => {
      if (!day.date) return;
      const existing = byDate.get(day.date);
      byDate.set(day.date, existing ? { ...day, ...existing, slots: existing.slots?.length ? existing.slots : day.slots } : day);
    });

  return Array.from(byDate.values()).sort((left, right) => parseScheduleDate(left.date) - parseScheduleDate(right.date));
}
