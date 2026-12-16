import { ArrowDown, ArrowUp, Lock, Pencil, Trash2, TriangleAlert } from "lucide-react";
import { AttendanceMenuFixedOption, ATTENDANCE_MENU_NAME_MAX_LENGTH, isFixedMenuOption } from "../../../shared/attendance-settings-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigField, ConfigSelectField } from "../../components/ui";
import type { AttendanceMenuOption, AttendanceSettingsSector, MenuProcedure } from "./attendance-settings-types";
import type { MenuDraft } from "./use-attendance-menu-settings";

const TRIAGE_VALUE = "";
const rowClassName = "config-list-row tw:flex tw:min-h-[72px] tw:w-full tw:overflow-hidden tw:p-0";

// Where the option sends the person, as the row describes it.
function destinationText(option: AttendanceMenuOption, sectors: AttendanceSettingsSector[], procedures?: MenuProcedure[]) {
  if (procedures && option.adoptionGallery) return "Envia o botão “Acessar adoção” para abrir a galeria pública";
  if (procedures && option.procedureId) {
    const procedure = procedures.find(item => item.id === option.procedureId);
    return procedure ? `Iniciar solicitação • ${procedure.name} • Agenda direta` : "Procedimento indisponível. Opção oculta no WhatsApp.";
  }
  if (procedures && option.id === AttendanceMenuFixedOption.PROCEDURES) return "Abre a lista geral de procedimentos";
  if (option.id === AttendanceMenuFixedOption.PROCEDURES) return "Envia o formulário de solicitação (ou o link do portal)";
  if (!option.sectorId) return "Abre o atendimento na Triagem";
  const sector = sectors.find(({ id }) => id === option.sectorId);
  return sector ? `Abre o atendimento no setor ${sector.name}` : "O setor foi desativado: o atendimento abre na Triagem";
}

// A sector nobody attends leaves the conversations of its option waiting.
function EmptySectorWarning({ sector }: { sector: AttendanceSettingsSector | undefined }) {
  if (!sector || sector.attendants > 0) return null;
  return (
    <small className="tw:flex tw:items-center tw:gap-1 tw:text-xs tw:text-ui-danger">
      <TriangleAlert size={14} aria-hidden="true" className="tw:shrink-0" />
      Ninguém atende no setor {sector.name}. As conversas ficariam paradas.
    </small>
  );
}

function RowIndex({ fixed, number }: { fixed: boolean; number: number }) {
  return (
    <span className="config-list-index">
      {fixed ? <Lock size={16} aria-label="Opção fixa" /> : number}
    </span>
  );
}

interface MenuOptionRowProps {
  procedures?: MenuProcedure[];
  option: AttendanceMenuOption;
  number: number;
  sectors: AttendanceSettingsSector[];
  locked: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onEdit: () => void;
  onMove: (step: number) => void;
  onRemove: () => void;
}

// One option of the menu as it is saved. The fixed options only change their name.
export function MenuOptionRow({ procedures, option, number, sectors, locked, canMoveUp, canMoveDown, onEdit, onMove, onRemove }: MenuOptionRowProps) {
  const fixed = isFixedMenuOption(option.id);
  return (
    <Card className={`${rowClassName} tw:items-center`}>
      <RowIndex fixed={fixed} number={number} />
      <span className="config-list-main">
        <strong>{option.name}{procedures && option.active === false ? " (inativa)" : ""}</strong>
        <span>{destinationText(option, sectors, procedures)}</span>
        <EmptySectorWarning sector={sectors.find(({ id }) => id === option.sectorId)} />
      </span>
      <span className="tw:flex tw:shrink-0 tw:items-center tw:gap-1 tw:pr-3">
        {!fixed && (
          <>
            <Button variant="icon" aria-label={`Subir ${option.name}`} title="Subir" disabled={locked || !canMoveUp} onClick={() => onMove(-1)}>
              <ArrowUp size={16} aria-hidden="true" />
            </Button>
            <Button variant="icon" aria-label={`Descer ${option.name}`} title="Descer" disabled={locked || !canMoveDown} onClick={() => onMove(1)}>
              <ArrowDown size={16} aria-hidden="true" />
            </Button>
          </>
        )}
        <Button variant="icon" aria-label={`Editar ${option.name}`} title="Editar" disabled={locked} onClick={onEdit}>
          <Pencil size={16} aria-hidden="true" />
        </Button>
        {!fixed && (
          <Button variant="iconDanger" aria-label={`Apagar ${option.name}`} title="Apagar" disabled={locked} onClick={onRemove}>
            <Trash2 size={16} aria-hidden="true" />
          </Button>
        )}
      </span>
    </Card>
  );
}

interface MenuDraftRowProps {
  procedures?: MenuProcedure[];
  draft: MenuDraft;
  option: AttendanceMenuOption | null;
  number: number;
  sectors: AttendanceSettingsSector[];
  saving: boolean;
  error: string;
  onChange: (draft: MenuDraft) => void;
  onCancel: () => void;
  onSave: () => void;
}

// The option being written, in its own row: the name and, for the options that are not fixed, where it sends the person.
export function MenuDraftRow({ procedures, draft, option, number, sectors, saving, error, onChange, onCancel, onSave }: MenuDraftRowProps) {
  const fixed = Boolean(option && isFixedMenuOption(option.id));
  const direct = procedures && draft.procedureId != null;
  const gallery = procedures && draft.adoptionGallery;
  const destinations = [{ value: TRIAGE_VALUE, label: "Triagem" }, ...sectors.map(({ id, name }) => ({ value: id, label: name }))];
  return (
    <Card as="form" className={`${rowClassName} tw:items-stretch`} aria-label={option ? `Editar ${option.name}` : "Nova opção"}
      onSubmit={(event) => { event.preventDefault(); onSave(); }}>
      <RowIndex fixed={fixed} number={number} />
      <div className="tw:grid tw:flex-1 tw:gap-3 tw:p-3">
        <div className="tw:grid tw:gap-3 tw:sm:grid-cols-2">
          <ConfigField
            label={`Nome no menu (${draft.name.length}/${ATTENDANCE_MENU_NAME_MAX_LENGTH})`}
            value={draft.name}
            maxLength={ATTENDANCE_MENU_NAME_MAX_LENGTH}
            autoFocus
            disabled={saving}
            onChange={(name: string) => onChange({ ...draft, name })}
          />
          {procedures && option?.id !== AttendanceMenuFixedOption.ATTENDANT && (
            <ConfigSelectField label="Situação" value={draft.active === false ? "off" : "on"} disabled={saving}
              options={[{ value: "on", label: "Ativa" }, { value: "off", label: "Inativa" }]}
              onChange={value => onChange({ ...draft, active: value === "on" })} />
          )}
          {procedures && !fixed && (
            <ConfigSelectField label="Ação" value={gallery ? "gallery" : direct ? "request" : "human"} disabled={saving}
              options={[{ value: "human", label: "Atendimento humano" }, { value: "request", label: "Iniciar solicitação" },
                { value: "gallery", label: "Página de adoção" }]}
              onChange={value => onChange({ ...draft, sectorId: null, procedureId: value === "request" ? "" : undefined, adoptionGallery: value === "gallery" })} />
          )}
          {!fixed && direct && (
            <ConfigSelectField label="Procedimento" value={draft.procedureId} disabled={saving}
              options={[{ value: "", label: "Selecione um procedimento" }, ...procedures.map(({ id, name }) => ({ value: id, label: name }))]}
              onChange={procedureId => onChange({ ...draft, procedureId })} />
          )}
          {!fixed && !direct && !gallery && (
            <ConfigSelectField label="Destino" value={draft.sectorId ?? TRIAGE_VALUE} options={destinations} disabled={saving}
              onChange={(value) => onChange({ ...draft, sectorId: value || null })} />
          )}
        </div>
        <EmptySectorWarning sector={sectors.find(({ id }) => id === draft.sectorId)} />
        {error && <p className="form-error tw:m-0" role="alert">{error}</p>}
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          <Button variant="outline" disabled={saving} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" disabled={saving || !draft.name.trim() || (direct && !draft.procedureId)}>{saving ? "Salvando..." : "Salvar"}</Button>
        </div>
      </div>
    </Card>
  );
}
