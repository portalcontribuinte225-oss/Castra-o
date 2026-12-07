import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "../../components/button";
import { WORKSPACE_PERMISSION_TREE, WorkspaceAction, hasWorkspaceAction } from "../../../shared/config-permission-contract.js";
import { ATTENDANCE_PERMISSION_FIELD, AttendancePermission } from "../../../shared/whatsapp-attendance-contract.js";

interface PermissionNode {
  id: string;
  label: string;
  field?: string;
  children?: PermissionNode[];
}

interface WorkspacePermissionTreeProps {
  group: Record<string, unknown>;
  onToggle: (field: string, id: string) => void;
  disabled?: boolean;
}

function PermissionRow({ node, group, onToggle, disabled = false }: WorkspacePermissionTreeProps & { node: PermissionNode }) {
  const [open, setOpen] = useState(false);
  const { id, label, field, children } = node;
  const value = field ? group[field] : undefined;
  const checked = Array.isArray(value) && value.includes(id);
  const showsChildren = Boolean(children?.length);
  const childDisabled = disabled || Boolean(field && !checked);
  const missingProcedureGrant = id === WorkspaceAction.QUICK_ATTENDANCE && !hasWorkspaceAction(group, WorkspaceAction.REGISTER_PROCEDURES);
  const requiresViewingOthers = id === AttendancePermission.MANAGE_OTHERS && field === ATTENDANCE_PERMISSION_FIELD;
  const mayViewOthers = Array.isArray(value) && value.includes(AttendancePermission.VIEW_OTHERS);

  return (
    <li className="workspace-permission-node">
      <div className="workspace-permission-row">
        {field ? (
          <label title={missingProcedureGrant ? "Ative Registrar procedimentos para habilitar Atendimento rápido." : undefined}>
            <input type="checkbox" data-ui-input="" checked={checked}
              disabled={disabled || missingProcedureGrant || (requiresViewingOthers && !mayViewOthers)} onChange={() => onToggle(field, id)} />
            <span>{label}</span>
          </label>
        ) : <span>{label}</span>}
        {showsChildren && field && (
          <Button variant="icon" aria-expanded={open} aria-label={`${open ? "Recolher" : "Expandir"} ${label}`} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
          </Button>
        )}
      </div>
      {showsChildren && (!field || open) && (
        <ul className="workspace-permission-children">
          {children?.map((child) => <PermissionRow key={child.id} node={child} group={group} onToggle={onToggle} disabled={childDisabled} />)}
        </ul>
      )}
    </li>
  );
}

export function WorkspacePermissionTree({ group, onToggle, disabled }: WorkspacePermissionTreeProps) {
  return (
    <section aria-label="Permissões do grupo" className="workspace-permission-catalog">
      <h3>Geral</h3>
      <ul className="workspace-permission-list">
        {WORKSPACE_PERMISSION_TREE.map((node) => <PermissionRow key={node.id} node={node} group={group} onToggle={onToggle} disabled={disabled} />)}
      </ul>
    </section>
  );
}
