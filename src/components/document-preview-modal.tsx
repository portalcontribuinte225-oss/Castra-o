import { createPortal } from "react-dom";
import type { AnyRecord } from "../types";
import { getDataUrlMimeType, getDocumentPreviewSource } from "../utils";
import { CloseButton } from "./close-button";
import { ConfigDialogBackdrop } from "./config-dialog";
import { EmptyState, ModalHeader } from "./ui";

export function DocumentPreviewModal({ document, onClose, external = false, returnFocus }: AnyRecord) {
  const dataUrl = getDocumentPreviewSource(document);
  const mimeType = document.fileType || document.type || document.mimeType || getDataUrlMimeType(dataUrl);
  const isImage = mimeType?.startsWith("image/");
  const isPdf = mimeType === "application/pdf";
  const canPreview = Boolean(dataUrl) && (isImage || isPdf);
  const title = document.documentName || document.fileName;

  const preview = (
    <ConfigDialogBackdrop returnFocus={returnFocus}>
      <div
        className="document-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title || "Prévia do documento"}
      >
        {external ? (
          <header className="tw:flex tw:items-start tw:justify-between tw:gap-3 tw:p-2">
            <div className="tw:min-w-0 tw:break-words">
              <h2 className="tw:m-0 tw:text-lg tw:font-semibold tw:text-ui-ink">{title}</h2>
              {document.fileName !== title && <p className="tw:m-0 tw:text-sm tw:text-ui-muted">{document.fileName}</p>}
            </div>
            <CloseButton onClick={onClose} />
          </header>
        ) : <ModalHeader title={title} subtitle={document.fileName !== title ? document.fileName : undefined} onClose={onClose} />}
        <div className="document-preview-frame">
          {isImage && <img src={dataUrl} alt={document.documentName || document.fileName} />}
          {isPdf && (
            <object title={document.fileName} data={dataUrl} type="application/pdf" tabIndex={external ? -1 : 0}>
              <embed src={dataUrl} type="application/pdf" />
            </object>
          )}
          {!canPreview && (
            <EmptyState title="Prévia indisponível" text="Este anexo não possui arquivo de prévia salvo em formato compatível." />
          )}
        </div>
      </div>
    </ConfigDialogBackdrop>
  );
  return external || typeof window === "undefined" ? preview : createPortal(preview, window.document.body);
}
