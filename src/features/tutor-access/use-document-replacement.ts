import { useRef, useState } from "react";
import { MAX_REQUEST_JSON_BYTES } from "../../../shared/document-reuse-contract.js";
import { api, ApiError } from "../../api";
import { readFileAsDataUrl } from "../../utils";

export function useDocumentReplacement(requestId: string, attachmentId: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);

  async function send(file: File) {
    if (sending.current) return;
    if (Math.ceil(file.size / 3) * 4 >= MAX_REQUEST_JSON_BYTES) {
      setError("O arquivo ultrapassa o tamanho permitido.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (!dataUrl) {
        setError("Não foi possível ler o arquivo. Selecione o documento novamente.");
        return;
      }
      return await api.replaceRequestDocument(requestId, attachmentId, { fileName: file.name, dataUrl });
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Não foi possível enviar o documento. Tente novamente.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return { busy, error, send, clearError: () => setError("") };
}
