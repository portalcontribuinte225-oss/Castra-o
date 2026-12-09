import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { api } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigActiveToggle, ConfigField, PanelHeader } from "../../components/ui";
import { aiProviderOptions, initialAiSettings } from "../../domain";
import type { AnyRecord } from "../../types";

interface DocumentAiSettingsProps {
  municipalityId: string;
  aiSettings: AnyRecord;
  setAiSettings: Dispatch<SetStateAction<AnyRecord>>;
  aiConfigStatus: "ready" | "error" | "unselected" | "loading";
  retryAiConfig: () => void;
  canManageIntegrationCredentials: boolean;
}

export function DocumentAiSettings({
  municipalityId, aiSettings, setAiSettings, aiConfigStatus, retryAiConfig, canManageIntegrationCredentials,
}: DocumentAiSettingsProps) {
  const [aiSaveStatus, setAiSaveStatus] = useState("");
  const selectedAiProvider = aiSettings.provider || "OpenAI";
  const selectedAiProviderConfig = aiProviderOptions[selectedAiProvider] || aiProviderOptions.OpenAI;
  const selectedAiModels = selectedAiProviderConfig.models || [];
  const selectedAiModel = selectedAiModels.includes(aiSettings.model) ? aiSettings.model : selectedAiModels[0] || "";

  async function saveAiCredentials() {
    const nextSettings = {
      active: Boolean(aiSettings.active),
      provider: selectedAiProvider,
      model: selectedAiModel,
      ...(canManageIntegrationCredentials && { apiKey: aiSettings.apiKey || "" }),
    };
    setAiSaveStatus(nextSettings.active ? "Testando chave e salvando configuração..." : "Salvando configuração...");
    try {
      const saved = await api.setConfig("ai", nextSettings, municipalityId);
      const publicSettings = {
        ...nextSettings,
        ...(saved?.value || {}),
        apiKey: "",
        hasApiKey: Boolean(saved?.value?.hasApiKey),
      };
      setAiSettings(publicSettings);
      setAiSaveStatus("Configuração salva com sucesso.");
    } catch (err: any) {
      setAiSaveStatus(`Não foi possível salvar: ${err.message}`);
    }
  }

  async function clearAiCredentials() {
    setAiSaveStatus("Removendo chave...");
    try {
      const saved = await api.setConfig("ai", { clearApiKey: true }, municipalityId);
      setAiSettings({ ...initialAiSettings, ...saved.value });
      setAiSaveStatus("Chave removida.");
    } catch (err: any) {
      setAiSaveStatus(`Não foi possível remover a chave: ${err.message}`);
    }
  }

  return (
    <div className="config-panel wide">
      <PanelHeader title="IA externa para documentos" />
      {aiConfigStatus !== "ready" ? (
        <Card className="tw:grid tw:justify-items-start tw:gap-3 tw:p-4">
          {aiConfigStatus === "error" ? (
            <>
              <p role="alert" className="tw:m-0">Não foi possível carregar a configuração de IA.</p>
              <Button variant="outline" onClick={retryAiConfig}>Tentar novamente</Button>
            </>
          ) : (
            <p role="status" className="tw:m-0">
              {aiConfigStatus === "unselected" ? "Selecione um município para configurar a IA." : "Carregando a configuração de IA…"}
            </p>
          )}
        </Card>
      ) : <div className="tw:grid tw:items-start tw:gap-3 tw:lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card as="article" className="tw:grid tw:min-w-0 tw:content-start tw:gap-3 tw:p-4">
          <ConfigActiveToggle
            checked={Boolean(aiSettings.active)}
            onChange={(checked) => setAiSettings((current: AnyRecord) => ({ ...current, active: checked }))}
            onText="Ativa"
            offText="Inativa"
          />
          <p className={aiSettings.hasApiKey && aiSettings.keyValid ? "sms-status confirmed" : "sms-status"}>
            {!aiSettings.hasApiKey
              ? "Token não configurado."
              : aiSettings.keyValid && aiSettings.lastValidatedAt
                ? `Chave válida — testada em ${new Date(aiSettings.lastValidatedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
                : "Chave ainda não testada."}
          </p>
          {Boolean(aiSettings.callCount) && aiSettings.lastUsedAt && (
            <p className="sms-status">
              {aiSettings.callCount} validações realizadas — última em {new Date(aiSettings.lastUsedAt).toLocaleDateString("pt-BR")}
            </p>
          )}
          <label className="field">
            <span>Provedor</span>
            <select
              value={selectedAiProvider}
              onChange={(event) => {
                const provider = event.target.value;
                setAiSettings((current: AnyRecord) => ({
                  ...current,
                  provider,
                  model: aiProviderOptions[provider]?.models?.[0] || "",
                }));
              }}
            >
              {Object.keys(aiProviderOptions).map((provider) => (
                <option key={provider} value={provider}>{provider}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Modelo</span>
            <select value={selectedAiModel} onChange={(event) => setAiSettings((current: AnyRecord) => ({ ...current, model: event.target.value }))}>
              {selectedAiModels.map((model: string) => (
                <option key={model} value={model}>{model}</option>
              ))}
            </select>
          </label>
        </Card>
        <Card as="article" className="tw:grid tw:min-w-0 tw:gap-3 tw:p-4">
          <h3 className="tw:m-0 tw:text-sm tw:font-semibold tw:text-ui-ink">Como a IA será usada</h3>
          <div className="tw:grid tw:gap-2 tw:text-sm tw:text-ui-text">
            <p className="tw:m-0">
              Ao anexar um documento, a IA usa os critérios cadastrados no tipo de documento (obrigatórios e de recusa)
              para decidir se o arquivo condiz com o solicitado.
            </p>
            <p className="tw:m-0">
              Com a IA inativa, o arquivo fica apenas anexado e segue para conferência manual, sem análise automática.
            </p>
          </div>
          {canManageIntegrationCredentials && <ConfigField
            label="Token / chave API"
            value={aiSettings.apiKey}
            type="password"
            name="ai-provider-api-key"
            autoComplete="new-password"
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            placeholder={`Cole a chave da ${selectedAiProvider}`}
            onChange={(apiKey) => setAiSettings((current: AnyRecord) => ({ ...current, apiKey }))}
          />}
          {canManageIntegrationCredentials && selectedAiProviderConfig.keyUrl && (
            <a
              className="tw:inline-flex tw:min-h-10 tw:items-center tw:justify-center tw:rounded-full tw:border tw:border-solid tw:border-[color:var(--ui-border-strong)] tw:bg-[var(--selected-bg)] tw:px-3.5 tw:text-center tw:text-[0.85rem] tw:font-semibold tw:text-[color:var(--selected-ink)] tw:no-underline tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent"
              href={selectedAiProviderConfig.keyUrl}
              target="_blank"
              rel="noreferrer"
            >
              Criar ou acessar chave da {selectedAiProvider}
            </a>
          )}
          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
            <Button onClick={saveAiCredentials}>
              Salvar configuração
            </Button>
            {canManageIntegrationCredentials && aiSettings.hasApiKey && (
              <Button variant="outline" onClick={clearAiCredentials}>
                Remover chave
              </Button>
            )}
          </div>
          {aiSaveStatus && <p className={aiSaveStatus.includes("sucesso") || aiSaveStatus === "Chave removida." ? "sms-status confirmed" : "sms-status"}>{aiSaveStatus}</p>}
        </Card>
      </div>}
    </div>
  );
}
