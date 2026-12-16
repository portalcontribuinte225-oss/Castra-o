import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import {
  AttendanceNotice as N, exampleVariables, NOTICE_LIMIT, noticeCatalog, noticeError, noticeKeys, renderNotice,
} from "../../../shared/attendance-automation-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigActiveToggle, ConfigSectionHeader, ConfigSelectField } from "../../components/ui";
import type { NoticeKey, SectionProps } from "./attendance-settings-types";

interface Props extends SectionProps {
  editing: NoticeKey | null;
  onEdit: (key: NoticeKey | null) => void;
}

export function NoticeEditor({ settings, save, busy, editing, onEdit }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const definition = noticeCatalog[editing];
  const [draft, setDraft] = useState(settings.messages[editing]);
  const preview = renderNotice(draft.text, exampleVariables);
  const error = noticeError(editing, draft) || (preview.length > NOTICE_LIMIT ? "A prévia ultrapassa o limite de caracteres." : "");
  const active = settings.templates.find((item) => item.use === definition.use);
  const options = [{ value: "", label: "Não enviar fora da janela" }];
  if (active || draft.template) options.push({ value: definition.use, label: active ? `${active.name} · ${active.language}` : "Modelo vinculado indisponível" });

  function insert(variable: string) {
    const area = field.current;
    const token = "{{" + variable + "}}";
    const cursor = area.selectionStart + token.length;
    const text = draft.text.slice(0, area.selectionStart) + token + draft.text.slice(area.selectionEnd);
    setDraft({ ...draft, text });
    area.focus();
    requestAnimationFrame(() => area.setSelectionRange(cursor, cursor));
  }

  async function submit() {
    if (await save({ section: "messages", data: { ...draft, key: editing } })) onEdit(null);
  }

  return (
    <div className="tw:grid tw:gap-4">
      <ConfigSectionHeader title={definition.label}>
        <ConfigActiveToggle disabled={busy} checked={draft.enabled} onChange={(enabled: boolean) => setDraft({ ...draft, enabled })} />
      </ConfigSectionHeader>
      <div className="tw:grid tw:items-start tw:gap-5 tw:md:grid-cols-2">
        <div className="tw:grid tw:min-w-0 tw:gap-3">
          <label className="tw:grid tw:gap-2 tw:text-sm">
            Texto dentro da janela de 24 horas ({draft.text.length}/{NOTICE_LIMIT})
            <textarea ref={field} rows={5} maxLength={NOTICE_LIMIT} disabled={busy} value={draft.text}
              className="tw:w-full tw:rounded-lg tw:border tw:border-card-border tw:bg-card-surface tw:p-3"
              onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
          </label>
          <span className="form-hint">Inserir variável</span>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            {definition.variables.map((name: string) => (
              <Button key={name} variant="outline" disabled={busy} onClick={() => insert(name)}>{"{{" + name + "}}"}</Button>
            ))}
          </div>
          {definition.use && <>
            <ConfigSelectField label="Modelo aprovado fora da janela de 24 horas" options={options} disabled={busy}
              value={draft.template} onChange={(template) => setDraft({ ...draft, template })} />
            <p className="form-hint">Somente o modelo ativo para esta finalidade pode ser usado. Sem autorização ou modelo disponível, o aviso não será enviado.</p>
          </>}
          {editing === N.QUEUE && <p className="form-hint">Ao salvar esta mensagem ativa, a confirmação também será enviada nas entradas sem menu, nas reaberturas e nas transferências para a fila.</p>}
          {editing === N.WELCOME && <p className="form-hint">Com a saudação desativada, o menu mantém apenas a instrução para escolher um serviço.</p>}
        </div>
        <div className="tw:grid tw:min-w-0 tw:gap-2 tw:rounded-xl tw:bg-card-page tw:p-4">
          <strong className="tw:text-sm">Pré-visualização</strong>
          <p className="tw:m-0 tw:whitespace-pre-wrap tw:rounded-xl tw:bg-card-surface tw:p-3 tw:text-sm tw:break-words">{preview}</p>
          <small className="form-hint">Exemplo com dados fictícios</small>
        </div>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button variant="outline" disabled={busy} onClick={() => setDraft({ ...draft, text: definition.text })}>Restaurar texto padrão</Button>
        <Button variant="outline" disabled={busy} onClick={() => onEdit(null)}>Cancelar</Button>
        <Button disabled={busy || !!error} onClick={() => void submit()}>{busy ? "Salvando…" : "Salvar mensagem"}</Button>
      </div>
    </div>
  );
}

export function NoticeSettings(props: Props) {
  const { editing, onEdit, settings, busy, save } = props;
  return (
    <Card className="config-panel wide">
      {editing ? <NoticeEditor key={editing} {...props} /> : <>
        <ConfigSectionHeader title="Mensagens automáticas" />
        <p className="form-hint">Os avisos de inatividade dependem do encerramento automático. Os de ausência seguem o expediente definido em Horários.</p>
        <table className="tw:w-full tw:text-left tw:text-sm">
          <thead><tr><th scope="col">Mensagem</th><th scope="col">Ativar</th><th scope="col">Editar</th></tr></thead>
          <tbody>
            {noticeKeys.map((key) => {
              const { label } = noticeCatalog[key];
              const value = settings.messages[key];
              return (
                <tr key={key} className="tw:border-b tw:border-card-border">
                  <th scope="row" className="tw:py-3 tw:font-medium">{label}</th>
                  <td><input type="checkbox" disabled={busy} aria-label={`Ativar ${label}`} checked={value.enabled}
                    onChange={() => void save({ section: "messages", data: { ...value, key, enabled: !value.enabled } })} /></td>
                  <td><Button variant="icon" aria-label={`Personalizar ${label}`} disabled={busy} onClick={() => onEdit(key)}>
                    <Pencil size={15} aria-hidden />
                  </Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </>}
    </Card>
  );
}
