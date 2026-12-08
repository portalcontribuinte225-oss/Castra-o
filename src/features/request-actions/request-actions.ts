import { useCallback, useEffect, useRef, useState } from "react";
import { RequestKind, RequestStatus, RequestTag } from "../../../shared/request-contract.js";
import { api, ApiError } from "../../api";
import type { AnyRecord } from "../../types";
import { getItemMunicipalityId, normalizeRequest, requestHasTag } from "../../domain";
import { buildActionNotice } from "../notifications/notification-results";
import { isMasterRole, normalizeText } from "../../utils";
import { getUserSectorIds } from "../teams/user-sectors";
import { ProcessPreviewStatus } from "../process-modal/process-types";
import type { ProcessActionResult, ProcedureOperation, ProcessPreview } from "../process-modal/process-types";
import type { ToastNotice } from "../../components/toast-container";

export function canEditRequests(role = ""): boolean {
  return ["master", "suporte", "admin_municipal", "analista", "servidor_publico"].includes(normalizeText(role));
}

function actionFailure(fallback: string, failure?: unknown): ProcessActionResult {
  return {
    ok: false,
    message: failure instanceof ApiError ? failure.message : fallback,
    code: failure instanceof ApiError ? failure.code : undefined,
  };
}

const specialConfirmTitles = {
  [RequestKind.DEATH]: "Óbito confirmado",
  [RequestKind.TRANSFER]: "Troca de tutor concluída",
};

export function useRequestActions({
  patchRequest,
  runProcedureAction,
  currentUser,
  selectedMunicipalityId,
  teams = { sectors: [], users: [] },
  showToast,
}: {
  patchRequest?: (id: string, patch: AnyRecord, note?: string, municipalityId?: string) => Promise<AnyRecord>;
  runProcedureAction?: (id: string, action: AnyRecord, municipalityId?: string) => Promise<AnyRecord>;
  currentUser: AnyRecord;
  selectedMunicipalityId?: string;
  teams?: AnyRecord;
  showToast?: (notice: ToastNotice) => void;
}) {
  const [preview, setPreview] = useState<ProcessPreview | null>(null);
  const detailRead = useRef<AbortController | null>(null);
  const mayReadDetail = canEditRequests(currentUser?.role);
  useEffect(() => () => detailRead.current?.abort(), []);

  const activeUsers = teams.users?.filter((user: AnyRecord) => user.active !== false) || [];
  const activeSectors = teams.sectors?.filter((sector: AnyRecord) => sector.active !== false) || [];
  const operator = activeUsers.find((user: AnyRecord) => user.id === currentUser?.id);

  function selfAssignmentFor(request: AnyRecord) {
    const municipalityId = getItemMunicipalityId(request);
    if (!municipalityId || request.status !== RequestStatus.NEW || request.assignedUserId
      || requestHasTag(request, RequestTag.ASSIGNED)) return null;

    const localSectors = activeSectors.filter((sector: AnyRecord) =>
      !getItemMunicipalityId(sector) || getItemMunicipalityId(sector) === municipalityId);
    if (isMasterRole(currentUser?.role) && currentUser?.id && municipalityId === selectedMunicipalityId) {
      const sector = request.assignedSectorId
        ? localSectors.find((item: AnyRecord) => item.id === request.assignedSectorId)
        : localSectors.find((item: AnyRecord) => item.defaultMunicipalitySector === true)
          ?? (localSectors.length === 1 ? localSectors[0] : undefined);
      return sector ? { sectorId: sector.id, userId: currentUser.id } : null;
    }

    if (!operator || municipalityId !== getItemMunicipalityId(currentUser)) return null;

    const memberIds = getUserSectorIds(operator);
    const candidates = request.assignedSectorId ? [request.assignedSectorId] : [operator.sectorId, ...memberIds];
    const sectorId = candidates.find((id) => memberIds.includes(id) && localSectors.some((sector: AnyRecord) => sector.id === id));
    return sectorId ? { sectorId, userId: operator.id } : null;
  }

  const openLoadedRequest = useCallback((request: AnyRecord) => {
    detailRead.current?.abort();
    setPreview({ id: request.id, protocol: request.protocol, municipalityId: getItemMunicipalityId(request), status: ProcessPreviewStatus.READY, request });
  }, []);

  const loadPreview = useCallback(({ id, protocol, municipalityId }: { id: string; protocol: string; municipalityId: string }) => {
    detailRead.current?.abort();
    const controller = new AbortController();
    detailRead.current = controller;
    setPreview({ id, protocol, municipalityId, status: ProcessPreviewStatus.LOADING });
    api.getRequest(id, controller.signal, municipalityId).then((updated) => {
      if (controller.signal.aborted) return;
      if (updated?.id !== id) throw new Error("Unexpected process detail.");
      setPreview({ id, protocol: updated.protocol || protocol, municipalityId, status: ProcessPreviewStatus.READY, request: normalizeRequest(updated) });
    }).catch(() => {
      if (!controller.signal.aborted) setPreview({ id, protocol, municipalityId, status: ProcessPreviewStatus.ERROR });
    });
  }, []);

  const openRequest = useCallback((request: AnyRecord) => {
    if (mayReadDetail) loadPreview({ id: request.id, protocol: request.protocol, municipalityId: getItemMunicipalityId(request) });
    else openLoadedRequest(request);
  }, [mayReadDetail, loadPreview, openLoadedRequest]);

  function closePreview() {
    detailRead.current?.abort();
    setPreview(null);
  }

  function replacePreview(request: AnyRecord, updated: AnyRecord) {
    setPreview((current) => current?.status === ProcessPreviewStatus.READY && current.request === request
      ? { ...current, request: updated }
      : current);
  }

  async function updatePreviewTutor(request: AnyRecord, refresh?: () => Promise<unknown>) {
    const [detail] = await Promise.allSettled([api.getRequest(request.id, undefined, getItemMunicipalityId(request)), refresh?.()]);
    if (detail.status === "fulfilled" && detail.value?.id === request.id) {
      replacePreview(request, normalizeRequest(detail.value));
    } else {
      showToast?.({ title: "Dados do tutor salvos", detail: "Reabra o processo para carregar os dados atualizados.", tone: "warning" });
    }
  }

  async function applyProcedureAction(request: AnyRecord, action: ProcedureOperation, title: string, detail?: string): Promise<ProcessActionResult> {
    const fallback = "Não foi possível atualizar o procedimento.";
    try {
      const updated = await runProcedureAction?.(request.id, { ...action, expectedUpdatedAt: request.updated_at || request.updatedAt || "" }, getItemMunicipalityId(request));
      if (!updated) return actionFailure(fallback);
      replacePreview(request, updated);
      showToast?.(buildActionNotice(title, updated, detail));
      return { ok: true };
    } catch (failure) {
      return actionFailure(fallback, failure);
    }
  }

  async function updateDocuments(request: AnyRecord, patch: AnyRecord, note: string): Promise<ProcessActionResult> {
    const fallback = "Não foi possível salvar a conferência do documento.";
    try {
      const updated = await patchRequest?.(request.id, patch, note, getItemMunicipalityId(request));
      if (!updated) return actionFailure(fallback);
      replacePreview(request, updated);
      if (patch.documentReviews?.length) showToast?.(buildActionNotice("Análise de documentos salva", updated));
      return { ok: true };
    } catch (failure) { return actionFailure(fallback, failure); }
  }

  async function assignFromPreview(request: AnyRecord, assignment: AnyRecord = {}, openOnSuccess = false): Promise<ProcessActionResult> {
    const fallback = "Não foi possível atribuir o processo.";
    const sector = activeSectors.find((item: AnyRecord) => item.id === assignment.sectorId);
    const self = isMasterRole(currentUser?.role) && assignment.userId === currentUser?.id ? selfAssignmentFor(request) : null;
    const user = self && self.sectorId === assignment.sectorId
      ? currentUser : activeUsers.find((item: AnyRecord) => item.id === assignment.userId);
    if (!sector || (assignment.userId && !user)) return actionFailure("Selecione um setor e um responsável válidos.");
    const patch = {
      assignedSectorId: sector.id,
      assignedUserId: user?.id || "",
      expectedUpdatedAt: request.updated_at || request.updatedAt || "",
      tags: [RequestTag.ASSIGNED],
    };
    try {
      const label = [sector.name, user?.name || "Fila do setor"].join(" · ");
      const assumed = Boolean(user && user.id === currentUser?.id);
      const updated = await patchRequest?.(request.id, patch, assumed ? `Atendimento assumido · ${label}` : `Atendimento atribuído · ${label}`, getItemMunicipalityId(request));
      if (!updated) return actionFailure(fallback);
      if (openOnSuccess) openLoadedRequest(updated);
      else replacePreview(request, updated);
      const title = assumed ? "Processo assumido" : user ? "Responsável definido" : "Processo enviado à fila do setor";
      showToast?.(buildActionNotice(title, updated));
      return { ok: true };
    } catch (failure) { return actionFailure(fallback, failure); }
  }

  async function rejectRequestFromProcess(request: AnyRecord, data: AnyRecord = {}): Promise<ProcessActionResult> {
    const fallback = "Não foi possível indeferir a solicitação.";
    const note = String(data.note || "").trim();
    const patch = {
      status: RequestStatus.REJECTED,
      rejectionReason: data.category || "",
      rejectionNote: note,
    };
    try {
      const updated = await patchRequest?.(request.id, patch, `Indeferida por ${currentUser.name}${note ? `. Observação: ${note}` : ""}`, getItemMunicipalityId(request));
      if (!updated) return actionFailure(fallback);
      replacePreview(request, updated);
      showToast?.(buildActionNotice("Solicitação indeferida", updated));
      return { ok: true };
    } catch (failure) { return actionFailure(fallback, failure); }
  }

  async function confirmSpecialRequest(request: AnyRecord): Promise<ProcessActionResult> {
    const fallback = "Não foi possível confirmar o processo.";
    try {
      const updated = await patchRequest?.(request.id, { status: RequestStatus.COMPLETED }, `Confirmado por ${currentUser.name}`, getItemMunicipalityId(request));
      if (!updated) return actionFailure(fallback);
      replacePreview(request, updated);
      const title = specialConfirmTitles[request.request_type || request.type] || "Processo confirmado";
      showToast?.(buildActionNotice(title, updated));
      return { ok: true };
    } catch (failure) { return actionFailure(fallback, failure); }
  }

  return {
    preview,
    openRequest,
    openLoadedRequest,
    retryPreview: () => { if (preview) loadPreview(preview); },
    closePreview,
    updatePreviewTutor,
    activeSectors,
    activeUsers,
    applyProcedureAction,
    updateDocuments,
    selfAssignmentFor,
    assignFromPreview,
    rejectRequestFromProcess,
    confirmSpecialRequest,
  };
}
