import { useRef } from "react";
import { AlertCircle, BadgeCheck, FileText, Paperclip, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import type { AnyRecord } from "../../types";

export function DocumentScannerUpload({ document, upload, aiActive, onUpload, onRemove, onPreview }: AnyRecord) {
  const fileInput = useRef<HTMLInputElement>(null);
  const documentUsesAi = document.analysisRules?.useAi !== false;
  const needsReplacement = upload?.status === "attached" && upload?.aiVerdict === "rejected";
  const statusLabel = needsReplacement ? "Não confirmado" : ({
    checking: aiActive ? "Em análise" : "Recebendo arquivo",
    approved: aiActive ? "Aprovado pela análise" : "Aprovado",
    attached: documentUsesAi ? "Conferência manual" : "Anexado",
    rejected: aiActive ? "Recusado pela análise" : "Recusado",
  }[upload?.status] || "Não anexado");
  const publicMessage = needsReplacement
    ? "Não parece ser este documento. Envie de novo."
    : upload?.status === "attached"
    ? documentUsesAi ? "Recebido. Nossa equipe vai conferir." : ""
    : upload?.status === "approved"
    ? "Documento confirmado."
    : upload?.status === "rejected"
    ? (!upload.dataUrl && upload.message) || "Não atende ao que foi pedido. Envie de novo."
    : upload?.message;

  const statusIcon = needsReplacement ? <AlertCircle size={16} className="doc-status-icon is-err" /> : ({
    approved: <BadgeCheck size={16} className="doc-status-icon is-ok" />,
    rejected: <AlertCircle size={16} className="doc-status-icon is-err" />,
    checking: <RefreshCw size={14} className="doc-status-icon is-spin" />,
    attached: <Paperclip size={15} className="doc-status-icon is-att" />,
  }[upload?.status] || <FileText size={15} className="doc-status-icon is-empty" />);

  return (
    <>
      <Card as="article" className={`doc-row tw:flex-wrap ${upload?.status || "empty"}${needsReplacement ? " needs-replacement" : ""}`}>
        <div className="doc-row-icon">{statusIcon}</div>
        <div className="doc-row-info">
          <strong>{document.name}{document.required && <span className="doc-required">*</span>}</strong>
          {upload?.fileName
            ? <small>{upload.fileName}</small>
            : <small className="doc-row-hint">{statusLabel}</small>
          }
          {publicMessage && <small className="doc-row-msg">{publicMessage}</small>}
        </div>
        <div className="tw:ml-auto tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          <input ref={fileInput} type="file" hidden accept={(document.accept || []).join(",")} onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => onUpload(event.target.files?.[0])} />
          <Button variant="outline" onClick={() => fileInput.current?.click()} aria-label={`${upload ? "Substituir" : "Anexar"} ${document.name}`}>
            <Paperclip size={15} aria-hidden="true" />{upload ? "Substituir" : "Anexar"}
          </Button>
          {onPreview && upload?.dataUrl && <Button variant="outline" onClick={() => onPreview(upload)} aria-label={`Ver ${document.name}`}>Ver arquivo</Button>}
          {upload && <Button variant="danger" onClick={onRemove} aria-label={`Remover ${document.name}`}><Trash2 size={14} aria-hidden="true" />Remover</Button>}
        </div>
      </Card>
      {upload?.status === "checking" && upload?.dataUrl && (
        <DocumentScanningPreview dataUrl={upload.dataUrl} fileType={upload.fileType} />
      )}
    </>
  );
}

function DocumentScanningPreview({ dataUrl, fileType }: AnyRecord) {
  const isImage = String(fileType || "").startsWith("image/");
  return (
    <div className="doc-scan-preview">
      <div className="doc-scan-frame">
        {isImage ? (
          <img src={dataUrl} alt="Pré-visualização do documento em análise" />
        ) : (
          <div className="doc-scan-generic"><FileText size={26} /></div>
        )}
        <span className="doc-scan-line" />
        <span className="doc-scan-marker doc-scan-marker--1" />
        <span className="doc-scan-marker doc-scan-marker--2" />
        <span className="doc-scan-marker doc-scan-marker--3" />
      </div>
      <p className="doc-scan-caption">Lendo documento e verificando critérios cadastrados…</p>
    </div>
  );
}
