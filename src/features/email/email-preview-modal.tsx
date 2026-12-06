import { Button } from "../../components/button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { ModalHeader } from "../../components/ui";
import type { EmailIdentitySummary, EmailUseRow } from "./email-integration-types";

interface Props {
  row: EmailUseRow;
  identity: EmailIdentitySummary | null;
  returnFocus: HTMLElement | null;
  onClose: () => void;
}

// The text of one message as the tutor receives it, with example data. The final look (colors, brasão) comes from the EmailJS template.
export function EmailPreviewModal({ row, identity, returnFocus, onClose }: Props) {
  const { preview } = row;
  const sender = identity ? `De: ${identity.senderName} · ` : "";
  return (
    <ConfigDialogBackdrop returnFocus={returnFocus}>
      <div className="config-modal" role="dialog" aria-modal="true" aria-label={`Mensagem: ${row.label}`}>
        <ModalHeader title={row.label} subtitle={`${sender}Assunto: ${preview.subject}`} onClose={onClose} />
        <div className="whatsapp-link-section">
          <span className="whatsapp-section-label">Mensagem</span>
          <article className="whatsapp-link-preview tw:grid tw:gap-3" aria-label="Texto da mensagem">
            <h3 className="tw:m-0 tw:text-base tw:font-semibold tw:text-ui-ink">{preview.title}</h3>
            <p className="tw:m-0">{preview.greeting}</p>
            {preview.paragraphs.map((paragraph) => <p className="tw:m-0" key={paragraph}>{paragraph}</p>)}
            {preview.code && <p className="tw:m-0 tw:rounded-lg tw:bg-ui-accent-soft tw:py-3 tw:text-center tw:font-mono tw:text-xl tw:tracking-[0.3em] tw:text-ui-accent-strong">{preview.code}</p>}
            {preview.details.length > 0 && (
              <dl className="tw:m-0 tw:grid tw:gap-1">
                {preview.details.map(({ label, value }) => (
                  <div className="tw:flex tw:gap-2" key={label}><dt className="tw:min-w-28 tw:text-ui-muted">{label}</dt><dd className="tw:m-0">{value}</dd></div>
                ))}
              </dl>
            )}
            {preview.actionLabel && <span className="tw:justify-self-start tw:rounded-lg tw:bg-[var(--blue)] tw:px-4 tw:py-2 tw:font-semibold tw:text-white">{preview.actionLabel}</span>}
            {identity && (identity.contact || identity.email) && (
              <p className="tw:m-0 tw:border-t tw:border-solid tw:border-card-border tw:pt-3 tw:text-xs tw:text-ui-muted">
                {[identity.contact && `Contato: ${identity.contact}`, identity.email && `E-mail: ${identity.email}`].filter(Boolean).join(" · ")}
              </p>
            )}
          </article>
          <p className="whatsapp-note">Valores de exemplo.</p>
        </div>
        <div className="tw:flex tw:justify-end">
          <Button variant="outline" onClick={onClose}>Fechar</Button>
        </div>
      </div>
    </ConfigDialogBackdrop>
  );
}
