import { useState } from "react";
import { receptionIntake } from "../../../shared/request-reception-contract.js";
import { formatCpf, isValidCpf } from "../../utils";
import { Input } from "../../components/input";
import type { AnyRecord } from "../../types";
import type { IntakeCheck } from "./process-types";

const blank = { cpf: "", documentsChecked: false, phoneChecked: false };

export function useWhatsappIntake(request: AnyRecord) {
  const intake = receptionIntake(request);
  const [draft, setDraft] = useState<{ id: string; value: IntakeCheck }>();
  const value = draft && draft.id === request.id ? draft.value : blank;
  function update(patch: Partial<IntakeCheck>) {
    setDraft({ id: request.id, value: { ...value, ...patch } });
  }
  const clear = () => setDraft(undefined);
  const status = intake?.checkedAt ? "Conferidos na recepção" : "Conferir na recepção";
  const validCpf = isValidCpf(value.cpf);
  const ready = value.documentsChecked && (!intake?.needsCpf || (validCpf && value.phoneChecked));
  function fields(editable: boolean) {
    if (!intake || intake.checkedAt) return null;
    return <div className="tw:grid tw:gap-2 tw:text-sm">
      <strong>Pedido pelo WhatsApp · Conferência na recepção</strong>
      <span>{intake.needsCpf ? "CPF do tutor · " : ""}{intake.documents.join(" · ")}</span>
      {editable && <>
        {intake.needsCpf && <>
          <label className="tw:grid tw:gap-1 tw:max-w-64">CPF de {request.tutor || request.tutor_name}
            <Input inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" maxLength={14}
              aria-required="true" value={formatCpf(value.cpf)} onChange={event => update({ cpf: event.target.value.replace(/\D/g, "").slice(0, 11) })} />
            {value.cpf.length === 11 && !validCpf && <span className="field-error-message">Confira o CPF.</span>}
          </label>
          <label className="tw:flex tw:items-center tw:gap-2"><input type="checkbox" checked={value.phoneChecked}
            onChange={event => update({ phoneChecked: event.target.checked })} />Confirmei com o tutor que o celular {request.phone} é dele.</label>
        </>}
        <label className="tw:flex tw:items-center tw:gap-2"><input type="checkbox" checked={value.documentsChecked}
          onChange={event => update({ documentsChecked: event.target.checked })} />Conferi os documentos apresentados.</label>
        <small>{ready ? "Clique em Registrar chegada na linha do animal para salvar." : "Conclua a conferência para registrar a chegada."}</small>
      </>}
    </div>;
  }
  return { intake, status, fields, ready, value, clear };
}
