import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { ProcedureAction, ProcedureStatus, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { DataGrid } from "../../components/data-grid";
import { ConfigDialogBackdrop } from "../../components/config-dialog";
import { EmptyState, ModalHeader } from "../../components/ui";
import type { AnyRecord } from "../../types";
import { downloadProcessFile } from "../process-modal/process-document-preview";
import type { ProcedureOperation, ProcessActionResult } from "../process-modal/process-types";
import { initialQuickDraft, quickRows, quickVisit } from "./quick-attendance-model";
import type { QuickDraft, QuickOptions, QuickRow, QuickVisit } from "./quick-attendance-model";
import { PROCEDURE_DATA_COLUMNS, QuickAttendanceRow } from "./quick-attendance-row";
import { createAttendancePrescriptionPdf, draftAttendancePrescription, savedAttendancePrescriptions } from "./quick-attendance-prescription";
import type { AttendancePrescription } from "./quick-attendance-prescription";
import "./quick-attendance.css";

interface Props {
  municipalityId: string;
  requests: AnyRecord[];
  receiptRequests: AnyRecord[];
  requestTypes: AnyRecord[];
  today: string;
  municipality: AnyRecord | null;
  canIssuePrescription: boolean;
  onOpen: (request: AnyRecord) => void;
  onRefresh: () => Promise<unknown>;
  onSave: (request: AnyRecord, operation: ProcedureOperation, title: string) => Promise<ProcessActionResult>;
}

type ReadyVisit = { row: QuickRow; visit: QuickVisit };
type RegisteredBatch = { dates: string[]; entries: ReadyVisit[] };

export function QuickAttendance({ municipalityId, requests, receiptRequests, requestTypes, today, municipality, canIssuePrescription, onOpen, onRefresh, onSave }: Props) {
  const [options, setOptions] = useState<QuickOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, QuickDraft>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState("");
  const [lastBatch, setLastBatch] = useState<RegisteredBatch | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [prescriptionError, setPrescriptionError] = useState("");
  const requestRef = useRef<AbortController>();

  const load = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoadError("");
    try {
      const data = await api.getQuickAttendanceOptions(municipalityId, controller.signal);
      if (!controller.signal.aborted) {
        setOptions(data);
        setSelected([]);
      }
    } catch (error) {
      if (!controller.signal.aborted) setLoadError(apiErrorMessage(error, "Não foi possível carregar o atendimento rápido."));
    }
  }, [municipalityId]);

  useEffect(() => {
    void load();
    return () => requestRef.current?.abort();
  }, [load]);

  useEffect(() => {
    setSelected([]);
    setConfirming(false);
  }, [today]);

  const rows = useMemo(() => quickRows(requests, requestTypes, today), [requests, requestTypes, today]);
  const ready = options ? rows.flatMap((row): ReadyVisit[] => {
    const visit = quickVisit(row, drafts[row.key] || initialQuickDraft(row), options);
    return visit ? [{ row, visit }] : [];
  }) : [];
  const batch = ready.filter(({ row }) => selected.includes(row.key));
  const allReadySelected = ready.length > 0 && batch.length === ready.length;
  const receiptDate = scheduleLocalDate();
  const canDownloadBatch = canIssuePrescription && (lastBatch || receiptRequests.some((request) =>
    resolveRequestProcedures(request, requestTypes).some(({ procedures }) => procedures.some((procedure) =>
      procedure.status === ProcedureStatus.DONE && scheduleDate(procedure.schedule?.date) === receiptDate))));

  async function issuePrescriptions(loadPrescriptions: () => AttendancePrescription[] | Promise<AttendancePrescription[]>, confirmed: boolean) {
    setIssuing(true);
    setPrescriptionError("");
    try {
      const prescriptions = await loadPrescriptions();
      if (!prescriptions.length) {
        setPrescriptionError("Nenhum atendimento registrado para emitir receita.");
        return;
      }
      const pdf = await createAttendancePrescriptionPdf(prescriptions, municipality, confirmed);
      downloadProcessFile(pdf.dataUrl, pdf.fileName);
    } catch (error) {
      setPrescriptionError(apiErrorMessage(error, "Não foi possível emitir a receita."));
    } finally {
      setIssuing(false);
    }
  }

  function issueBatch() {
    void issuePrescriptions(async () => {
      const dates = lastBatch?.dates ?? [receiptDate];
      const visits = (await Promise.all(dates.map((date) => api.getAttendancePrescriptionVisits(municipalityId, date)))).flat();
      if (!lastBatch) return savedAttendancePrescriptions(receiptRequests, requestTypes, visits);
      const selectedVisits = visits.filter((record) => lastBatch.entries.some(({ row, visit }) => {
        const animalId = row.animal.id || (row.animalIndex === 0 ? row.request.animal_id : "");
        return record.requestId === row.request.id && record.animalId === animalId
          && visit.requestTypeIds.every((id) => record.requestTypeIds.includes(id));
      }));
      return savedAttendancePrescriptions(lastBatch.entries.map(({ row }) => row.request), requestTypes, selectedVisits);
    }, true);
  }

  async function refresh() {
    setRefreshing(true);
    try {
      await Promise.all([load(), onRefresh()]);
    } catch (error) {
      setMessage(apiErrorMessage(error, "Não foi possível atualizar as solicitações."));
    } finally {
      setRefreshing(false);
    }
  }

  function change(row: QuickRow, draft: QuickDraft) {
    setDrafts((current) => ({ ...current, [row.key]: draft }));
    setSelected((current) => current.filter((key) => key !== row.key));
    setErrors((current) => ({ ...current, [row.key]: "" }));
  }

  async function finalize() {
    if (busy || !batch.length) return;
    setConfirming(false);
    setBusy(true);
    setMessage("");
    setPrescriptionError("");
    const byRequest = new Map<string, ReadyVisit[]>();
    for (const entry of batch) {
      const id = entry.row.request.id;
      byRequest.set(id, [...(byRequest.get(id) || []), entry]);
    }
    const saved: ReadyVisit[] = [];
    const dates = new Set([scheduleLocalDate()]);
    try {
      for (const group of byRequest.values()) {
        const result = await onSave(group[0].row.request, {
          action: ProcedureAction.QUICK_ATTENDANCE, data: { visits: group.map(({ visit }) => visit) },
        }, "Atendimento registrado").catch(() => ({ ok: false as const, message: "Não foi possível registrar o atendimento." }));
        const keys = new Set(group.map(({ row }) => row.key));
        setSelected((current) => current.filter((key) => !keys.has(key)));
        if (result.ok) {
          saved.push(...group);
          dates.add(scheduleLocalDate());
          setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !keys.has(key))));
        } else {
          const message = "message" in result ? result.message : "Não foi possível registrar o atendimento.";
          setErrors((current) => ({ ...current, ...Object.fromEntries([...keys].map((key) => [key, message])) }));
        }
      }
      if (saved.length) setLastBatch({ dates: [...dates], entries: saved });
      setMessage(`${saved.length} de ${batch.length} animal(is) com atendimento registrado.`);
    } finally {
      setBusy(false);
    }
  }

  if (loadError) return <Card className="tw:p-4">
    <p className="form-error" role="alert">{loadError}</p>
    <Button variant="outline" onClick={() => void load()}>Tentar novamente</Button>
  </Card>;
  if (!options) return <p role="status">Carregando procedimentos...</p>;

  return (
    <section className="data-grid-pane quick-attendance-pane tw:gap-3" aria-label="Atendimento rápido">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <strong aria-live="polite">{rows.length} {rows.length === 1 ? "animal pronto" : "animais prontos"} para procedimento</strong>
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          <Button variant="icon" title="Atualizar lista" aria-label={refreshing ? "Atualizando procedimentos" : "Atualizar lista"}
            disabled={busy || refreshing} onClick={() => void refresh()}><RefreshCw size={18} aria-hidden="true" /></Button>
          {canDownloadBatch && <Button variant="outline" disabled={busy || issuing} onClick={issueBatch}>
            {lastBatch ? "Emitir receitas do lote" : "Emitir receitas de hoje"}
          </Button>}
          <Button disabled={busy || refreshing || issuing || !batch.length} onClick={() => setConfirming(true)}>Finalizar ({batch.length})</Button>
        </div>
      </div>
      {message && <p role="status" className="tw:m-0 tw:text-sm">{message}</p>}
      {prescriptionError && <p role="alert" className="form-error">{prescriptionError}</p>}
      {!rows.length && <Card className="tw:p-4"><EmptyState title="Nenhum animal pronto para procedimento" text="Registre a chegada e o peso aferido em Solicitações → Hoje ou revise os filtros." /></Card>}
      {rows.length > 0 && <DataGrid label="Procedimento" stickyHeader className="quick-attendance-table" columns={[
        <span className="data-grid-identity" key="protocol"><input type="checkbox" aria-label="Selecionar animais prontos para finalizar"
          ref={(input) => { if (input) input.indeterminate = batch.length > 0 && !allReadySelected; }} checked={allReadySelected}
          disabled={busy || refreshing || !ready.length}
          onChange={(event) => setSelected(event.target.checked ? ready.map(({ row }) => row.key) : [])} />Protocolo</span>,
        ...PROCEDURE_DATA_COLUMNS,
      ]}>{rows.map((row) => <QuickAttendanceRow key={row.key} row={row} draft={drafts[row.key] || initialQuickDraft(row)}
        options={options} busy={busy || refreshing} selected={batch.some(({ row: item }) => item.key === row.key)} error={errors[row.key]}
        onSelect={(checked) => setSelected((current) => checked ? [...new Set([...current, row.key])] : current.filter((key) => key !== row.key))}
        onChange={(draft) => change(row, draft)} onOpen={() => onOpen(row.request)}
        issuingPrescription={issuing} onIssuePrescription={canIssuePrescription ? (visit) => void issuePrescriptions(
          () => [draftAttendancePrescription(row, visit, options)], false,
        ) : undefined} />)}</DataGrid>}
      {confirming && <ConfigDialogBackdrop>
        <Card className="config-modal compact config-environment-modal" role="dialog" aria-modal="true" aria-label="Confirmar atendimentos">
          <ModalHeader title="Confirmar atendimentos" onClose={() => setConfirming(false)} />
          <p className="tw:m-0 tw:text-sm">Confirme os procedimentos realizados e as doses revisadas.
            {batch.some(({ visit }) => visit.microchip) && " Os números de microchip listados serão confirmados no cadastro."}
          </p>
          <ul className="tw:m-0 tw:max-h-44 tw:overflow-auto tw:pl-5 tw:text-sm">
            {batch.map(({ row, visit }) => <li key={row.key}>
              {row.animal.name || `Animal ${row.animalIndex + 1}`} · #{row.request.protocol}{visit.microchip && ` · Microchip ${visit.microchip}`}
            </li>)}
          </ul>
          <div className="form-actions">
            <Button variant="outline" onClick={() => setConfirming(false)}>Cancelar</Button>
            <Button disabled={!batch.length} onClick={() => void finalize()}>Confirmar registro</Button>
          </div>
        </Card>
      </ConfigDialogBackdrop>}
    </section>
  );
}
