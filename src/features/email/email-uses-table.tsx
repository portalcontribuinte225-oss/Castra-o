import { Lock } from "lucide-react";
import type { EmailUseRow } from "./email-integration-types";

interface Props {
  rows: EmailUseRow[];
  // The switches belong to a municipality, so they show only when one is selected.
  municipal: boolean;
  // Every message goes through the account's single template, so the account alone decides whether a message can be turned on.
  integrated: boolean;
  busy: boolean;
  onToggle: (row: EmailUseRow) => void;
}

const LOCK_REASON = "Liga quando a conta de e-mail estiver integrada.";

export function EmailUsesTable({ rows, municipal, integrated, busy, onToggle }: Props) {
  return (
    <div className="whatsapp-grid-wrap">
      <table className="whatsapp-grid">
        <thead>
          <tr>
            <th>Mensagem</th>
            {municipal && <th>Ativo</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const on = row.active && integrated;
            return (
              <tr key={row.key}>
                <td>{row.label}</td>
                {municipal && (
                  <td>
                    <div className="integration-table-actions">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${on ? "Desativar" : "Ativar"} ${row.label}`}
                        className={`whatsapp-switch${on ? " whatsapp-switch--on" : ""}`}
                        disabled={busy || (!on && !integrated)}
                        onClick={() => onToggle(row)}
                      ><span className="whatsapp-switch-knob" /></button>
                      {!integrated && <span role="img" aria-label={LOCK_REASON} title={LOCK_REASON}><Lock size={14} aria-hidden="true" /></span>}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
