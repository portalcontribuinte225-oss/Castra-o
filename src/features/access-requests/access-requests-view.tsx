import { useId, useRef, useState } from "react";
import { AccessRequestStatus, AccessRequesterType } from "../../../shared/access-request-contract.js";
import { formatCnpj } from "../../../shared/cnpj-contract.js";
import {
  CheckCircle2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AnyRecord } from "../../types";
import { initialTeams } from "../../domain";
import { formatCpf, formatDateTime, normalizeText } from "../../utils";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { DataGrid, DataGridRow, DataGridState } from "../../components/data-grid";
import { FiltersToolbar } from "../../components/filters-toolbar";
import { FilterGroup, FiltersDrawer } from "../../components/filters-drawer";
import { GridPagination } from "../../components/grid-pagination";
import { lastGridPage, localGridPage, useGridPagination } from "../../components/use-grid-pagination";
import { toggleSelection } from "../../components/scroll-checklist";
import { filterAccessRequests, matchesAccessRequestSearch, type AccessFilters } from "./access-request-filters";
import { CloseButton } from "../../components/close-button";
import { useModalFocus } from "../../components/modal-focus";
import { configFieldStyle, configTextareaStyle } from "../../components/ui";
import { buildActionNotice } from "../notifications/notification-results";

const statusLabels: Record<string, string> = {
  [AccessRequestStatus.PENDING]: "Pendente",
  [AccessRequestStatus.APPROVED]: "Aprovado",
  [AccessRequestStatus.REJECTED]: "Indeferido",
};

function accessStatusLabel(status = "") {
  return statusLabels[status] || status || statusLabels[AccessRequestStatus.PENDING];
}

// The address in one line: street and number, neighborhood, city / UF and CEP, leaving out what was not given.
function addressLine(item: AnyRecord) {
  const street = [item.address, item.addressNumber].filter(Boolean).join(", ");
  const place = [item.city, item.state].filter(Boolean).join(" / ");
  return [street, item.neighborhood, place, item.cep && `CEP ${item.cep}`].filter(Boolean).join(" · ") || "-";
}

function statusTone(status: string) {
  if (status === AccessRequestStatus.APPROVED) return "success";
  if (status === AccessRequestStatus.REJECTED) return "canceled";
  return "pending";
}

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

export function useAccreditationReview(reviewAccessRequest, teams) {
  const [reviewing, setReviewing] = useState<AnyRecord | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [feedback, setFeedback] = useState<{ approved: boolean; temporaryPassword?: string; detail?: string } | null>(null);
  const [reviewError, setReviewError] = useState("");
  const [deciding, setDeciding] = useState(false);
  const reviewTrigger = useRef<HTMLTableRowElement>(null);

  async function decide(decision: string) {
    if (!reviewing || deciding) return;
    setDeciding(true);
    setFeedback(null);
    setReviewError("");
    try {
      const updated = await reviewAccessRequest(reviewing.id, {
        status: decision,
        review_note: reviewNote,
        ...(decision === AccessRequestStatus.REJECTED && { notice_reason: reviewNote }),
      });
      const approved = updated.status === AccessRequestStatus.APPROVED;
      setFeedback({ approved, temporaryPassword: approved ? updated.credential?.temporaryPassword : undefined,
        detail: buildActionNotice("", updated).detail });
      setReviewing(null);
    } catch (error) {
      setReviewError((error instanceof Error && error.message) || "Não foi possível revisar o credenciamento.");
    } finally {
      setDeciding(false);
    }
  }

  function openReview(item: AnyRecord, trigger: HTMLTableRowElement) {
    reviewTrigger.current = trigger;
    setFeedback(null);
    setReviewError("");
    setReviewing(item);
    setReviewNote(item.reviewNote || "");
  }

  return {
    openReview,
    reviewFeedback: feedback && <AccreditationFeedback {...feedback} dismiss={() => setFeedback(null)} />,
    reviewModal: reviewing && <CrReviewModal item={reviewing} note={reviewNote} onNoteChange={setReviewNote}
      deciding={deciding} error={reviewError} returnFocus={reviewTrigger.current}
      onApprove={() => decide(AccessRequestStatus.APPROVED)} onReject={() => decide(AccessRequestStatus.REJECTED)}
      onClose={() => setReviewing(null)} teams={teams} />,
  };
}

export function AccessRequestsView({
  accessRequests = [], reviewAccessRequest, teams = initialTeams, globalSearch = "", selectedMunicipalityId = "",
  accessLoading = false, accessError = "", retryAccessRequests,
}: AnyRecord) {
  const [filters, setFilters] = useState<AccessFilters>({ status: [AccessRequestStatus.PENDING], type: [], sector: [] });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { openReview, reviewFeedback, reviewModal } = useAccreditationReview(reviewAccessRequest, teams);
  const searchResults = (accessRequests as AnyRecord[]).filter((item) => matchesAccessRequestSearch(item, globalSearch));
  const { items, groups } = filterAccessRequests(searchResults, filters);
  const paging = useGridPagination("accreditations", JSON.stringify([selectedMunicipalityId, globalSearch, filters]));
  const page = Math.min(paging.page, lastGridPage(items.length, paging.pageSize));
  const activeCount = Object.values(filters).flat().length;

  function toggle(group: keyof AccessFilters, value: string) {
    setFilters((previous) => ({ ...previous, [group]: toggleSelection(previous[group], value) }));
  }

  return <section className="data-grid-page tw:gap-3.5">
    {reviewFeedback}
    <div className="tw:flex tw:justify-end">
      <FiltersToolbar sectionLabel="Credenciamentos" drawerOpen={drawerOpen} onOpenDrawer={() => setDrawerOpen(true)}
        activePillCount={activeCount} onClearFilters={activeCount ? () => setFilters({ status: [], type: [], sector: [] }) : undefined}
        shortcut={{ label: "Pendentes", active: filters.status.includes(AccessRequestStatus.PENDING),
          count: groups[0].counts[AccessRequestStatus.PENDING] || 0, onToggle: () => toggle("status", AccessRequestStatus.PENDING) }} />
    </div>
    {drawerOpen && <FiltersDrawer sectionLabel="Credenciamentos" onClose={() => setDrawerOpen(false)}>
      {groups.map(({ id, title, options, counts }) => <FilterGroup key={id} title={title} selected={filters[id]}
        options={options} counts={counts} onToggle={(value) => toggle(id, value)} />)}
    </FiltersDrawer>}
    {accessLoading || accessError || !items.length
      ? <DataGridState loading={accessLoading} error={accessError} retry={retryAccessRequests} />
      : <DataGrid label="Credenciamentos" stickyHeader columns={["Protocolo", "Organização/Nome", "Tipo", "E-mail", "Telefone", "Setor", "Data", "Status"]}><tbody>
        {localGridPage(items, page, paging.pageSize).map((item) => {
          const name = item.organizationName || item.responsibleName || "Solicitante";
          return <DataGridRow key={item.id} label={`Abrir credenciamento de ${name}`} onOpen={(row) => openReview(item, row)}>
            <td>#{item.protocol}</td><td>{name}</td><td>{item.requesterLabel || "—"}</td><td>{item.email || "—"}</td><td>{item.phone || "—"}</td>
            <td>{item.assignedSector || "—"}</td><td>{formatDateTime(item.createdAt) || "—"}</td>
            <td><span className={`tc-result-badge tc-result-badge--${statusTone(item.status)}`}>{accessStatusLabel(item.status)}</span></td>
          </DataGridRow>;
        })}
      </tbody></DataGrid>}
    <GridPagination {...paging} page={page} total={items.length} busy={accessLoading || Boolean(accessError)} />
    {reviewModal}
  </section>;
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
                <span>Protocolo</span>
                <div className="ccm-readonly-value">#{item.protocol}</div>
              </div>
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
