import { useState } from "react";
import { Eye, Lock } from "lucide-react";
import { Button } from "../../components/button";
import type { EmailIdentitySummary, EmailUseRow } from "./email-integration-types";
import { EmailPreviewModal } from "./email-preview-modal";

interface Props {
  rows: EmailUseRow[];
  municipalityId: string;
  // The switches belong to a municipality, so they show only when one is selected.
  municipal: boolean;
  // Every message goes through the account's single template, so the account alone decides whether a message can be turned on.
  integrated: boolean;
  identity: EmailIdentitySummary | null;
  busy: boolean;
  onToggle: (row: EmailUseRow) => void;
}

const LOCK_REASON = "Liga quando a conta de e-mail estiver integrada.";

export function EmailUsesTable({ rows, municipalityId, municipal, integrated, identity, busy, onToggle }: Props) {
  const [previewing, setPreviewing] = useState<{ row: EmailUseRow; trigger: HTMLElement } | null>(null);
  return (
    <div className="whatsapp-grid-wrap">
      <table className="whatsapp-grid">
        <thead>
          <tr>
            {/* The message takes the width, so the switch and the icons sit in the right corner. */}
            <th className="tw:w-full">Mensagem</th>
            <th>{municipal ? "Ativo" : ""}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const on = row.active && integrated;
            return (
              <tr key={row.key}>
                <td>{row.label}</td>
                <td>
                  <div className="integration-table-actions">
                    {municipal && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${on ? "Desativar" : "Ativar"} ${row.label}`}
                        className={`whatsapp-switch${on ? " whatsapp-switch--on" : ""}`}
                        disabled={busy || (!on && !integrated)}
                        onClick={() => onToggle(row)}
                      ><span className="whatsapp-switch-knob" /></button>
                    )}
                    {municipal && !integrated && <span role="img" aria-label={LOCK_REASON} title={LOCK_REASON}><Lock size={14} aria-hidden="true" /></span>}
                    <Button variant="icon" title="Ver mensagem" aria-label={`Ver mensagem: ${row.label}`} aria-haspopup="dialog"
                      onClick={(event) => setPreviewing({ row, trigger: event.currentTarget })}>
                      <Eye size={15} aria-hidden="true" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {previewing && (
        <EmailPreviewModal row={previewing.row} identity={identity} municipalityId={municipalityId}
          returnFocus={previewing.trigger} onClose={() => setPreviewing(null)} />
      )}
    </div>
  );
}
