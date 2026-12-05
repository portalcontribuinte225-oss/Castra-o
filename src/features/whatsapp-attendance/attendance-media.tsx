import { useEffect, useState } from "react";
import { Download, FileText } from "lucide-react";
import { api } from "../../api";
import { messageTypeLabel } from "./attendance-format";
import type { AttendanceMessage } from "./attendance-types";
import { Button } from "../../components/button";

// A file of a message, fetched through the system (never straight from Meta) only when it is shown or asked for.
export function AttendanceMedia({ municipalityId, message }: { municipalityId: string; message: AttendanceMessage }) {
  const isImage = message.type === "image" || message.type === "sticker";
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isImage) return undefined;
    const controller = new AbortController();
    let objectUrl = "";
    api.getWhatsappAttendanceMedia(municipalityId, message.id, { signal: controller.signal })
      .then((blob) => { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isImage, municipalityId, message.id]);

  async function download() {
    try {
      const blob = await api.getWhatsappAttendanceMedia(municipalityId, message.id);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = message.filename || messageTypeLabel(message.type);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      setFailed(true);
    }
  }

  if (isImage && url) return <img className="tw:block tw:max-h-64 tw:max-w-full tw:rounded-[var(--ui-radius-md)]" src={url} alt={message.text || messageTypeLabel(message.type)} />;
  if (isImage && !failed) return <span className="form-hint" role="status">Carregando imagem...</span>;
  return (
    <span className="tw:inline-flex tw:items-center tw:gap-2">
      <FileText size={16} aria-hidden="true" />
      <span className="tw:min-w-0 tw:truncate">{message.filename || messageTypeLabel(message.type)}</span>
      {failed ? <small className="form-hint">Arquivo indisponível</small> : (
        <Button variant="icon" type="button" aria-label={`Baixar ${message.filename || messageTypeLabel(message.type)}`} title="Baixar" onClick={() => void download()}>
          <Download size={15} aria-hidden="true" />
        </Button>
      )}
    </span>
  );
}
