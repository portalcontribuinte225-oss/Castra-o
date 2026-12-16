import { useEffect, useState } from "react";
import { api } from "../../api";
import { Button } from "../../components/button";
import { IntegrationCard } from "../../components/integration-card";

export function ChatCalendar({ municipalityId }: { municipalityId: string }) {
  const [status, setStatus] = useState<Awaited<ReturnType<typeof api.getChatCalendar>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void api.getChatCalendar(municipalityId).then(result => {
      if (current) setStatus(result);
    }).catch(() => {
      if (current) setError("Não foi possível consultar a agenda. Recarregue a página.");
    });
    return () => { current = false; };
  }, [municipalityId]);
  if (!status?.eligible) return error ? <p role="alert">{error}</p> : null;
  const enabled = status.enabled;
  async function toggle() {
    setBusy(true);
    setError("");
    try {
      setStatus(await api.setChatCalendar(municipalityId, !enabled));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível configurar a agenda.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <IntegrationCard title="Agenda por WhatsApp · Aether">
      <p className="whatsapp-note">Somente no Padrão. A pessoa toca em Ver agenda, escolhe o dia, o horário e o local e continua o cadastro na conversa.</p>
      <p role="status" className="tw:text-sm">{enabled ? "Calendário ativo em teste · Flow " + status.id : "Agenda em lista. A ativação usa um rascunho separado na Meta."}</p>
      {enabled && <p className="whatsapp-note">Se a Meta recusar o formato do convite, o robô oferece as datas em lista. Na etapa da agenda, digite LISTA para ver as datas ou AGENDA para abrir o calendário novamente.</p>}
      {error && <p role="alert" className="tw:text-sm tw:text-ui-danger">{error}</p>}
      <Button className="tw:justify-self-start" variant={enabled ? "outline" : undefined} disabled={busy} onClick={() => void toggle()}>
        {busy ? "Aguarde…" : enabled ? "Voltar à agenda em lista" : "Ativar calendário de teste"}
      </Button>
    </IntegrationCard>
  );
}
