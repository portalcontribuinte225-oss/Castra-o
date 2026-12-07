import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigActiveToggle } from "../../components/ui";

export function AdoptionGallerySetting({ municipalityId }: { municipalityId: string }) {
  const [visible, setVisible] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.getAdoptionGallerySettings(municipalityId, controller.signal).then(({ showInProgress }) => {
      if (!controller.signal.aborted) setVisible(showInProgress);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(apiErrorMessage(cause, "Não foi possível carregar a opção da galeria."));
    });
    return () => controller.abort();
  }, [municipalityId, attempt]);

  async function save(showInProgress: boolean) {
    setSaving(true);
    setError("");
    try {
      const result = await api.updateAdoptionGallerySettings(municipalityId, showInProgress);
      setVisible(result.showInProgress);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Não foi possível salvar a opção da galeria."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card as="section" className="tw:mt-4 tw:grid tw:justify-items-start tw:gap-2 tw:p-4" aria-label="Galeria de adoção">
      <h3 className="tw:m-0 tw:text-sm">Galeria de adoção</h3>
      {visible !== undefined && <fieldset className="tw:m-0 tw:grid tw:gap-2 tw:border-0 tw:p-0">
        <legend className="tw:mb-2 tw:text-sm">Exibir animais em adoção na galeria pública</legend>
        <ConfigActiveToggle checked={visible} disabled={saving} onChange={save} />
      </fieldset>}
      {visible === undefined && !error && <p className="tw:m-0 tw:text-sm" role="status">Carregando configuração...</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {error && visible === undefined && <Button variant="outline" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Tentar novamente</Button>}
    </Card>
  );
}
