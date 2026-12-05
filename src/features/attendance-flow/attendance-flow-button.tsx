import { useRef, useState } from "react";
import { ArrowDown, Workflow } from "lucide-react";
import { Button } from "../../components/button";
import { uint8ArrayToDataUrl } from "../../utils";
import { ProcessDialog } from "../process-modal/process-dialog";
import { downloadProcessFile } from "../process-modal/process-document-preview";
import { attendanceFlowRule, attendanceFlowStages, attendanceFlowTitle } from "./attendance-flow-content";

export function AttendanceFlowButton() {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const { createAttendanceFlowPdf } = await import("./attendance-flow-pdf");
      const bytes = await createAttendanceFlowPdf();
      downloadProcessFile(uint8ArrayToDataUrl(bytes, "application/pdf"), "Fluxo de atendimento.pdf");
    } catch {
      setError("Não foi possível gerar o PDF. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button ref={button} variant="icon" title={attendanceFlowTitle} aria-label={attendanceFlowTitle} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Workflow size={19} aria-hidden="true" />
    </Button>
    {open && <ProcessDialog className="attendance-flow-dialog" title={attendanceFlowTitle} busy={busy} returnFocus={button.current}
      onClose={() => { setOpen(false); setError(""); }} actions={<Button disabled={busy} onClick={() => void download()}>{busy ? "Preparando PDF…" : "Baixar PDF"}</Button>}>
      <ol className="tw:m-0 tw:grid tw:list-none tw:gap-4 tw:p-0 tw:min-[760px]:grid-cols-3">
        {attendanceFlowStages.map((stage, index) => <li key={stage.title}>
          <div className="tw:text-xs tw:text-ui-muted">{stage.period}</div>
          <h4 className="tw:mb-3 tw:mt-1 tw:text-ui-accent-strong">{index + 1}. {stage.title}</h4>
          <ol className="tw:m-0 tw:grid tw:list-none tw:p-0">
            {stage.steps.map((step, index) => <li key={step.label}>
              <div className="tw:rounded-lg tw:border tw:border-solid tw:border-card-border tw:bg-card-page tw:p-3">
                <strong>{step.label}</strong>
                {step.branch && <p className="tw:m-0 tw:mt-2 tw:text-sm tw:text-ui-muted">{step.branch}</p>}
              </div>
              {index < stage.steps.length - 1 && <ArrowDown size={16} className="tw:mx-auto tw:block tw:text-ui-accent-strong" aria-hidden="true" />}
            </li>)}
          </ol>
        </li>)}
      </ol>
      <p className="tw:font-semibold tw:text-ui-accent-strong">{attendanceFlowRule}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
    </ProcessDialog>}
  </>;
}
