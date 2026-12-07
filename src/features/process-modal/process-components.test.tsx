import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DocumentReviewStatus } from "../../../shared/document-reuse-contract.js";
import { RequestOrigin, RequestStatus } from "../../../shared/request-contract.js";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { AttachmentsTab } from "./attachments-tab";
import { buildAttachmentRows } from "./attachment-rows";
import { normalizeRequest } from "../../domain";
import { ProcessModal as LoadedProcessModal, ProcessPreviewModal } from "./process-modal";
import { ProcessDialog, ProcessDialogErrorContext } from "./process-dialog";
import { ProcessFooter } from "./process-footer";
import { ProcessHistoryTimeline } from "./process-history-tab";
import { ProcessTab } from "./process-labels";
import { RequestAnimalsTable } from "./request-animals-table";
import { receptionVisits, receptionSlotKey, RECEPTION_WORKFLOW_KEY } from "../../../shared/request-reception-contract.js";
import { scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { AssignDialog } from "./process-dialogs";
import { ProcessPreviewStatus } from "./process-types";
import { useAttachmentActions } from "./use-attachment-actions";

function ProcessModal({ request, ...props }: ComponentProps<typeof LoadedProcessModal>) {
  return <LoadedProcessModal {...props} request={normalizeRequest(request)} />;
}

const noop = () => {};
const saveAction = async () => ({ ok: true as const });
const castration = { requestTypeId: "castration", name: "Castração", status: ProcedureStatus.DONE };
const microchip = { requestTypeId: "chip", name: "Microchipagem", status: ProcedureStatus.SCHEDULED };
const removed = { ...castration, requestTypeId: "removed", name: "Procedimento removido", status: ProcedureStatus.REMOVED };
const animals = [
  { name: "Bidu", species: "Canina", sex: "Macho", procedures: [castration, microchip, removed] },
  { name: "Mel", species: "Felina", sex: "Fêmea", procedures: [castration] },
];
const pendingRequest = {
  id: "request-a", protocol: "123/2026", status: "NOVA", origin: RequestOrigin.PUBLIC, tutor_name: "Maria Silva", request_type: "Castração",
  schedule_date: `${new Date().getFullYear() + 1}-01-12`, schedule_location_name: "Unidade Centro",
  animals: [{ name: "Bidu", requestTypeIds: ["castration"] }],
  workflow_data: { assignedSectorId: "clinic", assignedUserId: "operator", scheduleOccurrenceKey: "day:centro", scheduleSlotTime: "08:00" },
};
const buttonMarkup = (html: string, label: string) => html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)?.find((button) => button.endsWith(`${label}</button>`));
const iconMarkup = (html: string, label: string) => html.match(/<button\b[^>]*>/g)?.find((button) => button.includes(`aria-label="${label}"`));
const sectionMarkup = (html: string, label: string) => html.match(/<button\b[^>]*aria-expanded="(?:true|false)"[^>]*><span>[^<]+/g)?.find((button) => button.endsWith(`>${label}`));
const checkboxMarkup = (html: string, label: string) => html.match(/<input\b[^>]*>/g)?.find((input) => input.includes(`aria-label="${label}"`));
const scheduleTrigger = (html: string) => html.match(/<button\b[^>]*aria-haspopup="menu"[^>]*>[\s\S]*?<\/button>/)?.[0];
const scheduleActions = ["Reagendar", "Atendimento Encerrado", "Não compareceu"];

it("announces an action failure inside the open dialog", () => {
  const html = renderToStaticMarkup(
    <ProcessDialogErrorContext.Provider value="Escolha um horário disponível.">
      <ProcessDialog title="Reagendar solicitação" busy={false} onClose={noop} actions={<button type="button">Confirmar</button>}>
        <p>Horário</p>
      </ProcessDialog>
    </ProcessDialogErrorContext.Provider>,
  );
  expect(html).toMatch(/role="dialog"[\s\S]*?role="alert">Escolha um horário disponível\.<\/p>[\s\S]*?Confirmar/);
});

describe("ProcessModal", () => {
  it("keeps process actions unavailable until the detail is ready and offers a retry after a failure", () => {
    const info = { id: pendingRequest.id, protocol: pendingRequest.protocol, municipalityId: "test-city" };
    const loading = renderToStaticMarkup(<ProcessPreviewModal preview={{ ...info, status: ProcessPreviewStatus.LOADING }} onRetry={noop} onClose={noop} />);
    const failed = renderToStaticMarkup(<ProcessPreviewModal preview={{ ...info, status: ProcessPreviewStatus.ERROR }} onRetry={noop} onClose={noop} />);
    expect(loading).toContain("Carregando o processo");
    expect(failed).toContain("Tentar novamente");
    for (const html of [loading, failed]) {
      expect(html).not.toContain("Gerir agendamento");
      expect(html).not.toContain("Conferência de documentos");
    }
  });

  it("opens in reception when the documents are ready, with one direct confirmation action", () => {
    const html = renderToStaticMarkup(<ProcessModal
      request={pendingRequest}
      requestTypes={[{ id: "castration", name: "Castração" }]}
      readOnly={false}
      onClose={noop}
      onProcedureAction={saveAction}
    />);
    expect(html).toContain("Processo 123/2026");
    expect(html).toContain("Tutor: Maria Silva");
    expect(html).toMatch(/aria-selected="true"[^>]*>Triagem e recepção/);
    expect(sectionMarkup(html, "Análise de documentos")).toContain('aria-expanded="false"');
    expect(sectionMarkup(html, "Recepção")).toContain('aria-expanded="true"');
    expect(html).toContain("Dados do tutor");
    expect(html).toContain("Histórico");
    expect(html).toContain('aria-label="Baixar relatório"');
    expect(html).toContain('aria-label="Fechar"');
    expect(html).toContain("Definir responsável");
    expect(scheduleTrigger(html)).toBeUndefined();
    expect(html.match(/>Confirmar agenda<\/button>/g)).toHaveLength(1);
    expect(buttonMarkup(html, "Confirmar agenda")).not.toContain("disabled");
    expect(html).toContain("08:00 · Unidade Centro");
    expect(html).not.toContain("Agenda de atendimento");
    expect(html).not.toContain("Ver procedimentos");
  });

  it("opens the unified reception section when the shortcut requests it", () => {
    const request = normalizeRequest({ ...pendingRequest, status: RequestStatus.SCHEDULED, schedule_date: scheduleLocalDate(),
      animals: [{ id: "bidu", name: "Bidu", requestTypeIds: ["castration"] }] });
    const preview = { id: request.id, protocol: request.protocol, municipalityId: request.municipalityId || "", status: ProcessPreviewStatus.READY as const, request };
    const html = renderToStaticMarkup(<ProcessPreviewModal preview={preview} openReception readOnly={false} onRetry={noop} onClose={noop}
      onProcedureAction={saveAction} />);
    expect(sectionMarkup(html, "Recepção")).toContain('aria-expanded="true"');
    expect(iconMarkup(html, "Registrar chegada de Bidu")).toBeDefined();
    expect(buttonMarkup(html, "Confirmar agenda")).toBeUndefined();
  });

  it("blocks confirmation and explains missing required documents or a missing assignee", () => {
    const documents = renderToStaticMarkup(<ProcessModal request={pendingRequest}
      requestTypes={[{ id: "castration", name: "Castração", documents: [{ id: "identity", name: "Identidade", required: true }] }]}
      readOnly={false} onClose={noop} />);
    expect(sectionMarkup(documents, "Análise de documentos")).toContain('aria-expanded="true"');
    expect(sectionMarkup(documents, "Recepção")).toContain('aria-expanded="false"');
    expect(buttonMarkup(documents, "Confirmar agenda")).toContain("disabled");
    expect(documents).toContain("Aprove os documentos obrigatórios do processo.");

    const unassigned = { ...pendingRequest, workflow_data: { ...pendingRequest.workflow_data, assignedUserId: "" } };
    const assignment = renderToStaticMarkup(<ProcessModal request={unassigned} readOnly={false} onClose={noop} />);
    expect(buttonMarkup(assignment, "Confirmar agenda")).toContain("disabled");
    expect(assignment).toContain("Defina o setor e o responsável pelo processo.");
  });

  it("advances to confirmation only for an approved required document", () => {
    const requestTypes = [{ id: "castration", name: "Castração", documents: [{ id: "identity", name: "Identidade", required: true }] }];
    function render(status: typeof DocumentReviewStatus.APPROVED | typeof DocumentReviewStatus.REJECTED) {
      const documents = [{ documentId: "identity", documentName: "Identidade", attachmentId: "identity-upload", status,
        review: { note: "Corrija a imagem." } }];
      return renderToStaticMarkup(<ProcessModal request={{ ...pendingRequest, documents }} requestTypes={requestTypes}
        readOnly={false} onClose={noop} onProcedureAction={saveAction} />);
    }
    const rejected = render(DocumentReviewStatus.REJECTED);
    expect(sectionMarkup(rejected, "Análise de documentos")).toContain('aria-expanded="true"');
    expect(rejected).toContain("Aguardando correção");
    expect(buttonMarkup(rejected, "Confirmar agenda")).toContain("disabled");
    const approved = render(DocumentReviewStatus.APPROVED);
    expect(sectionMarkup(approved, "Recepção")).toContain('aria-expanded="true"');
    expect(buttonMarkup(approved, "Confirmar agenda")).not.toContain("disabled");
  });

  it("keeps internal attachments available without a review decision or a scheduling block", () => {
    const documents = [{ documentId: "identity", documentName: "Identidade", fileName: "identidade.pdf",
      attachmentId: "identity-upload", status: DocumentReviewStatus.ATTACHED }];
    const requestTypes = [{ id: "castration", name: "Castração", documents: [
      { id: "identity", name: "Identidade", required: true },
      { id: "proof", name: "Comprovante de residência", required: true },
    ] }];
    const internal = renderToStaticMarkup(<ProcessModal request={{ ...pendingRequest, origin: RequestOrigin.INTERNAL, documents }}
      requestTypes={requestTypes} readOnly={false} onClose={noop} onProcedureAction={saveAction} />);
    expect(sectionMarkup(internal, "Análise de documentos")).toContain('aria-expanded="false"');
    expect(internal).toContain('aria-label="Visualizar identidade.pdf"');
    expect(internal).toContain('aria-label="Baixar identidade.pdf"');
    expect(internal).toContain('aria-label="Adicionar documentos complementares"');
    expect(internal).not.toContain("Deferir Identidade");
    expect(internal).not.toContain("Indeferir Identidade");
    expect(internal).not.toContain("Pendente de análise");
    expect(internal).not.toContain("Pendência documental");
    expect(buttonMarkup(internal, "Confirmar agenda")).not.toContain("disabled");

    const external = renderToStaticMarkup(<ProcessModal request={{ ...pendingRequest, documents }}
      requestTypes={requestTypes} readOnly={false} onClose={noop} />);
    expect(external).toMatch(/<strong>REQUERIMENTO<\/strong>[\s\S]*?>DEFERIR<\/span><span[^>]*>INDEFERIR<\/span>[\s\S]*?<strong>Identidade<\/strong>/);
    expect(external).toContain('aria-label="Baixar Requerimento 123-2026.pdf"');
    expect(iconMarkup(external, "Deferir Identidade")).toBeDefined();
    expect(checkboxMarkup(external, "Deferir Identidade")).toBeUndefined();
    expect(external).toContain('aria-label="Indeferir Identidade"');
    expect(buttonMarkup(external, "Confirmar agenda")).toContain("disabled");
  });

  it("requires a named assignee to approve an attached document", () => {
    const request = { ...pendingRequest, documents: [{ documentId: "identity", documentName: "Identidade",
      attachmentId: "identity-upload", status: DocumentReviewStatus.ATTACHED }] };
    const unassigned = { ...request, workflow_data: { ...request.workflow_data, assignedUserId: "" } };
    const blocked = renderToStaticMarkup(<ProcessModal request={unassigned} readOnly={false} onClose={noop} />);
    expect(iconMarkup(blocked, "Deferir Identidade")).toMatch(/\sdisabled=""/);
    expect(checkboxMarkup(blocked, "Indeferir Identidade")).toBeDefined();
    expect(checkboxMarkup(blocked, "Indeferir Identidade")).not.toContain("disabled");
    expect(blocked).toContain("Atribua um usuário ao processo antes de deferir documentos.");

    const assigned = renderToStaticMarkup(<ProcessModal request={request} readOnly={false} onClose={noop} />);
    expect(iconMarkup(assigned, "Deferir Identidade")).toBeDefined();
    expect(iconMarkup(assigned, "Deferir Identidade")).not.toMatch(/\sdisabled=""/);
  });

  it("offers the explicit reschedule action for an expired reservation", () => {
    const html = renderToStaticMarkup(<ProcessModal request={{ ...pendingRequest, schedule_date: "01/01/2000" }} readOnly={false} onClose={noop} />);
    expect(html).toContain("A data da reserva já passou.");
    expect(scheduleTrigger(html)).toContain("Gerir agendamento");
    expect(buttonMarkup(html, "Confirmar agenda")).toContain("disabled");
    expect(buttonMarkup(html, "Reagendar")).toContain('role="menuitem"');
    expect(buttonMarkup(html, "Reagendar")).not.toContain("disabled");
    expect(html).not.toContain("Agenda de atendimento");
  });

  it("keeps special requests in their own flow", () => {
    const html = renderToStaticMarkup(<ProcessModal request={{ id: "death", status: "NOVA", origin: "INTERNA", request_type: "ANIMAL_OBITO" }}
      readOnly={false} onClose={noop} />);
    expect(html).toContain("Óbito do animal");
    expect(html).toContain("Confirmar óbito");
    expect(html).toContain("Análise de documentos");
    expect(html).not.toContain("Triagem e recepção");
    expect(html).not.toContain("Marcar agendados como realizados");
    expect(scheduleTrigger(html)).toBeUndefined();
  });

  it("keeps future appointments visible without day-of-arrival actions", () => {
    const html = renderToStaticMarkup(<ProcessModal request={{ ...pendingRequest, status: RequestStatus.SCHEDULED,
      animals: [{ id: "bidu", name: "Bidu", requestTypeIds: ["castration"] }] }} readOnly={false} onClose={noop} onProcedureAction={saveAction} />);
    expect(html).toContain("Aguardando a data agendada");
    expect(iconMarkup(html, "Registrar chegada de Bidu")).toBeUndefined();
    expect(buttonMarkup(html, "Confirmar agenda")).toBeUndefined();
  });

  it("shows distinct legacy appointments at the same time in different locations", () => {
    const slot = { date: "2026-12-03", slotTime: "08:00" };
    const html = renderToStaticMarkup(<ProcessModal request={{ id: "legacy", request_type: "Castração", status: "AGENDADA",
      animals: ["Unidade Centro", "Unidade Norte"].map((locationName, index) => ({
        name: `Animal ${index + 1}`, requestTypeIds: ["castration"],
        procedures: [{ ...castration, status: ProcedureStatus.SCHEDULED, schedule: { ...slot, locationName } }],
      })),
    }} readOnly={false} onClose={noop} />);
    expect(html).toContain("Agendamento atual: 03/12/2026 às 08:00 · Unidade Centro / 03/12/2026 às 08:00 · Unidade Norte");
  });

  it("keeps the recorded reason visible after closing an absence", () => {
    const html = renderToStaticMarkup(<ProcessModal request={{ ...pendingRequest, status: RequestStatus.CANCELLED,
      workflow_data: { ...pendingRequest.workflow_data, cancelReason: NO_SHOW_CANCEL_REASON } }} readOnly={false} onClose={noop} />);
    expect(html).toContain(NO_SHOW_CANCEL_REASON);
    expect(scheduleTrigger(html)).toBeUndefined();
  });
});

describe("ProcessFooter", () => {
  const props: ComponentProps<typeof ProcessFooter> = {
    tab: ProcessTab.TRIAGE_RECEPTION, busy: false, readOnly: false, closed: false, responsible: "Setor: Clínica",
    confirmed: true, hasOpenProcedures: true, canClose: false, canMarkAbsent: true, scheduleBlocked: "", reservationUnavailable: "",
    onAssign: noop, onReschedule: noop, onAbsent: noop, onFinish: noop, actionsSlot: noop,
  };
  it("keeps only booking management in the footer of the unified tab", () => {
    for (const tab of Object.values(ProcessTab)) {
      const html = renderToStaticMarkup(<ProcessFooter {...props} tab={tab} />);
      const unconfirmed = renderToStaticMarkup(<ProcessFooter {...props} tab={tab} confirmed={false} canMarkAbsent={false} />);
      const hasScheduleAction = tab === ProcessTab.TRIAGE_RECEPTION;
      expect(html).toContain("Definir responsável");
      expect(Boolean(scheduleTrigger(html))).toBe(hasScheduleAction);
      expect(scheduleTrigger(unconfirmed)).toBeUndefined();
      for (const action of scheduleActions) {
        expect(Boolean(buttonMarkup(html, action))).toBe(hasScheduleAction);
        expect(buttonMarkup(unconfirmed, action)).toBeUndefined();
      }
      if (hasScheduleAction) {
        expect(buttonMarkup(html, "Confirmar agenda")).toBeUndefined();
        expect(buttonMarkup(html, "Reagendar")).not.toContain("disabled");
        expect(buttonMarkup(html, "Não compareceu")).not.toContain("disabled");
      }
      expect(buttonMarkup(html, "Salvar")).toBeUndefined();
    }
  });
  it("allows closure after all procedure results are recorded", () => {
    const closure = renderToStaticMarkup(<ProcessFooter {...props} confirmed={false} hasOpenProcedures={false} canMarkAbsent={false} canClose />);
    expect(scheduleTrigger(closure)).toContain("Gerir agendamento");
    expect(buttonMarkup(closure, "Atendimento Encerrado")).toContain('role="menuitem"');
    expect(buttonMarkup(closure, "Atendimento Encerrado")).not.toContain("disabled");
    expect(buttonMarkup(closure, "Confirmar agenda")).toBeUndefined();
  });
  it("keeps the menu available with disabled actions during a save", () => {
    const html = renderToStaticMarkup(<ProcessFooter {...props} busy />);
    expect(scheduleTrigger(html)).toContain("Gerir agendamento");
    expect(scheduleTrigger(html)).not.toContain("disabled");
    expect(buttonMarkup(html, "Definir responsável")).toContain("disabled");
    for (const action of scheduleActions) expect(buttonMarkup(html, action)).toContain("disabled");
  });
  it("removes the schedule menu once the process is closed", () => {
    const html = renderToStaticMarkup(<ProcessFooter {...props} closed />);
    expect(scheduleTrigger(html)).toBeUndefined();
    expect(buttonMarkup(html, "Salvar")).toBeUndefined();
  });
});

it("allows assigning only a sector and lists the current operator among eligible staff", () => {
  const html = renderToStaticMarkup(<AssignDialog sectors={[{ id: "clinic", name: "Clínica" }]}
    users={[{ id: "operator", name: "Equipe", sectorIds: ["clinic"] }, { id: "outside", name: "Outra equipe", sectorIds: ["other"] }]}
    initial={{ sectorId: "clinic", userId: "" }} currentUserId="operator" busy={false} onConfirm={noop} onClose={noop} />);
  expect(html).toContain("Sem responsável — fila do setor");
  expect(html).toContain("Eu — assumir atendimento");
  expect(html).not.toContain("Outra equipe");
});

it("shows a draft decision and justification for the pending version and one save action", () => {
  const rows = buildAttachmentRows({
    documentTypes: [{ id: "identity", name: "Identidade" }],
    requestDocument: { label: "REQUERIMENTO", protocol: "123", fileName: "Requerimento 123.pdf" },
    uploads: [
      { documentId: "identity", documentName: "Identidade", attachmentId: "pending", status: DocumentReviewStatus.ATTACHED },
      { documentId: "address", documentName: "Comprovante de Residência", attachmentId: "reviewed", status: DocumentReviewStatus.REJECTED, review: { note: "Envie a página completa" } },
      { documentId: "old-evidence", documentName: "Evidência da apuração", attachmentId: "evidence", fileName: "vistoria.pdf" },
    ],
  });
  const html = renderToStaticMarkup(<AttachmentsTab rows={rows} reviewRequired canReview hasAssignedUser canAttach busy={false} uploadingEvidence={false} error=""
    decisions={{ pending: { decision: DocumentReviewStatus.REJECTED, note: "Envie a página inteira." } }}
    onPreview={noop} onDownload={noop} onDecision={noop} onDecisionNote={noop} onSaveReviews={noop} onEvidence={noop} />);
  expect(checkboxMarkup(html, "Deferir Identidade")).not.toContain("checked");
  expect(checkboxMarkup(html, "Indeferir Identidade")).toContain("checked");
  expect(checkboxMarkup(html, "Indeferir Comprovante de Residência")).toBeUndefined();
  expect(html).toContain('aria-label="Justificativa de Identidade"');
  expect(html).toContain("Envie a página inteira.");
  expect(buttonMarkup(html, "Salvar")).not.toContain("disabled");
  expect(html).toContain("Envie a página completa");
  expect(html).toMatch(/class="process-attachments-list prm-complementary">\s*<article[^>]*>[\s\S]*?<strong>vistoria\.pdf<\/strong>/);
  expect(html).toContain("Documentos complementares");
  expect(html).toContain("multiple");
  const fileActions = html.match(/<button\b[^>]*aria-label="(?:Visualizar|Baixar) [^"]+"[^>]*>/g) || [];
  expect(fileActions).toHaveLength(rows.filter((row) => row.available).length * 2);
  expect(fileActions.every((action) => action.includes('data-ui-icon-button=""'))).toBe(true);
});

it("submits a direct approval for just the selected attachment and reports a failed save", async () => {
  const request = normalizeRequest(pendingRequest);
  const updateDocuments = vi.fn().mockResolvedValueOnce({ ok: false, message: "Falha" }).mockResolvedValueOnce({ ok: true });
  const view = { current: undefined as ReturnType<typeof useAttachmentActions> | undefined };
  function Review() {
    view.current = useAttachmentActions(request, null, updateDocuments);
    return null;
  }
  renderToStaticMarkup(<Review />);
  const rows = buildAttachmentRows({ documentTypes: [], requestDocument: { label: "REQUERIMENTO", protocol: "123", fileName: "req.pdf" },
    uploads: [{ documentId: "identity", documentName: "Identidade", attachmentId: "upload-identity", status: DocumentReviewStatus.ATTACHED }] });
  const attachments = view.current!;
  const row = rows.find(({ id }) => id === "upload-identity")!;
  expect(await attachments.approve(row)).toBe(false);
  expect(await attachments.approve(row)).toBe(true);
  expect(updateDocuments).toHaveBeenCalledTimes(2);
  expect(updateDocuments).toHaveBeenLastCalledWith(request, {
    documentReviews: [{ attachmentId: "upload-identity", decision: DocumentReviewStatus.APPROVED }],
  }, "");
});

it("shows a separate arrival or weight action for each animal of the protocol", () => {
  const schedule = { date: scheduleLocalDate(), slotTime: "09:00" };
  const request = { origin: RequestOrigin.INTERNAL, workflow_data: {
    [RECEPTION_WORKFLOW_KEY]: [{ animalId: "bidu", slotKey: receptionSlotKey(schedule), arrivedAt: "now" }],
  } };
  const scheduled = animals.map((animal) => ({ ...animal, id: animal.name.toLowerCase(), procedures: [{ ...microchip, schedule }] }));
  const html = renderToStaticMarkup(<RequestAnimalsTable request={request} animals={scheduled} visits={receptionVisits(request, scheduled)} readOnly={false} canRemove
    onSave={async () => ({ ok: true })} onRemove={noop} />);
  expect(html).toContain('aria-label="Peso aferido de Bidu em kg"');
  expect(html).toContain('aria-label="Registrar chegada de Mel"');
  expect(html).not.toContain('aria-label="Registrar chegada de Bidu"');
  expect(iconMarkup(html, "Salvar peso de Bidu")).toContain('data-ui-icon-button=""');
  expect(iconMarkup(html, "Remover Microchipagem de Bidu")).toBeUndefined();
  expect(iconMarkup(html, "Remover Microchipagem de Mel")).toBeDefined();
  expect(html).not.toContain("Pronto para procedimento");
  expect(html).not.toContain("09:00");
  expect(html).not.toContain("Doenças preexistentes");
});

it("shows both slots and keeps removal available only for the second visit of the same animal", () => {
  const firstSlot = { date: scheduleLocalDate(), slotTime: "08:00" };
  const secondSlot = { ...firstSlot, slotTime: "09:00" };
  const request = { origin: RequestOrigin.INTERNAL, workflow_data: { [RECEPTION_WORKFLOW_KEY]: [
    { animalId: "bidu", slotKey: receptionSlotKey(firstSlot), arrivedAt: "now" },
  ] } };
  const scheduled = [{ id: "bidu", name: "Bidu", procedures: [
    { ...castration, status: ProcedureStatus.SCHEDULED, schedule: firstSlot }, { ...microchip, schedule: secondSlot },
  ] }];
  const html = renderToStaticMarkup(<RequestAnimalsTable request={request} animals={scheduled} visits={receptionVisits(request, scheduled)}
    readOnly={false} canRemove onSave={saveAction} onRemove={noop} />);
  expect(html).toContain("08:00");
  expect(html).toContain("09:00");
  expect(iconMarkup(html, "Remover Castração de Bidu")).toBeUndefined();
  expect(iconMarkup(html, "Remover Microchipagem de Bidu")).toBeDefined();
});

it("groups dated actions newest first and shows a closure with no recorded date", () => {
  const html = renderToStaticMarkup(<ProcessHistoryTimeline events={[
    { kind: "start", at: "2026-11-20T12:00:00.000Z", label: "Solicitação registrada", actor: "Formulário público" },
    { kind: "event", at: "2026-11-20T13:30:00.000Z", label: "Documento deferido", actor: "Ana Silva" },
    { kind: "end", at: null, label: "Processo concluído", actor: null },
  ]} />);
  expect(html.match(/<li\b/g)).toHaveLength(3);
  expect(html).toContain('<time dateTime="2026-11-20T13:30:00.000Z">');
  expect(html).toContain("Ana Silva");
  expect(html.indexOf("Documento deferido")).toBeLessThan(html.indexOf("Solicitação registrada"));
  expect(html).toContain("Data não registrada");
});
