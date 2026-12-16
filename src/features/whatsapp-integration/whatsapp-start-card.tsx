import { CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import { Button } from "../../components/button";
import { IntegrationCard, integrationFieldsStyle } from "../../components/integration-card";
import { ConfigActiveToggle, ConfigField } from "../../components/ui";
import type { WhatsappFlowCheckItem } from "./whatsapp-integration-types";
import type { useWhatsappStart } from "./use-whatsapp-start";

function CheckLine({ item }: { item: WhatsappFlowCheckItem }) {
  const Icon = item.ok === true ? CircleCheck : item.ok === false ? TriangleAlert : CircleHelp;
  const tone = item.ok === true ? "tw:text-ui-accent" : item.ok === false ? "tw:text-ui-danger" : "tw:text-ui-muted";
  return (
    <li className="tw:flex tw:items-start tw:gap-2 tw:text-sm tw:text-ui-text">
      <Icon size={16} aria-hidden="true" className={`tw:mt-0.5 tw:shrink-0 ${tone}`} />
      <span>
        <span className="tw:sr-only">{item.ok === true ? "Certo: " : item.ok === false ? "Corrigir: " : "Não conferido: "}</span>
        {item.message}
      </span>
    </li>
  );
}

// The START of the municipality (the menu that answers the citizens, with the procedure form when there is a published Flow) and
// the verification of that Flow with the Meta. Only the master sees this card.
export function WhatsappStartCard({ start, ready }: { start: ReturnType<typeof useWhatsappStart>; ready: boolean }) {
  const {
    enabled, setEnabled, flowId, setFlowId, validFlowId, savableFlowId, changed, saving, saveStatus, save, check, checkError, checking, registering,
  } = start;
  const busy = !ready || saving || start.publishing;
  const canPublish = check?.items.some((item) => item.check === "schedule_first" && item.ok) &&
    check.items.some((item) => item.check === "published" && item.ok === false) &&
    check.items.every((item) => item.check === "published" || item.ok === true);
  return (
    <IntegrationCard title="START e formulário" actions={<ConfigActiveToggle checked={enabled} onChange={setEnabled} onText="Ligado" offText="Desligado" disabled={busy} />}>
      <p className="whatsapp-note">
        Com o START ligado, quem escreve para o número do município recebe o menu de serviços, montado em Configurações → Central de
        atendimento. Com o ID de um Flow publicado na Meta, "Solicitar procedimento" abre o formulário; sem ele, a pessoa recebe o link
        do portal para fazer a solicitação.
      </p>
      <div className={integrationFieldsStyle}>
        <ConfigField
          label="ID do Flow (opcional)"
          value={flowId}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Flow ID da Meta"
          invalid={Boolean(flowId) && !validFlowId}
          disabled={busy}
          onChange={setFlowId}
        />
      </div>
      <div className="tw:flex tw:flex-wrap tw:gap-2">
        <Button onClick={() => void save()} disabled={busy || !changed || (enabled && !savableFlowId)}>{saving ? "Salvando..." : "Salvar"}</Button>
        <Button variant="outline" onClick={() => void start.verify()} disabled={busy || checking || registering || !validFlowId}>
          {checking ? "Verificando..." : "Verificar Flow"}
        </Button>
      </div>
      {saveStatus && <p className="whatsapp-inline-status" role="status">{saveStatus}</p>}
      {checkError && <p className="form-error" role="alert">{checkError}</p>}
      {check && (
        <div className="tw:grid tw:gap-3">
          <ul className="tw:m-0 tw:grid tw:list-none tw:gap-2 tw:p-0" aria-label="Verificação do Flow">
            {check.items.map((item) => <CheckLine key={item.check} item={item} />)}
          </ul>
          {canPublish && (
            <div className="tw:grid tw:gap-2">
              <p className="whatsapp-note">Após a publicação na Meta, este Flow não poderá ser editado. Salve o START para vinculá-lo ao município.</p>
              <Button variant="outline" className="tw:justify-self-start" onClick={() => void start.publish()} disabled={busy || registering || checking}>
                {start.publishing ? "Publicando..." : "Confirmar publicação na Meta"}
              </Button>
            </div>
          )}
          {check.canRegisterKey && (
            <Button variant="outline" className="tw:justify-self-start" onClick={() => void start.registerKey()} disabled={registering || checking}>
              {registering ? "Cadastrando..." : "Cadastrar a chave no número"}
            </Button>
          )}
        </div>
      )}
    </IntegrationCard>
  );
}
