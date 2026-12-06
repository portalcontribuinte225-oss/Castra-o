import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

enum Section { DOCUMENTS, RECEPTION }

export function TriageReception({ documentsPending, documentStatus, receptionStatus, openReception, awaitingConfirmation, documents, reception }: {
  documentsPending: boolean; documentStatus: string; receptionStatus: string; openReception: boolean; awaitingConfirmation: boolean;
  documents: ReactNode; reception: ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const documentTrigger = useRef<HTMLButtonElement>(null);
  const receptionTrigger = useRef<HTMLButtonElement>(null);
  const preferred = documentsPending ? Section.DOCUMENTS : Section.RECEPTION;
  const [override, setOverride] = useState<{ preferred: Section; selected: Section | null } | undefined>(
    () => openReception ? { preferred, selected: Section.RECEPTION } : undefined,
  );
  const selected = override?.preferred === preferred ? override.selected : preferred;
  const previous = useRef({ preferred, awaitingConfirmation });

  useEffect(() => {
    const stageChanged = previous.current.preferred !== preferred;
    const progressed = stageChanged || previous.current.awaitingConfirmation !== awaitingConfirmation;
    previous.current = { preferred, awaitingConfirmation };
    if (stageChanged) setOverride(undefined);
    if (!progressed) return;
    const active = document.activeElement;
    if (active === document.body || (active?.closest("[hidden]") && root.current?.contains(active))) {
      (selected === Section.DOCUMENTS ? documentTrigger : receptionTrigger).current?.focus();
    }
  }, [preferred, selected, awaitingConfirmation]);

  return <div ref={root} className="prm-triage">
    {[
      { section: Section.DOCUMENTS, key: "documents", title: "Análise de documentos", status: documentStatus, trigger: documentTrigger, content: documents },
      { section: Section.RECEPTION, key: "reception", title: "Recepção", status: receptionStatus, trigger: receptionTrigger, content: reception },
    ].map(({ section, key, title, status, trigger, content }) => {
      const expanded = section === selected;
      const header = `${id}-${key}`;
      return <section className="prm-triage-section" key={section}>
        <h2>
          <button type="button" className="prm-triage-trigger" ref={trigger} id={header} aria-expanded={expanded} aria-controls={`${header}-panel`}
            onClick={() => setOverride({ preferred, selected: expanded ? null : section })}>
            <span>{title}{status && <small>{status}</small>}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        </h2>
        <div className="prm-triage-content" id={`${header}-panel`} role="region" aria-labelledby={header} hidden={!expanded}>{content}</div>
      </section>;
    })}
  </div>;
}
