import { useState, type FormEvent } from "react";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigField, configTextareaStyle } from "../../components/ui";
import type { ClinicalMedication, ClinicalVaccine, ClinicalVisitInput } from "../animal-services/animal-service-types";

const emptyMedication = { name: "", dose: "", route: "", interval: "", duration: "" };
const emptyVaccine = { name: "", lot: "", manufacturer: "", nextDose: "" };
const medicationFields = [
  ["name", "Medicamento"], ["dose", "Dose"], ["route", "Via"], ["interval", "Intervalo"], ["duration", "Duração"],
] as const;
const vaccineFields = [["name", "Vacina"], ["lot", "Lote"], ["manufacturer", "Fabricante"], ["nextDose", "Próxima dose"]] as const;
const notesFields = [["anamnesis", "Anamnese"], ["exam", "Exame físico"], ["anesthesia", "Anestesia"]] as const;

function VisitItems<T extends Record<string, string>>({ title, addLabel, items, fields, blank, onChange }: {
  title: string; addLabel: string; items: T[]; fields: readonly (readonly [keyof T, string])[]; blank: T; onChange: (rows: T[]) => void;
}) {
  return <fieldset className="tw:grid tw:gap-3">
    <legend className="tw:font-semibold">{title}</legend>
    {items.map((item, index) => <div key={index} className="tw:grid tw:grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] tw:items-end tw:gap-2">
      {fields.map(([key, label]) => <ConfigField key={String(key)} label={label} value={item[key]} maxLength={240}
        onChange={(value: string) => onChange(items.map((row, i) => i === index ? { ...row, [key]: value } : row))} />)}
      <Button variant="outline" type="button" onClick={() => onChange(items.filter((_, i) => i !== index))}>Remover item</Button>
    </div>)}
    <Button variant="outline" type="button" disabled={items.length >= 30} className="tw:justify-self-start"
      onClick={() => onChange([...items, { ...blank }])}>{addLabel}</Button>
  </fieldset>;
}

export function ClinicalVisitForm({ animalId, municipalityId, onSaved, onCancel }: {
  animalId: string; municipalityId: string; onSaved: () => void; onCancel: () => void;
}) {
  const [visitId] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<ClinicalVisitInput>({ weight: "", anamnesis: "", exam: "", anesthesia: "", medications: [], vaccines: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const hasContent = Boolean(draft.weight.trim() || draft.anamnesis.trim() || draft.exam.trim()
    || draft.anesthesia.trim() || draft.medications.length || draft.vaccines.length);
  const completeRows = [...draft.medications, ...draft.vaccines].every((item) => item.name.trim());

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !hasContent || !completeRows) return;
    setSaving(true);
    setError("");
    try {
      await api.recordClinicalVisit(animalId, { ...draft, visitId, municipalityId });
      onSaved();
    } catch (failure) {
      setError(apiErrorMessage(failure, "Não foi possível salvar o atendimento."));
    } finally {
      setSaving(false);
    }
  }

  return <Card as="form" className="tw:grid tw:gap-4 tw:p-4" onSubmit={save} aria-label="Novo atendimento clínico" aria-busy={saving}>
    <h4>Novo atendimento clínico</h4>
    <fieldset className="tw:grid tw:gap-4" disabled={saving}>
      <ConfigField label="Peso medido (kg)" value={draft.weight} maxLength={12}
        onChange={(weight: string) => setDraft((current) => ({ ...current, weight }))} />
      {notesFields.map(([key, label]) => <label className="tw:grid tw:gap-1" key={key}>
        <span>{label}</span>
        <textarea className={configTextareaStyle} rows={3} maxLength={4000} value={draft[key]}
          onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
      </label>)}
      <VisitItems<ClinicalMedication> title="Medicamentos" addLabel="Adicionar medicamento" items={draft.medications}
        fields={medicationFields} blank={emptyMedication} onChange={(medications) => setDraft((current) => ({ ...current, medications }))} />
      <VisitItems<ClinicalVaccine> title="Vacinas" addLabel="Adicionar vacina" items={draft.vaccines}
        fields={vaccineFields} blank={emptyVaccine} onChange={(vaccines) => setDraft((current) => ({ ...current, vaccines }))} />
    </fieldset>
    {error && <p role="alert" className="form-error">{error}</p>}
    <div className="tw:flex tw:flex-wrap tw:gap-2">
      <Button type="submit" disabled={saving || !hasContent || !completeRows}>{saving ? "Salvando..." : "Salvar atendimento"}</Button>
      <Button variant="outline" type="button" disabled={saving} onClick={onCancel}>Cancelar</Button>
    </div>
  </Card>;
}
