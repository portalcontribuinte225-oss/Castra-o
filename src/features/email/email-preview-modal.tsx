import { EmailImageStatus } from "../../../shared/email-contract.js";
import { api } from "../../api";
import { Button } from "../../components/button";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { ModalHeader } from "../../components/ui";
import type { EmailIdentitySummary, EmailUseRow } from "./email-integration-types";
import "./email-preview.css";

interface Props {
  row: EmailUseRow;
  identity: EmailIdentitySummary | null;
  municipalityId: string;
  returnFocus: HTMLElement | null;
  onClose: () => void;
}

export function EmailPreviewModal({ row, identity, municipalityId, returnFocus, onClose }: Props) {
  const { preview } = row;
  const sender = identity ? `De: ${identity.senderName} · ` : "";
  const identityName = identity
    ? [identity.senderName, identity.departmentName && identity.name].filter(Boolean).join(" · ") : "CastraGestão Animal";
  const brasao = municipalityId && identity && identity.brasao !== EmailImageStatus.MISSING ? api.municipalityImageUrl(municipalityId, "brasao") : "";
  const logo = municipalityId && identity && identity.departmentLogo !== EmailImageStatus.MISSING ? api.municipalityImageUrl(municipalityId, "department-logo") : "";
  return (
    <ConfigDialogBackdrop returnFocus={returnFocus}>
      <div className="config-modal" role="dialog" aria-modal="true" aria-label={`Mensagem: ${row.label}`}>
        <ModalHeader title={row.label} subtitle={`${sender}Assunto: ${preview.subject}`} onClose={onClose} />
        <div className="email-preview-stage">
          <article className="email-preview" aria-label="Prévia do e-mail">
            <header className="email-preview-header">
              <div>{brasao && <img src={brasao} alt="Brasão" />}</div>
              <h3>{preview.title}</h3>
              <div>{logo && <img src={logo} alt="Logo do órgão" />}</div>
            </header>
            <div className="email-preview-content">
              {preview.greeting && <p>{preview.greeting}</p>}
              {preview.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {preview.code && <p className="email-preview-code">{preview.code}</p>}
              {preview.details.length > 0 && (
                <div className="email-preview-details">
                  <strong>Detalhes</strong>
                  <dl>
                    {preview.details.map(({ label, value }) => (
                      <div key={label}><dt>{label}</dt><dd> · {value}</dd></div>
                    ))}
                  </dl>
                </div>
              )}
              {preview.actionLabel && <span className="email-preview-action">{preview.actionLabel}</span>}
            </div>
            <footer className="email-preview-footer">
              <strong>{identityName}</strong>
              {identity?.contact && <p>Contato · {identity.contact}</p>}
              {identity?.email && <p>E-mail · <span>{identity.email}</span></p>}
              <small>Mensagem automática. Não é preciso responder este e-mail.</small>
            </footer>
          </article>
          <p className="email-preview-note">Valores de exemplo.</p>
        </div>
        <div className="tw:flex tw:justify-end">
          <Button variant="outline" onClick={onClose}>Fechar</Button>
        </div>
      </div>
    </ConfigDialogBackdrop>
  );
}
