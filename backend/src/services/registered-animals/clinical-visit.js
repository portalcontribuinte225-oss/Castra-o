import { authError } from "../auth/auth-security.js";

function text(value, max) {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || value.trim().length > max) throw authError(400, "Revise os campos do atendimento.");
  return value.trim();
}

function entries(rows, fields) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows) || rows.length > 30) throw authError(400, "Revise os itens do atendimento.");
  return rows.map((row) => {
    const values = Object.fromEntries(fields.map((field) => [field, text(row?.[field], 240)]));
    if (!values.name) throw authError(400, "Informe o nome de cada medicamento ou vacina.");
    return values;
  });
}

export function clinicalVisitInput(input) {
  const weight = text(input?.weight, 12);
  const weightKg = weight ? Number(weight.replace(",", ".")) : null;
  if (weight && (!/^\d+(?:[,.]\d{1,3})?$/.test(weight) || weightKg <= 0 || weightKg > 1000)) {
    throw authError(400, "Informe um peso válido em quilogramas.");
  }
  const visit = {
    weightKg, anamnesis: text(input?.anamnesis, 4000), exam: text(input?.exam, 4000),
    anesthesia: text(input?.anesthesia, 4000),
    medications: entries(input?.medications, ["name", "dose", "route", "interval", "duration"]),
    vaccines: entries(input?.vaccines, ["name", "lot", "manufacturer", "nextDose"]),
  };
  if (!visit.weightKg && !visit.anamnesis && !visit.exam && !visit.anesthesia && !visit.medications.length && !visit.vaccines.length) {
    throw authError(400, "Preencha ao menos um dado do atendimento.");
  }
  return visit;
}
