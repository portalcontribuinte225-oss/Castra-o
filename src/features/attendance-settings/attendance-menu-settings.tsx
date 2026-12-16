import { NoticeOptOut } from "./notice-opt-out";
import { Plus } from "lucide-react";
import { activeMenuOptions, ATTENDANCE_MENU_MAX_OPTIONS, isFixedMenuOption, welcomeButtons, welcomeSections, DEMO_WHATSAPP_HEADER } from "../../../shared/attendance-settings-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigSectionHeader } from "../../components/ui";
import { MenuDraftRow, MenuOptionRow } from "./attendance-menu-row";
import type { useAttendanceMenuSettings } from "./use-attendance-menu-settings";

// The "Menu" tab of the service desk settings: the options the citizen gets when writing to the number of the municipality, in
// the order of the WhatsApp list. Each option opens an attendance where it sends the person, tagged with its name.
export function AttendanceMenuSettings({ municipalityId, settings, editWelcome }: {
  municipalityId: string;
  settings: ReturnType<typeof useAttendanceMenuSettings>;
  editWelcome: () => void;
}) {
  const { menu, sectors, draft, busy, protection } = settings;
  const visible = settings.procedures && activeMenuOptions(menu, settings.procedures);
  const buttons = visible ? welcomeButtons(visible) : null;
  const sections = visible && !buttons ? welcomeSections(visible) : [];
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
      saving={busy}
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
          ? "Até 3 opções ativas com nomes de até 20 caracteres aparecem como botões. Nos demais casos, o WhatsApp exibe “Ver serviços”. Cada opção pode abrir a agenda, enviar a página de adoção ou chamar a equipe. CPF e documentos são conferidos na recepção."
          : 'As opções de atendimento encaminham para a Triagem ou o setor escolhido, com o nome da opção como etiqueta. “Solicitar procedimento” abre o formulário ou o portal. Essa opção e “Falar com atendente” só permitem alterar o nome.'}
      </p>
      {protection && <div className="tw:mb-3 tw:text-sm" role="status">
        <strong>Proteção de avisos · Aether</strong>
        <p>O cidadão pode digitar PARAR ou SAIR para cancelar avisos e RECEBER AVISOS para reativar. O pedido e a vaga são mantidos.</p>
        {protection.warnings?.map(message => <p key={message} className="tw:font-semibold">{message}</p>)}
        <p className="tw:text-ui-muted">Bloqueio de avisos repetidos por 10 minutos e limite de 4 avisos por minuto por número.</p>
        {protection.noticesPaused && <strong>Envio de avisos pausado após alerta da Meta. </strong>}
        {protection.repliesPaused && <strong>Respostas pausadas após alerta da Meta. </strong>}
        {protection.pausedTemplates.length > 0 && <p>Modelos pausados por proteção — {protection.pausedTemplates.join(", ")}</p>}
        <p className="tw:text-ui-muted">{protection.lastSignalAt
          ? "Último alerta ou atualização da Meta em " + new Date(protection.lastSignalAt).toLocaleString("pt-BR")
          : "Nenhum alerta de proteção registrado até agora."}</p>
      </div>}
      {protection && <NoticeOptOut key={municipalityId} municipalityId={municipalityId} disabled={locked} />}
      {sections.length > 0 && <details className="tw:mb-4 tw:text-sm">
        <summary className="tw:cursor-pointer tw:font-semibold">Prévia de “Ver serviços” · {visible?.length} opções ativas</summary>
        <div className="tw:mt-3 tw:max-w-md tw:rounded-xl tw:border tw:border-card-border tw:p-4">
          <strong>{DEMO_WHATSAPP_HEADER}</strong>
          {sections.map((section, index) => (
            <div key={index} className="tw:mt-3">
              <div className="tw:mb-1 tw:font-semibold tw:text-ui-accent">{section.title}</div>
              {section.rows.map((row: { id: string; title: string; description?: string }) => (
                <div key={row.id} className="tw:py-1.5">
                  <div className="tw:font-medium">{row.title}</div>
                  {row.description && <div className="tw:text-xs tw:text-ui-muted">{row.description}</div>}
                </div>
              ))}
            </div>
          ))}
        </div>
      </details>}
      {buttons && <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-3 tw:mb-4 tw:text-sm">
        <span className="tw:text-ui-muted">Botões no WhatsApp</span>
        {buttons.map(({ reply }) => <strong key={reply.id}>{reply.title}</strong>)}
      </div>}
      {settings.procedures && <p className="form-hint tw:mb-3">
        Durante o cadastro, 🏠 Início volta à mensagem de boas-vindas e descarta o rascunho. Pedidos enviados e reservas são mantidos.
      </p>}
      <Button variant="outline" className="tw:mb-4" disabled={locked} onClick={editWelcome}>Personalizar boas-vindas</Button>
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
      {!draft && settings.error && <p className="form-error tw:mt-3" role="alert">{settings.error}</p>}
    </Card>
  );
}
