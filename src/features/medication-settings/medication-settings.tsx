import { Card } from "../../components/card";
import { Button } from "../../components/button";
import { ConfigRow, ConfigSectionHeader, EmptyState } from "../../components/ui";
import { MedicationFormModal } from "./medication-form-modal";
import { useMedicationSettings } from "./use-medication-settings";

export function MedicationSettings({ municipalityId }: { municipalityId: string }) {
  const settings = useMedicationSettings(municipalityId);
  const { catalog, loading, loadError, draft } = settings;
  const medications = [...(catalog?.medications ?? [])].sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
  return (
    <>
      <Card className="config-panel wide">
        <ConfigSectionHeader title="Medicamentos" createLabel={catalog && !loading && !loadError ? "Novo medicamento" : undefined}
          onCreate={() => settings.open()} />
        {loading && <p role="status">Carregando medicamentos...</p>}
        {loadError && (
          <div>
            <p className="form-error" role="alert">{loadError}</p>
            <Button type="button" variant="outline" onClick={() => void settings.reload()}>Tentar novamente</Button>
          </div>
        )}
        {!loading && !loadError && (
          <div className="config-editor-grid">
            {!medications.length && <EmptyState title="Nenhum medicamento cadastrado" text="Use Novo medicamento para cadastrar as regras de dosagem." />}
            {medications.map((medication) => (
              <ConfigRow key={medication.id} type="button" onClick={() => settings.open(medication)} aria-label={`Editar ${medication.name}`}>
                <span className="config-list-main tw:px-4">
                  <strong>{medication.name}</strong>
                  <span>{medication.rules.filter(({ approval }) => approval).length} de {medication.rules.length} regras aprovadas</span>
                </span>
              </ConfigRow>
            ))}
          </div>
        )}
      </Card>
      {draft && catalog && (
        <MedicationFormModal draft={draft} options={catalog} dirty={settings.dirty} saving={settings.saving}
          message={settings.message} error={settings.error} details={settings.details}
          onChange={settings.change} onClose={settings.close} onSave={() => void settings.persist()}
          onApprove={(ruleIds) => void settings.persist(ruleIds)} />
      )}
    </>
  );
}
