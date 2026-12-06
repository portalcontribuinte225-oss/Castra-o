import { useState } from "react";
import { isAuthCode, validateNewPassword } from "../../../shared/auth-contract.js";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { authFieldStyle, authFormStyle, authLabelStyle } from "./auth-form-styles";
import type { AuthChallenge, SessionUser } from "./auth-types";
import { useAuthChallengeClock } from "./use-auth-challenge-clock";
import { useAuthOperation } from "./use-auth-operation";

export function AccreditedFirstAccess({ municipalityId, initialEmail, onSession, onBack }: {
  municipalityId: string; initialEmail: string; onSession: (user: SessionUser) => void; onBack: () => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [challenge, setChallenge] = useState<AuthChallenge | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const clock = useAuthChallengeClock(challenge);
  const operation = useAuthOperation(municipalityId);

  async function sendCode() {
    if (busy || !municipalityId || !email.trim() || clock.retryIn) return;
    const request = operation.begin();
    setBusy(true); setError("");
    try {
      const result = await api.startAccreditedAccess(municipalityId, email, request);
      if (request.isCurrent()) { setChallenge(result); setCode(""); }
    } catch (failure) {
      if (request.isCurrent()) setError(apiErrorMessage(failure, "Não foi possível solicitar o código."));
    } finally { if (request.isCurrent()) setBusy(false); }
  }

  async function confirm() {
    if (!challenge || busy || !clock.expiresIn) return;
    const issue = validateNewPassword(password) || (password !== confirmation ? "As senhas devem ser iguais." : "");
    if (issue) { setError(issue); return; }
    const request = operation.begin();
    setBusy(true); setError("");
    try {
      const user = await api.finishAccreditedAccess({ municipalityId, challengeId: challenge.challengeId, code, password }, request);
      if (request.isCurrent()) onSession(user);
    } catch (failure) {
      if (request.isCurrent()) setError(apiErrorMessage(failure, "Não foi possível concluir o primeiro acesso."));
    } finally { if (request.isCurrent()) setBusy(false); }
  }

  return <form className={authFormStyle} onSubmit={(event) => { event.preventDefault(); void (challenge ? confirm() : sendCode()); }}>
    {!municipalityId ? <p role="alert">Selecione o município do credenciamento na página.</p> : !challenge ? <>
      <p className="tw:m-0 tw:text-ui-muted">Use o e-mail informado no credenciamento deferido.</p>
      <label className={authFieldStyle}><span className={authLabelStyle}>E-mail cadastrado</span>
        <Input value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" type="email" required maxLength={254} disabled={busy} />
      </label>
      <Button type="submit" disabled={busy || !email.trim()}>Enviar código</Button>
    </> : <>
      <p role="status" className="tw:m-0">Se houver um credenciamento deferido para este e-mail, você receberá um código.</p>
      <label className={authFieldStyle}><span className={authLabelStyle}>Código recebido</span>
        <Input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} autoComplete="one-time-code" inputMode="numeric" required disabled={busy} />
      </label>
      <label className={authFieldStyle}><span className={authLabelStyle}>Nova senha</span>
        <Input value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" type="password" required disabled={busy} />
      </label>
      <label className={authFieldStyle}><span className={authLabelStyle}>Confirmar senha</span>
        <Input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" type="password" required disabled={busy} />
      </label>
      <Button type="submit" disabled={busy || !isAuthCode(code) || !password || !confirmation || !clock.expiresIn}>Definir senha e entrar</Button>
      <Button type="button" variant="outline" disabled={busy || Boolean(clock.retryIn)} onClick={() => void sendCode()}>
        {clock.retryIn ? `Reenviar em ${clock.retryIn}s` : "Reenviar código"}
      </Button>
    </>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <Button type="button" variant="outline" onClick={onBack}>Voltar</Button>
  </form>;
}
