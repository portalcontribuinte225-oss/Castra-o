import { Plus } from "lucide-react";
import { ConcentrationUnit, MAX_MEDICATION_RULES, MEDICATION_DECIMAL_MAX_LENGTH, MEDICATION_NAME_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { Button } from "../../components/button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { ConfigField, ConfigSelectField, ModalHeader, configFieldStyle } from "../../components/ui";
import { newMedicationRule } from "./medication-draft";
import { MedicationRuleRow } from "./medication-rule-row";
import { MedicationSimulator } from "./medication-simulator";
import type { MedicationCatalog, MedicationConcentrationUnit, MedicationDraft, MedicationErrors, MedicationRuleInput } from "./medication-types";

const concentrationUnits = Object.values(ConcentrationUnit).map((value) => ({ value, label: value }));

export function MedicationFormModal({ draft, options, dirty, saving, message, error, details, onChange, onClose, onSave }: {
  draft: MedicationDraft;
  options: Pick<MedicationCatalog, "species" | "canEditDosages" | "procedures">;
  dirty: boolean; saving: boolean; message: string; error: string; details: MedicationErrors;
  onChange: (patch: Partial<MedicationDraft>) => void; onClose: () => void; onSave: () => void;
}) {
  const title = draft.version === null ? "Criar medicamento" : "Editar medicamento";
  const editable = options.canEditDosages;
  const canSave = editable && dirty && !saving && Boolean(draft.name.trim());
  function changeRule(id: string, patch: Partial<MedicationRuleInput>) {
    onChange({ rules: draft.rules.map((rule) => rule.id === id ? { ...rule, ...patch } : rule) });
  }

  return <ConfigDialogBackdrop>
    <form className="config-modal compact medication-settings-modal" role="dialog" aria-modal="true"
      aria-label={title} onSubmit={(event) => { event.preventDefault(); if (canSave) onSave(); }}>
      <ModalHeader title={title} onClose={onClose} />
      <div className="medication-form">
        <fieldset disabled={saving || !editable} className="medication-editor">
          <div className="medication-main-fields">
            <div>
              <ConfigField label="Nome" value={draft.name} data-dialog-initial-focus required maxLength={MEDICATION_NAME_MAX_LENGTH}
                invalid={Boolean(details.fields?.name)} onChange={(name) => onChange({ name })} />
              {details.fields?.name && <p className="field-error-message" role="alert">{details.fields.name}</p>}
            </div>
            <div className="medication-unit-fields">
              <div>
                <ConfigField label="Concentração" value={draft.concentration} inputMode="decimal"
                  maxLength={MEDICATION_DECIMAL_MAX_LENGTH} invalid={Boolean(details.fields?.concentration)}
                  onChange={(concentration) => onChange({ concentration })} />
                {details.fields?.concentration && <p className="field-error-message" role="alert">{details.fields.concentration}</p>}
              </div>
              <div>
                <ConfigSelectField label="Unidade da concentração" value={draft.concentrationUnit} options={concentrationUnits}
                  onChange={(concentrationUnit: MedicationConcentrationUnit) => onChange({ concentrationUnit, concentration: "" })} />
                {details.fields?.concentrationUnit && <p className="field-error-message" role="alert">{details.fields.concentrationUnit}</p>}
              </div>
            </div>
          </div>
          <div className={configFieldStyle}>
            <span>Procedimentos vinculados</span>
            <MultiSelectDropdown label="Procedimentos vinculados" placeholder="Somente seleção manual"
              items={options.procedures.map(({ id, name: label }) => ({ id, label }))}
              selectedIds={draft.procedureIds ?? []} disableWhenEmpty floatingPanel emptyText="Nenhum procedimento ativo."
              invalid={Boolean(details.fields?.procedureIds)} errorText={details.fields?.procedureIds}
              disabled={!editable} onChange={(procedureIds) => onChange({ procedureIds })} />
            {(draft.procedureIds ?? []).some((id) => !options.procedures.some((procedure) => procedure.id === id)) &&
              <Button variant="outline" className="tw:justify-self-start" onClick={() =>
                onChange({ procedureIds: (draft.procedureIds ?? []).filter((id) => options.procedures.some((procedure) => procedure.id === id)) })}>
                Remover vínculos indisponíveis
              </Button>}
          </div>
          <section className="medication-dosage" aria-label="Regras de dosagem">
            <div className="medication-dosage-header">
              <h3>Regras de dosagem</h3>
              {editable && <Button variant="outline" disabled={draft.rules.length >= MAX_MEDICATION_RULES}
                onClick={() => onChange({ rules: [...draft.rules, newMedicationRule(undefined, draft.concentrationUnit)] })}>
                <Plus size={15} aria-hidden="true" /> Nova regra
              </Button>}
            </div>
            {draft.rules.map((rule, index) => <MedicationRuleRow key={rule.id} rule={rule} number={index + 1} species={options.species}
              concentration={draft.concentration} concentrationUnit={draft.concentrationUnit} editable={editable} error={details.rules?.[rule.id]}
              onChange={(patch) => changeRule(rule.id, patch)} onRemove={() => onChange({ rules: draft.rules.filter(({ id }) => id !== rule.id) })} />)}
          </section>
        </fieldset>
        <MedicationSimulator draft={draft} species={options.species} />
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="tw:m-0 tw:text-sm" role="status">{message}</p>}
      </div>
      <div className="medication-form-actions">
        <Button variant="outline" disabled={saving} onClick={onClose}>{editable ? "Cancelar" : "Fechar"}</Button>
        {editable && <Button type="submit" disabled={!canSave}>{saving ? "Salvando..." : "Salvar"}</Button>}
      </div>
    </form>
  </ConfigDialogBackdrop>;
}
