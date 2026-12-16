import { Plus } from "lucide-react";
import { ATTENDANCE_MENU_MAX_OPTIONS, isFixedMenuOption } from "../../../shared/attendance-settings-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigSectionHeader } from "../../components/ui";
import { MenuDraftRow, MenuOptionRow } from "./attendance-menu-row";
import { useAttendanceMenuSettings } from "./use-attendance-menu-settings";

// The "Menu" tab of the service desk settings: the options the citizen gets when writing to the number of the municipality, in
// the order of the WhatsApp list. Each option opens an attendance where it sends the person, tagged with its name.
export function AttendanceMenuSettings({ municipalityId }: { municipalityId: string }) {
  const settings = useAttendanceMenuSettings(municipalityId);
  const { menu, sectors, draft, saving, busy } = settings;
  const locked = busy || Boolean(draft);
  // The options that are not fixed are numbered from 1, in the order they show on WhatsApp.
  const numbers = menu.map((_, index) => menu.slice(0, index + 1).filter(({ id }) => !isFixedMenuOption(id)).length);
  const draftRow = (index: number | null) => draft && (
    <MenuDraftRow
      key={index === null ? "new" : menu[index].id}
      procedures={settings.procedures}
      draft={draft}
      option={index === null ? null : menu[index]}
      number={index === null ? numbers[menu.length - 1] + 1 : numbers[index]}
      sectors={sectors}
      saving={saving}
      error={settings.error}
      onChange={settings.setDraft}
      onCancel={settings.cancel}
      onSave={() => void settings.saveDraft()}
    />
  );

  return (
    <Card className="config-panel wide">
      <ConfigSectionHeader title="Menu do WhatsApp">
        <span className="tw:text-sm tw:text-ui-muted">{menu.length} de {ATTENDANCE_MENU_MAX_OPTIONS} opções</span>
        <Button onClick={settings.startNew} disabled={locked || settings.full}>
          <Plus size={15} aria-hidden="true" />
          Nova opção
        </Button>
      </ConfigSectionHeader>
      <p className="form-hint tw:mb-3">
        {settings.procedures
          ? "Até 3 opções ativas com nomes de até 20 caracteres aparecem como botões. Nos demais casos, o WhatsApp exibe “Ver serviços”. Vincule um procedimento para abrir a agenda ou escolha um setor. CPF e documentos são conferidos na recepção."
          : 'Quem escreve para o número do município recebe estas opções, nesta ordem. Cada opção abre um atendimento na Triagem ou no setor escolhido, com o nome dela como etiqueta. "Solicitar procedimento" e "Falar com atendente" são fixas: só o nome muda.'}
      </p>
      {settings.loading && <p className="form-hint" role="status">Carregando o menu...</p>}
      {settings.loadError && (
        <div className="tw:grid tw:justify-items-start tw:gap-2">
          <p className="form-error tw:m-0" role="alert">{settings.loadError}</p>
          <Button variant="outline" onClick={() => void settings.reload()}>Tentar de novo</Button>
        </div>
      )}
      {!settings.loading && !settings.loadError && (
        <div className="config-editor-grid">
          {menu.flatMap((option, index) => {
            const last = index === menu.length - 1;
            return [
              last && draft?.index === null ? draftRow(null) : null,
              draft?.index === index ? draftRow(index) : (
                <MenuOptionRow
                  key={option.id}
                  procedures={settings.procedures}
                  option={option}
                  number={numbers[index]}
                  sectors={sectors}
                  locked={locked}
                  canMoveUp={settings.canMove(index, -1)}
                  canMoveDown={settings.canMove(index, 1)}
                  onEdit={() => settings.startEdit(index)}
                  onMove={(step) => settings.move(index, step)}
                  onRemove={() => settings.remove(index)}
                />
              ),
            ];
          })}
        </div>
      )}
      {!draft && settings.error && <p className="form-error tw:mt-3" role="alert">{settings.error}</p>}
      {settings.status && <p className="form-hint tw:mt-3" role="status">{settings.status}</p>}
    </Card>
  );
}
