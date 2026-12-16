import { NotificationChannel } from "../../../shared/notification-contract.js";
import { IntegrationStatusBadge } from "../../components/integration-card";
import { PanelHeader } from "../../components/ui";
import { MessageContractCard } from "../message-contract/message-contract-card";
import { useMessageContract } from "../message-contract/use-message-contract";
import { useWhatsappCredentials } from "./use-whatsapp-credentials";
import { useWhatsappStart } from "./use-whatsapp-start";
import { useWhatsappTemplates } from "./use-whatsapp-templates";
import { WhatsappCredentials } from "./whatsapp-credentials";
import { ChatCalendar } from "./chat-calendar";
import { WhatsappStartCard } from "./whatsapp-start-card";
import { WhatsappTemplatesPanel } from "./whatsapp-templates-panel";

// WhatsApp tab of the integrations area: whether the municipality's key is in the server, the credentials with the send test and the
// START with its Flow (the master's), the contract (its switch is the master's) and the templates (whoever has the permission switches
// the message types).
export function WhatsappIntegrationTab({ municipalityId, master, readOnly }: { municipalityId: string; master: boolean; readOnly: boolean }) {
  const credentials = useWhatsappCredentials(municipalityId, master);
  const start = useWhatsappStart(municipalityId, credentials);
  const contract = useMessageContract(NotificationChannel.WHATSAPP, municipalityId);
  const canSync = master && credentials.canSync;
  const templates = useWhatsappTemplates(municipalityId, canSync);
  return (
    <div className="config-panel wide">
      <PanelHeader title="WhatsApp" aside={credentials.ready && <IntegrationStatusBadge integrated={credentials.integrated} />} />
      <div className="tw:grid tw:gap-3">
        {master
          ? <WhatsappCredentials municipalityId={municipalityId} credentials={credentials} />
          : <p className="whatsapp-note">A conexão com o WhatsApp (credenciais e teste de envio) é configurada pela administração da plataforma.</p>}
        {master && municipalityId && <WhatsappStartCard start={start} ready={credentials.ready} />}
        {master && credentials.ready && municipalityId && start.enabled && !start.flowId && !start.changed &&
          <ChatCalendar key={municipalityId} municipalityId={municipalityId} />}
        {municipalityId && <MessageContractCard contract={contract} master={master} />}
        <WhatsappTemplatesPanel municipalityId={municipalityId} master={master} readOnly={readOnly} canSync={canSync} templates={templates} />
      </div>
    </div>
  );
}
