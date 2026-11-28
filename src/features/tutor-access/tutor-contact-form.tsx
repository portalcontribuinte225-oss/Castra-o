import { useState } from "react";
import type { FormEvent } from "react";
import { ContactKind } from "../../../shared/auth-contract.js";
import { Button } from "../../components/button";
import { ConfigField } from "../../components/ui";
import { formatPhone } from "../../utils";
import { useAuthChallengeClock } from "./use-auth-challenge-clock";
import type { TutorContactKind } from "./auth-types";
import type { useTutorProfile } from "./use-tutor-profile";

interface TutorContactFormProps {
  kind: TutorContactKind;
  savedValue: string;
  state: ReturnType<typeof useTutorProfile>;
  onCancel: () => void;
  onConfirmed: () => void;
}

export function TutorContactForm({ kind, savedValue, state, onCancel, onConfirmed }: TutorContactFormProps) {
  const email = kind === ContactKind.EMAIL;
  const [value, setValue] = useState(email ? savedValue : formatPhone(savedValue));
  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const { expiresIn, retryIn } = useAuthChallengeClock(state.challenge);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state.challenge) {
      if (expiresIn > 0 && await state.confirm(code)) onConfirmed();
    } else if (await state.requestCode(kind, value.trim(), currentPassword)) {
      setCurrentPassword("");
    }
  }

  return <form className="prm-section-block" onSubmit={submit}>
    <h3 className="prm-section-title">{email ? "Confirmar ou alterar e-mail" : "Confirmar ou alterar telefone"}</h3>
    {!state.challenge ? <>
      <ConfigField className="prm-field" autoFocus label={email ? "E-mail que vai receber o código" : "Telefone que vai receber o código"}
        type={email ? "email" : "tel"} autoComplete={email ? "email" : "tel"} required maxLength={email ? 254 : 16}
        value={value} onChange={(text) => setValue(email ? text : formatPhone(text))} disabled={state.saving} />
      <ConfigField className="prm-field" label="Senha atual" type="password" autoComplete="current-password" required
        value={currentPassword} onChange={setCurrentPassword} disabled={state.saving} />
      <p className="prm-muted-note">Seu cadastro muda depois que você confirmar o código.</p>
    </> : <>
      <p>{expiresIn > 0 ? `Digite o código recebido. Ele expira em ${expiresIn}s.` : "O código expirou."}</p>
      <ConfigField key="code" className="prm-field" autoFocus label="Código recebido" inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(text) => setCode(text.replace(/\D/g, ""))}
        disabled={state.saving || expiresIn === 0} />
    </>}
    {state.error && <p className="form-error-msg" role="alert">{state.error}</p>}
    <div className="tutor-auth-actions">
      <Button type="submit" disabled={state.saving || Boolean(state.challenge && (!expiresIn || code.length !== 6))}>
        {state.saving ? "Aguarde..." : state.challenge ? "Confirmar contato" : "Enviar código"}
      </Button>
      {state.challenge && <Button variant="outline" disabled={state.saving || retryIn > 0} onClick={() => { state.cancel(); setCode(""); }}>
        {retryIn > 0 ? `Novo envio em ${retryIn}s` : "Solicitar outro código"}
      </Button>}
      <Button variant="outline" onClick={onCancel} disabled={state.saving}>Cancelar</Button>
    </div>
  </form>;
}
