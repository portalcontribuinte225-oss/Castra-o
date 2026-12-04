import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { MAX_MEDICATION_RULES, MEDICATION_DECIMAL_MAX_LENGTH, MEDICATION_NAME_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { Button } from "../../components/button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { ConfigField, ConfigSelectField, ModalHeader } from "../../components/ui";
import { newMedicationRule } from "./medication-draft";
import { doseUnitOptions, MedicationRuleRow } from "./medication-rule-row";
import type { MedicationCatalog, MedicationDraft, MedicationErrors, MedicationRuleInput, MedicationUnit } from "./medication-types";

interface MedicationFormModalProps {
  draft: MedicationDraft;
  options: Pick<MedicationCatalog, "species" | "breeds" | "canApprove">;
  dirty: boolean;
  saving: boolean;
  message: string;
  error: string;
  details: MedicationErrors;
  onChange: (patch: Partial<MedicationDraft>) => void;
  onClose: () => void;
  onSave: () => void;
  onApprove: (ruleIds: string[]) => void;
}

export function MedicationFormModal({
  draft, options, dirty, saving, message, error, details, onChange, onClose, onSave, onApprove,
}: MedicationFormModalProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const title = draft.version === null ? "Criar medicamento" : "Editar medicamento";
  useEffect(() => { setSelected([]); }, [draft.version]);

  function change(patch: Partial<MedicationDraft>) {
    setSelected([]);
    onChange(patch);
  }

  function changeParameters(patch: Pick<Partial<MedicationDraft>, "concentration" | "limits">) {
    change({ ...patch, rules: draft.rules.map((rule) => ({ ...rule, approval: null })) });
  }

  function changeRule(id: string, patch: Partial<MedicationRuleInput>) {
    change({ rules: draft.rules.map((rule) => rule.id === id ? { ...rule, ...patch, approval: null } : rule) });
  }

  return (
    <ConfigDialogBackdrop>
      <form className="config-modal compact config-environment-modal medication-settings-modal" role="dialog" aria-modal="true"
        aria-label={title} onSubmit={(event) => { event.preventDefault(); if (dirty && !saving) onSave(); }}>
        <ModalHeader title={title} appearance="config" onClose={onClose} />
        <fieldset disabled={saving} className="tw:m-0 tw:grid tw:min-w-0 tw:gap-3 tw:border-0 tw:p-0">
          <div className="tw:grid tw:gap-3 tw:min-[560px]:grid-cols-[2fr_1fr]">
            <div>
              <ConfigField label="Nome" value={draft.name} data-dialog-initial-focus required maxLength={MEDICATION_NAME_MAX_LENGTH} invalid={Boolean(details.fields?.name)}
                onChange={(name) => change({ name })} />
              {details.fields?.name && <p className="field-error-message" role="alert">{details.fields.name}</p>}
            </div>
            <div>
              <ConfigField label="Concentração (mg/mL)" placeholder="Opcional" value={draft.concentration} inputMode="decimal"
                maxLength={MEDICATION_DECIMAL_MAX_LENGTH} invalid={Boolean(details.fields?.concentration)}
                onChange={(concentration) => changeParameters({ concentration })} />
              {details.fields?.concentration && <p className="field-error-message" role="alert">{details.fields.concentration}</p>}
            </div>
          </div>
          <details open={Boolean(details.fields?.limits || draft.limits.minimum || draft.limits.maximum) || undefined}>
            <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">Limites de dosagem</summary>
            <div className="tw:mt-2 tw:grid tw:gap-2 tw:min-[560px]:grid-cols-3">
              <ConfigField label="Limite mínimo" placeholder="Opcional" value={draft.limits.minimum} inputMode="decimal"
                maxLength={MEDICATION_DECIMAL_MAX_LENGTH} invalid={Boolean(details.fields?.limits)}
                onChange={(minimum) => changeParameters({ limits: { ...draft.limits, minimum } })} />
              <ConfigField label="Limite máximo" placeholder="Opcional" value={draft.limits.maximum} inputMode="decimal"
                maxLength={MEDICATION_DECIMAL_MAX_LENGTH} invalid={Boolean(details.fields?.limits)}
                onChange={(maximum) => changeParameters({ limits: { ...draft.limits, maximum } })} />
              <ConfigSelectField label="Unidade dos limites" value={draft.limits.unit} options={doseUnitOptions}
                onChange={(unit: MedicationUnit) => changeParameters({ limits: { ...draft.limits, unit } })} />
            </div>
            {details.fields?.limits && <p className="field-error-message" role="alert">{details.fields.limits}</p>}
          </details>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
            <h3 className="tw:m-0 tw:text-sm tw:font-semibold">Configuração de dosagem</h3>
            <Button type="button" variant="outline" disabled={draft.rules.length >= MAX_MEDICATION_RULES}
              onClick={() => change({ rules: [...draft.rules, newMedicationRule()] })}>
              <Plus size={15} aria-hidden="true" /> Adicionar regra
            </Button>
          </div>
          {draft.rules.map((rule, index) => (
            <MedicationRuleRow key={rule.id} rule={rule} number={index + 1} species={options.species} breeds={options.breeds}
              error={details.rules?.[rule.id]} canApprove={options.canApprove} selected={selected.includes(rule.id)} approvalDisabled={dirty}
              onSelect={(checked) => setSelected((current) => checked ? [...current, rule.id] : current.filter((id) => id !== rule.id))}
              onChange={(patch) => changeRule(rule.id, patch)}
              onRemove={() => change({ rules: draft.rules.filter(({ id }) => id !== rule.id) })} />
          ))}
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="tw:m-0 tw:text-sm" role="status">{message}</p>}
        <div className="form-actions">
          {options.canApprove && draft.rules.some(({ approval }) => !approval) && (
            <Button type="button" variant="outline" disabled={dirty || saving || !selected.length} onClick={() => onApprove(selected)}>
              Aprovar selecionadas
            </Button>
          )}
          <Button type="submit" disabled={saving || !dirty || !draft.name.trim()}>{saving ? "Salvando..." : "Salvar"}</Button>
        </div>
      </form>
    </ConfigDialogBackdrop>
  );
}
