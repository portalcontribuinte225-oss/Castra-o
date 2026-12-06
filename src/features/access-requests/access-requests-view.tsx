import { useEffect, useId, useRef, useState } from "react";
import { AccessRequestStatus, AccessRequesterType } from "../../../shared/access-request-contract.js";
import { formatCnpj } from "../../../shared/cnpj-contract.js";
import {
  CheckCircle2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { AnyRecord } from "../../types";
import { formatCpf, formatDateTime } from "../../utils";
import { api, ApiError, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { DataGrid, DataGridRow, DataGridState } from "../../components/data-grid";
import { FiltersToolbar } from "../../components/filters-toolbar";
import { FilterGroup, FiltersDrawer } from "../../components/filters-drawer";
import { GridPagination } from "../../components/grid-pagination";
import { useGridPagination } from "../../components/use-grid-pagination";
import { toggleSelection } from "../../components/scroll-checklist";
import { accessFilterGroups, type AccessFilters } from "./access-request-filters";
import { CloseButton } from "../../components/close-button";
import { useModalFocus } from "../../components/modal-focus";
import { configFieldStyle, configTextareaStyle } from "../../components/ui";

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

export function AccreditationFeedback({ approved, dismiss }: {
  approved: boolean; dismiss: () => void;
}) {
  const title = approved ? "Credenciamento aprovado" : "Credenciamento indeferido";
  return (
    <div className="tw:grid tw:gap-2">
      <div className="form-success-msg tw:flex tw:items-center tw:gap-2.5">
        <CheckCircle2 size={17} aria-hidden="true" className="tw:shrink-0" />
        <strong role="status">{title}</strong>
        <div className="tw:ml-auto"><CloseButton onClick={dismiss} aria-label="Dispensar resultado do credenciamento" /></div>
      </div>
    </div>
  );
}

export function useAccreditationReview(reviewAccessRequest, onOpenAccreditedUser?: (item: AnyRecord) => void) {
  const [reviewing, setReviewing] = useState<AnyRecord | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [feedback, setFeedback] = useState<{ approved: boolean } | null>(null);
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
      });
      const approved = updated.status === AccessRequestStatus.APPROVED;
      setFeedback({ approved });
      setReviewing(null);
    } catch (error) {
      setReviewError((error instanceof Error && error.message) || "Não foi possível revisar o credenciamento.");
      if (error instanceof ApiError && error.status === 409) {
        try { setReviewing(await api.getAccessRequest(reviewing.id, reviewing.municipalityId)); }
        catch { /* Keep the review error and the original row available. */ }
      }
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
      onClose={() => setReviewing(null)} onOpenAccreditedUser={onOpenAccreditedUser} />,
  };
}

export function AccessRequestsGrid({ items, openReview }: { items: AnyRecord[]; openReview: (item: AnyRecord, row: HTMLTableRowElement) => void }) {
  return <DataGrid label="Credenciamentos" stickyHeader columns={["Protocolo", "Organização/Nome", "Tipo", "E-mail", "Telefone", "Setor", "Data", "Status"]}><tbody>
    {items.map((item) => {
      const name = item.organizationName || item.responsibleName || "Solicitante";
      return <DataGridRow key={item.id} label={`Abrir credenciamento de ${name}`} onOpen={(row) => openReview(item, row)}>
        <td>#{item.protocol}</td><td>{name}</td><td>{item.requesterLabel || "—"}</td><td>{item.email || "—"}</td><td>{item.phone || "—"}</td>
        <td>{item.assignedSector || "—"}</td><td>{formatDateTime(item.createdAt) || "—"}</td>
        <td><span className={`tc-result-badge tc-result-badge--${statusTone(item.status)}`}>{accessStatusLabel(item.status)}</span></td>
      </DataGridRow>;
    })}
  </tbody></DataGrid>;
}

export function AccessRequestsView({ reviewAccessRequest, onOpenAccreditedUser, globalSearch = "", selectedMunicipalityId = "" }: AnyRecord) {
  const [filters, setFilters] = useState<AccessFilters>({ status: [AccessRequestStatus.PENDING], type: [], sector: [] });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const paging = useGridPagination("accreditations", JSON.stringify([selectedMunicipalityId, globalSearch, filters]));
  const { page, pageSize } = paging;
  const searchKey = JSON.stringify([selectedMunicipalityId, globalSearch, filters, page, pageSize, attempt]);
  const [result, setResult] = useState<{ key: string; data?: Awaited<ReturnType<typeof api.pageAccessRequests>>; error?: string }>();
  const current = result?.key === searchKey ? result : undefined;
  const { data, error } = current || {};
  const items = data?.items || [];
  const groups = accessFilterGroups(data?.counts || [], filters);
  const retry = () => setAttempt((value) => value + 1);
  const { openReview, reviewFeedback, reviewModal } = useAccreditationReview(async (id, decision) => {
    try { return await reviewAccessRequest(id, decision); }
    finally { retry(); }
  }, onOpenAccreditedUser);
  const activeCount = Object.values(filters).flat().length;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api.pageAccessRequests({ municipalityId: selectedMunicipalityId, search: globalSearch, filters, page, pageSize }, controller.signal)
        .then((data) => { if (!controller.signal.aborted) setResult({ key: searchKey, data }); })
        .catch((failure) => { if (!controller.signal.aborted) setResult({ key: searchKey, error: apiErrorMessage(failure, "Não foi possível carregar os credenciamentos.") }); });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [selectedMunicipalityId, globalSearch, filters, page, pageSize, searchKey]);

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
    {!current || error || !items.length
      ? <DataGridState loading={!current} error={error} retry={retry} />
      : <AccessRequestsGrid items={items} openReview={openReview} />}
    <GridPagination {...paging} page={data?.page ?? page} total={data?.total ?? 0} busy={!current || Boolean(error)} />
    {reviewModal}
  </section>;
}

export function CrReviewModal({ item, note, onNoteChange, deciding, error, returnFocus, onApprove, onReject, onClose, onOpenAccreditedUser }: AnyRecord) {
  const overlay = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(overlay, true, returnFocus);
  const name = item.organizationName || item.responsibleName || "Solicitante";
  const tone = statusTone(item.status || AccessRequestStatus.PENDING);
  const pending = item.status === AccessRequestStatus.PENDING;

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
                <div className="ccm-readonly-value">{item.assignedSector || "Sem setor"}</div>
              </div>
            </div>
          </div>

          {pending ? <div className="ccm-section">
            <p className="ccm-section-title">Parecer</p>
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
                maxLength={4000}
              />
            </label>
          </div> : <div className="ccm-section">
            <p className="ccm-section-title">Decisão</p>
            <dl className="modal-form-grid">
              <div><dt>Parecer</dt><dd className="tw:m-0 tw:whitespace-pre-wrap">{item.reviewNote || "—"}</dd></div>
              <div><dt>Analisado por</dt><dd className="tw:m-0">{item.reviewerName || "—"}</dd></div>
              <div><dt>Data e hora</dt><dd className="tw:m-0">{formatDateTime(item.reviewedAt) || "—"}</dd></div>
              {item.createdUserId && <div><dt>Usuário criado</dt>
                <dd className="tw:m-0">{item.createdUserName || item.responsibleName} · {item.createdUserEmail || item.email}</dd>
                {onOpenAccreditedUser && <Button variant="outline" onClick={() => onOpenAccreditedUser(item)}>Abrir ficha do usuário</Button>}
              </div>}
            </dl>
          </div>}
          {error && <p role="alert" className="tw:m-0 tw:text-sm tw:text-ui-danger">{error}</p>}
        </div>

        {pending && <footer className="ccm-footer">
          <Button variant="danger" onClick={onReject} disabled={deciding || !note?.trim()}>
            <XCircle size={15} aria-hidden="true" /> Indeferir
          </Button>
          <Button variant="custom" className="tw:border-[color:var(--action-primary-border)] tw:bg-[var(--action-primary)] tw:font-semibold tw:text-[color:var(--action-primary-ink)] tw:enabled:hover:bg-[var(--action-primary-hover)]" onClick={onApprove} disabled={deciding}>
            <ShieldCheck size={15} aria-hidden="true" />
            {deciding ? "Processando..." : "Deferir"}
          </Button>
        </footer>}
      </Card>
    </div>
  );
}
