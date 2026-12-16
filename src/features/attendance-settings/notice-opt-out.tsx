import { useState } from "react";
import { isMobilePhone } from "../../../shared/phone-contract.js";
import { api } from "../../api";
import { Button } from "../../components/button";
import { formatPhone } from "../../utils";

export function NoticeOptOut({ municipalityId, disabled }: { municipalityId: string; disabled: boolean }) {
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState("");

  async function submit() {
    if (!isMobilePhone(phone) || disabled || saving) return;
    if (!confirm) { setConfirm(true); return; }
    setSaving(true);
    try {
      const response = await api.cancelWhatsappNotices(municipalityId, phone);
      if (!response.cancelled) throw new Error();
      setResult("Avisos cancelados para o celular final " + phone.slice(-4) + ". Nenhuma mensagem foi enviada.");
      setPhone("");
    } catch {
      setResult("Não foi possível confirmar o cancelamento. Confira o número e tente novamente.");
    } finally {
      setConfirm(false);
      setSaving(false);
    }
  }

  return (
    <details className="tw:mb-4 tw:text-sm">
      <summary className="tw:cursor-pointer tw:font-semibold">Cancelar avisos a pedido do cidadão</summary>
      <p className="form-hint tw:my-2">Use quando a pessoa pedir por outro canal. O pedido e a vaga serão mantidos. Só a pessoa pode reativar pelo WhatsApp.</p>
      <div className="tw:flex tw:flex-wrap tw:items-end tw:gap-2">
        <label className="tw:grid tw:gap-1">Celular com DDD
          <input type="tel" autoComplete="off" placeholder="(00) 00000-0000" disabled={saving || disabled}
            value={phone} onChange={e => { setPhone(formatPhone(e.target.value)); setConfirm(false); setResult(""); }} />
        </label>
        <Button type="button" variant="outline" disabled={saving || disabled || !isMobilePhone(phone)} onClick={() => void submit()}>
          {saving ? "Salvando…" : confirm ? "Confirmar cancelamento" : "Cancelar avisos"}
        </Button>
        {confirm && <Button type="button" disabled={saving} variant="outline" onClick={() => setConfirm(false)}>Voltar</Button>}
      </div>
      {result && <p className="tw:mt-2" role="status">{result}</p>}
    </details>
  );
}
