import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AccessRequestStatus, AccessRequesterType, accessRequestStatusOf } from "../../../shared/access-request-contract.js";
import { formatCnpj } from "../../../shared/cnpj-contract.js";
import {
  CheckCircle2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AnyRecord } from "../../types";
import { initialTeams } from "../../domain";
import { formatCpf, normalizeText } from "../../utils";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { useModalFocus } from "../../components/modal-focus";
import { configFieldStyle, configTextareaStyle } from "../../components/ui";
import { buildActionNotice } from "../notifications/notification-results";

export function accessStatusLabel(status = "") {
  return (
    { [AccessRequestStatus.PENDING]: "Pendente", [AccessRequestStatus.APPROVED]: "Aprovado", [AccessRequestStatus.REJECTED]: "Indeferido" }[accessRequestStatusOf(status)] ||
    status ||
    "Pendente"
  );
}

// The address in one line: street and number, neighborhood, city / UF and CEP, leaving out what was not given.
function addressLine(item: AnyRecord) {
  const street = [item.address, item.addressNumber].filter(Boolean).join(", ");
  const place = [item.city, item.state].filter(Boolean).join(" / ");
  return [street, item.neighborhood, place, item.cep && `CEP ${item.cep}`].filter(Boolean).join(" · ") || "-";
}

function statusTone(status: string) {
  if (status === AccessRequestStatus.APPROVED) return "success";
  if (accessRequestStatusOf(status) === AccessRequestStatus.REJECTED) return "canceled";
  return "pending";
}

const FILTERS = [
  { id: AccessRequestStatus.PENDING, label: "Pendentes" },
  { id: AccessRequestStatus.APPROVED, label: "Aprovados" },
  { id: AccessRequestStatus.REJECTED, label: "Indeferidos" },
  { id: "TODOS", label: "Todos" },
];

export function AccreditationFeedback({ approved, temporaryPassword, detail, dismiss }: {
  approved: boolean; temporaryPassword?: string; detail?: string; dismiss: () => void;
}) {
  const title = approved ? "Credenciamento aprovado" : "Credenciamento indeferido";
  return (
    <div className="tw:grid tw:gap-2">
      <div className="form-success-msg tw:flex tw:items-center tw:gap-2.5">
        <CheckCircle2 size={17} aria-hidden="true" className="tw:shrink-0" />
        <strong role="status">{title}</strong>
        <div className="tw:ml-auto"><CloseButton onClick={dismiss} aria-label="Dispensar resultado do credenciamento" /></div>
      </div>
      {detail && <p className="tw:m-0 tw:text-sm" role="status">{detail}</p>}
      {approved && temporaryPassword && <Card className="tw:grid tw:gap-1 tw:px-4 tw:py-3">
        <strong>Senha inicial</strong>
        <p className="tw:m-0 tw:text-sm tw:text-ui-muted">Anote a senha exibida nesta etapa.</p>
        <code className="tw:break-all">{temporaryPassword}</code>
      </Card>}
    </div>
  );
}

export function AccessRequestsView({
  accessRequests = [],
  reviewAccessRequest,
  teams = initialTeams,
}: AnyRecord) {
  const [filter, setFilter] = useState<string>(AccessRequestStatus.PENDING);
  const [reviewing, setReviewing] = useState<AnyRecord | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [feedback, setFeedback] = useState<{ approved: boolean; temporaryPassword?: string; detail?: string } | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [deciding, setDeciding] = useState(false);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const activeFilter = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!reviewing && feedback && !reviewTrigger.current?.isConnected) {
      activeFilter.current?.focus();
    }
  }, [feedback, reviewing]);

  const pendingCount = accessRequests.filter((item: AnyRecord) => item.status === AccessRequestStatus.PENDING).length;
  const approvedCount = accessRequests.filter((item: AnyRecord) => item.status === AccessRequestStatus.APPROVED).length;
  const rejectedCount = accessRequests.filter((item: AnyRecord) => accessRequestStatusOf(item.status) === AccessRequestStatus.REJECTED).length;

  const filtered = useMemo(() => {
    if (filter === "TODOS") return accessRequests as AnyRecord[];
    return (accessRequests as AnyRecord[]).filter((item) => accessRequestStatusOf(item.status) === filter);
  }, [accessRequests, filter]);

  async function decide(decision: string) {
    if (!reviewing || deciding) return;
    setDeciding(true);
    setFeedback(null);
    setReviewError("");
    try {
      const updated = await reviewAccessRequest?.(reviewing.id, {
        status: decision,
        review_note: reviewNote,
        ...(decision === AccessRequestStatus.REJECTED && { notice_reason: reviewNote }),
      });
      if (!updated) throw new Error("Não foi possível revisar o credenciamento.");
      const approved = (updated.accessRequest?.status || updated.status) === AccessRequestStatus.APPROVED;
      const detail = buildActionNotice("", updated).detail;
      setFeedback({ approved, temporaryPassword: approved ? updated.credential?.temporaryPassword : undefined, detail });
      setReviewing(null);
      setReviewNote("");
    } catch (error) {
      setReviewError((error instanceof Error && error.message) || "Não foi possível revisar o credenciamento.");
    } finally {
      setDeciding(false);
    }
  }

  function openReview(item: AnyRecord, trigger: HTMLButtonElement) {
    reviewTrigger.current = trigger;
    setReviewError("");
    setReviewing(item);
    setReviewNote(item.reviewNote || "");
  }

  const emptyCopy: Record<string, { title: string; text: string }> = {
    [AccessRequestStatus.PENDING]: { title: "Nenhuma solicitação pendente", text: "As solicitações enviadas pela home aparecerão aqui para análise." },
    [AccessRequestStatus.APPROVED]: { title: "Nenhum credenciamento aprovado", text: "As solicitações enviadas pela home aparecerão aqui para análise." },
    [AccessRequestStatus.REJECTED]: { title: "Nenhum credenciamento indeferido", text: "As solicitações enviadas pela home aparecerão aqui para análise." },
    TODOS: { title: "Nenhuma solicitação encontrada", text: "As solicitações enviadas pela home aparecerão aqui para análise." },
  };

  return (
    <section className="tw:grid tw:min-w-0 tw:gap-3.5">
      {feedback && <AccreditationFeedback {...feedback} dismiss={() => setFeedback(null)} />}

        <div className="tw:flex tw:flex-wrap tw:gap-2" role="group" aria-label="Filtros de credenciamento">
            {FILTERS.map((item) => {
              const count =
                item.id === AccessRequestStatus.PENDING ? pendingCount :
                item.id === AccessRequestStatus.APPROVED ? approvedCount :
                item.id === AccessRequestStatus.REJECTED ? rejectedCount :
                accessRequests.length;
              return (
                <Button
                  key={item.id}
                  ref={filter === item.id ? activeFilter : undefined}
                  variant="custom"
                  aria-pressed={filter === item.id}
                  className="tw:border-card-border tw:bg-card-surface tw:font-medium tw:text-ui-text tw:hover:bg-card-page tw:aria-pressed:border-ui-accent tw:aria-pressed:bg-ui-accent-soft tw:aria-pressed:text-ui-accent-strong"
                  onClick={() => { setFeedback(null); setFilter(item.id); }}
                >
                  {item.label}
                  <span className="tw:rounded-full tw:bg-card-page tw:px-2 tw:py-0.5 tw:text-xs tw:tabular-nums">{count}</span>
                </Button>
              );
            })}
        </div>

      <div className="tw:grid tw:min-w-0 tw:gap-2.5">
        {filtered.length === 0 && (
          <Card className="tw:grid tw:min-h-[86px] tw:content-center tw:gap-2 tw:px-5 tw:py-4" role="status">
            <strong className="tw:text-base tw:font-semibold tw:text-ui-ink">{emptyCopy[filter]?.title}</strong>
            <p className="tw:m-0 tw:text-sm tw:text-ui-muted">{emptyCopy[filter]?.text}</p>
          </Card>
        )}
        {filtered.map((item) => {
          const sector = (teams.sectors || []).find(
            (s: AnyRecord) => normalizeText(s.name) === normalizeText(item.assignedSector),
          );
          const sectorName = sector?.name || item.assignedSector || "-";
          const tone = statusTone(item.status || AccessRequestStatus.PENDING);
          const name = item.organizationName || item.responsibleName || "Solicitante";
          const details = [
            ["Organização", name],
            ["Tipo", item.requesterLabel || "-"],
            ["E-mail", item.email || "-"],
            ["Telefone", item.phone || "-"],
            ["Endereço", addressLine(item)],
            ["Setor", sectorName],
          ];
          return (
            <Card
              as="button"
              className="tw:grid tw:min-h-[76px] tw:min-w-0 tw:w-full tw:items-center tw:gap-3 tw:px-4 tw:py-3.5 tw:text-left tw:touch-manipulation tw:hover:border-ui-accent tw:hover:bg-card-page tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent tw:min-[480px]:grid-cols-2 tw:min-[1101px]:grid-cols-[2fr_1fr_2fr_1fr_1fr_1.2fr_auto]"
              key={item.id}
              aria-label={`Abrir credenciamento de ${name}`}
              onClick={(event) => openReview(item, event.currentTarget)}
            >
              {details.map(([label, value]) => (
                <span key={label} className="tw:grid tw:min-w-0 tw:gap-1">
                  <span className="tw:text-xs tw:font-medium tw:text-ui-muted">{label}</span>
                  <span className="tw:wrap-anywhere tw:text-sm tw:text-ui-ink">{value}</span>
                </span>
              ))}
              <span className="tw:justify-self-start">
                <span className={`tc-result-badge tc-result-badge--${tone}`}>{accessStatusLabel(item.status)}</span>
              </span>
            </Card>
          );
        })}
      </div>

      {reviewing && (
        <CrReviewModal
          item={reviewing}
          note={reviewNote}
          onNoteChange={setReviewNote}
          deciding={deciding}
          error={reviewError}
          returnFocus={reviewTrigger.current}
          onApprove={() => decide(AccessRequestStatus.APPROVED)}
          onReject={() => decide(AccessRequestStatus.REJECTED)}
          onClose={() => setReviewing(null)}
          teams={teams}
        />
      )}
    </section>
  );
}

export function CrReviewModal({ item, note, onNoteChange, deciding, error, returnFocus, onApprove, onReject, onClose, teams }: AnyRecord) {
  const overlay = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(overlay, true, returnFocus);
  const name = item.organizationName || item.responsibleName || "Solicitante";
  const tone = statusTone(item.status || AccessRequestStatus.PENDING);
  const sector = (teams?.sectors || []).find(
    (s: AnyRecord) => normalizeText(s.name) === normalizeText(item.assignedSector),
  );
  const sectorName = sector?.name || item.assignedSector || "Sem setor";

  return (
    <div className="modal-backdrop" data-managed-dialog="" ref={overlay}>
      <Card className="ccm-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="ccm-header">
          <div className="ccm-header-identity">
            <div className="ccm-header-identity-text">
              <span className="ccm-eyebrow">{item.requesterLabel || "Credenciamento"}</span>
              <h2 className="ccm-headline" id={titleId}>{name}</h2>
            </div>
            <div className="ccm-header-actions">
              <span className={`tc-result-badge tc-result-badge--${tone}`}>{accessStatusLabel(item.status)}</span>
              <CloseButton disabled={deciding} onClick={onClose} />
            </div>
          </div>
        </header>

        <div className="ccm-body">
          <div className="ccm-section">
            <p className="ccm-section-title">Dados enviados</p>
            <div className="modal-form-grid">
              <div className="field ccm-readonly-field">
                <span>Tipo</span>
                <div className="ccm-readonly-value">{item.requesterLabel || "-"}</div>
              </div>
              {item.requesterType === AccessRequesterType.ONG && <>
                <div className="field ccm-readonly-field">
                  <span>Organização</span>
                  <div className="ccm-readonly-value">{item.organizationName || "-"}</div>
                </div>
                <div className="field ccm-readonly-field">
                  <span>CNPJ da organização</span>
                  <div className="ccm-readonly-value">{formatCnpj(item.organizationCnpj || "") || "-"}</div>
                </div>
              </>}
              <div className="field ccm-readonly-field">
                <span>Responsável</span>
                <div className="ccm-readonly-value">{item.responsibleName || "-"}</div>
              </div>
              <div className="field ccm-readonly-field">
                <span>CPF do responsável</span>
                <div className="ccm-readonly-value">{formatCpf(item.responsibleCpf || "") || "-"}</div>
              </div>
              <div className="field ccm-readonly-field">
                <span>E-mail</span>
                <div className="ccm-readonly-value">{item.email || "-"}</div>
              </div>
              <div className="field ccm-readonly-field">
                <span>Telefone</span>
                <div className="ccm-readonly-value">{item.phone || "-"}</div>
              </div>
              <div className="field ccm-readonly-field">
                <span>Endereço</span>
                <div className="ccm-readonly-value">{addressLine(item)}</div>
              </div>
              <div className="field ccm-readonly-field">
                <span>Setor</span>
                <div className="ccm-readonly-value">{sectorName}</div>
              </div>
              {item.intendedUse && (
                <div className="field ccm-readonly-field ccm-readonly-field--wide">
                  <span>Finalidade</span>
                  <div className="ccm-readonly-value">{item.intendedUse}</div>
                </div>
              )}
            </div>
          </div>

          <div className="ccm-section">
            <p className="ccm-section-title">Parecer</p>
            {item.reviewNote && (
              <div className="ccm-prior-note">
                <span>Parecer anterior</span>
                <p>{item.reviewNote}</p>
              </div>
            )}
            <label className={configFieldStyle}>
              <span>Observação / parecer técnico</span>
              <textarea
                className={`${configTextareaStyle} tw:resize-y`}
                data-ui-input=""
                value={note}
                disabled={deciding}
                onChange={(e) => onNoteChange(e.target.value)}
                placeholder="Informe o parecer ou o motivo do indeferimento."
                rows={4}
              />
            </label>
            <p className="tw:m-0 tw:text-sm tw:text-ui-muted">Ao indeferir, informe o motivo que o solicitante pode receber por e-mail.</p>
            {error && <p role="alert" className="tw:m-0 tw:text-sm tw:text-ui-danger">{error}</p>}
          </div>
        </div>

        <footer className="ccm-footer">
          <Button variant="danger" onClick={onReject} disabled={deciding}>
            <XCircle size={15} aria-hidden="true" /> Indeferir
          </Button>
          <Button variant="custom" className="tw:border-[color:var(--action-primary-border)] tw:bg-[var(--action-primary)] tw:font-semibold tw:text-[color:var(--action-primary-ink)] tw:enabled:hover:bg-[var(--action-primary-hover)]" onClick={onApprove} disabled={deciding}>
            <ShieldCheck size={15} aria-hidden="true" />
            {deciding ? "Processando..." : "Aprovar e criar usuário"}
          </Button>
        </footer>
      </Card>
    </div>
  );
}
