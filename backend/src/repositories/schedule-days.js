import { randomUUID } from "node:crypto";
import { scheduleDate } from "../../../shared/schedule-contract.js";

export async function readRuleScheduleDays(client, municipalityId, ruleId) {
  const { rows } = await client.query(
    "SELECT * FROM schedule_days WHERE municipality_id=$1 AND schedule_rule_id=$2 ORDER BY id",
    [municipalityId, ruleId],
  );
  return rows;
}

export async function replaceScheduleDays(client, municipalityId, ruleId, days) {
  const current = ruleId ? await readRuleScheduleDays(client, municipalityId, ruleId) : [];
  const currentByDate = new Map();
  const desiredCountByDate = new Map();
  for (const day of current) {
    const date = scheduleDate(day.date);
    const existing = currentByDate.get(date) || [];
    existing.push(day);
    currentByDate.set(date, existing);
  }
  for (const day of days) {
    if (day.schedule_rule_id !== ruleId) continue;
    const date = scheduleDate(day.date);
    desiredCountByDate.set(date, (desiredCountByDate.get(date) || 0) + 1);
  }

  const used = new Set();
  const desired = days.map((day) => {
    const date = scheduleDate(day.date);
    const candidates = day.schedule_rule_id === ruleId ? currentByDate.get(date) || [] : [];
    const matching = candidates.length === 1 && desiredCountByDate.get(date) === 1
      ? candidates[0]
      : candidates.find((item) => !used.has(item.id) && item.location_name === day.location_name && item.location_address === day.location_address);
    if (matching) used.add(matching.id);
    return { ...day, id: matching?.id || randomUUID() };
  });
  const removed = current.filter((day) => !used.has(day.id)).map((day) => day.id);
  if (removed.length) {
    await client.query("DELETE FROM schedule_days WHERE municipality_id=$1 AND schedule_rule_id=$2 AND id=ANY($3::uuid[])",
      [municipalityId, ruleId, removed]);
  }
  if (!desired.length) return [];

  const { rows } = await client.query(
    `INSERT INTO schedule_days (id, date, weekday, vacancies, slots, municipality_id, location_name, location_address, address_url, active, schedule_rule_id)
     SELECT day.id,day.date,day.weekday,day.vacancies,day.slots,$2,day.location_name,day.location_address,day.address_url,day.active,day.schedule_rule_id
     FROM jsonb_to_recordset($1::jsonb) AS day(id UUID,date TEXT,weekday TEXT,vacancies INT,slots JSONB,location_name TEXT,location_address TEXT,address_url TEXT,active BOOLEAN,schedule_rule_id TEXT)
     ON CONFLICT (id) DO UPDATE SET date=EXCLUDED.date, weekday=EXCLUDED.weekday, vacancies=EXCLUDED.vacancies, slots=EXCLUDED.slots,
       location_name=EXCLUDED.location_name, location_address=EXCLUDED.location_address, address_url=EXCLUDED.address_url, active=EXCLUDED.active
     WHERE schedule_days.municipality_id=EXCLUDED.municipality_id AND schedule_days.schedule_rule_id=EXCLUDED.schedule_rule_id
     RETURNING *`,
    [JSON.stringify(desired), municipalityId],
  );
  if (rows.length !== desired.length) throw new Error("Schedule days do not match their rule and municipality");
  return rows;
}
