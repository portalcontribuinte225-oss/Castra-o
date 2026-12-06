import { SidePanel } from "../../components/side-panel";
import type { EmailIdentitySummary, EmailUseRow } from "./email-integration-types";

interface Props {
  row: EmailUseRow;
  identity: EmailIdentitySummary | null;
  returnFocus: HTMLElement | null;
  onClose: () => void;
}

// The text of one message as the tutor receives it, with example data. The final look (colors, brasão) comes from the EmailJS template.
export function EmailPreviewPanel({ row, identity, returnFocus, onClose }: Props) {
  const { preview } = row;
  return (
    <SidePanel label="Mensagem de e-mail" title={row.label} closeLabel="Fechar mensagem" onClose={onClose} returnFocus={returnFocus}>
      <dl className="tw:m-0 tw:grid tw:gap-1 tw:text-sm">
        {identity && <div className="tw:flex tw:gap-2"><dt className="tw:text-ui-muted">De</dt><dd className="tw:m-0">{identity.senderName}</dd></div>}
        <div className="tw:flex tw:gap-2"><dt className="tw:text-ui-muted">Assunto</dt><dd className="tw:m-0">{preview.subject}</dd></div>
      </dl>
      <article className="tw:grid tw:gap-3 tw:rounded-lg tw:border tw:border-solid tw:border-card-border tw:p-4 tw:text-sm tw:text-ui-text" aria-label="Texto da mensagem">
        <h4 className="tw:m-0 tw:text-base tw:font-semibold tw:text-ui-ink">{preview.title}</h4>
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
      <p className="tw:m-0 tw:text-xs tw:text-ui-muted">Valores de exemplo.</p>
    </SidePanel>
  );
}
