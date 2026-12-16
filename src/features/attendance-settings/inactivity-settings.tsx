import { AttendanceNotice as N, inactivityError } from "../../../shared/attendance-automation-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { ConfigActiveToggle, ConfigField, ConfigSectionHeader } from "../../components/ui";
import { useAttendanceDraft, type DraftSectionProps } from "./use-attendance-draft";

export function InactivitySettings(props: DraftSectionProps) {
  const { settings, busy } = props;
  const { value: draft, update: setDraft, dirty, cancel, submit } = useAttendanceDraft({
    ...settings.inactivity, warn: settings.messages[N.WARNING].enabled, notify: settings.messages[N.AUTO_CLOSE].enabled,
  }, props);
  const error = inactivityError(draft, draft.warn);

  function toggle(field: "enabled" | "warn" | "businessOnly" | "skipHolidays" | "allowPause" | "notify", label: string) {
    return <ConfigActiveToggle checked={draft[field]} onText={label} offText={label} disabled={busy}
      onChange={(checked: boolean) => setDraft({ ...draft, [field]: checked })} />;
  }

  return (
    <Card className="config-panel wide">
      <ConfigSectionHeader title="Inatividade">{toggle("enabled", "Encerramento automático")}</ConfigSectionHeader>
      <div className="tw:grid tw:gap-4">
        <p className="form-hint">O prazo começa quando a equipe marca “Aguardando cidadão”. Uma resposta interrompe a contagem. A fila não expira.</p>
        <div className="tw:grid tw:gap-4 tw:sm:grid-cols-2">
          <ConfigField type="number" min={1} step={1} label="Tempo de inatividade (minutos)" disabled={busy}
            value={draft.minutes || ""} onChange={(value) => setDraft({ ...draft, minutes: Number(value) })} />
          <ConfigField type="number" min={1} step={1} label="Antecedência do aviso (minutos)" disabled={!draft.warn || busy}
            value={draft.warningMinutes || ""} onChange={(value) => setDraft({ ...draft, warningMinutes: Number(value) })} />
        </div>
        {toggle("businessOnly", "Considerar somente horas úteis")}
        {draft.businessOnly && !settings.hours.enabled && <p className="form-hint">Ative o expediente em Horários para limitar a contagem. Até lá, valem as horas corridas.</p>}
        {toggle("skipHolidays", "Desconsiderar feriados e recessos")}
        {toggle("allowPause", "Permitir que o atendente pause o prazo")}
        {toggle("warn", "Enviar aviso prévio")}
        {toggle("notify", "Enviar mensagem de encerramento")}
        <p className="form-hint">Os dois avisos também podem ser configurados em Mensagens automáticas. A verificação ocorre a cada cinco minutos.</p>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="tw:flex tw:flex-wrap tw:gap-2">
          <Button disabled={!!error || busy} onClick={() => void submit({ section: "inactivity", data: draft })}>
            {busy ? "Salvando…" : "Salvar alterações"}
          </Button>
          {dirty && <Button variant="outline" disabled={busy} onClick={cancel}>Cancelar</Button>}
        </div>
      </div>
    </Card>
  );
}
