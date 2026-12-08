import React, { useEffect, useState } from "react";
import { isAccreditedRole } from "../../../shared/access-request-contract.js";
import { api } from "../../api";
import type { DocumentReplacementResult } from "../../api";
import type { AnyRecord } from "../../types";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { TutorProfileDialog } from "./tutor-profile";
import { PasswordChangeForm } from "./password-change-form";
import { tutorDetailsPayload } from "../tutor-data/tutor-data";
import type { SessionUser } from "./auth-types";
import { RegisteredAnimalsView } from "../registered-animals/registered-animals-view";
import { RegisteredRequestWorkspace } from "../registered-animals/registered-request-workspace";
import type { RequirementBuilder } from "../registered-animals/registered-request-workspace";
import type { TutorRequestFormInput } from "../registered-animals/registered-request-workspace";
import type { ProcedureIntent } from "../registered-animals/procedure-intent";
import { AnimalServiceWorkspace } from "../animal-services/animal-service-workspace";
import type { AnimalServiceSelection } from "../animal-services/animal-service-workspace";
import type { AnimalHistory, AnimalService, AnimalSummary } from "../animal-services/animal-service-types";

enum TutorAreaTab { REQUESTS = "requests", ANIMALS = "animals", FORM = "form", SERVICE = "service", PROFILE = "profile" }

function useTutorRequests(enabled: boolean) {
  const [requests, setRequests] = useState<AnyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true); setError("");
    api.getRequests().then((rows) => { if (!cancelled) setRequests(rows); })
      .catch(() => { if (!cancelled) setError("Não foi possível carregar suas solicitações."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt, enabled]);
  function replaceDocument(requestId: string, attachmentId: string, result: DocumentReplacementResult) {
    setRequests((current) => current.map((request) => request.id === requestId ? {
      ...request, documentStage: result.documentStage, updated_at: result.updated_at,
      documents: request.documents.map((document: AnyRecord) => document?.attachmentId === attachmentId ? result.document : document),
    } : request));
  }
  return { requests, loading, error, retry: () => setAttempt((current) => current + 1), replaceDocument };
}

export function TutorArea({ user, intent, onIntentConsumed, onSession, onLogout, renderRequests, renderForm, downloadRecordPdf, createRequirement }: { user: SessionUser; intent?: ProcedureIntent | null; onIntentConsumed: () => void; onSession: (user: SessionUser) => void; onLogout: () => void; renderRequests: (requests: AnyRecord[], replaceDocument: (requestId: string, attachmentId: string, result: DocumentReplacementResult) => void) => React.ReactNode; renderForm: (input: TutorRequestFormInput) => React.ReactNode; downloadRecordPdf: (record: AnimalHistory) => Promise<void>; createRequirement: RequirementBuilder }) {
  const accredited = isAccreditedRole(user.role);
  const [tab, setTab] = useState(intent && !accredited ? TutorAreaTab.ANIMALS : TutorAreaTab.REQUESTS);
  const [animalId, setAnimalId] = useState<string | undefined>();
  const [serviceSelection, setServiceSelection] = useState<AnimalServiceSelection | null>(null);
  const [listVersion, setListVersion] = useState(0);
  const [profileTrigger, setProfileTrigger] = useState<HTMLButtonElement | null>(null);
  const [changePassword, setChangePassword] = useState(false);
  const state = useTutorRequests(tab === TutorAreaTab.REQUESTS);
  const intentKey = intent ? JSON.stringify([intent.municipalityId, intent.scheduleSelection, intent.requestTypeId]) : "";
  useEffect(() => { if (intentKey && !accredited) setTab(TutorAreaTab.ANIMALS); }, [intentKey, accredited]);
  function openForm(id?: string) { setAnimalId(id); setTab(TutorAreaTab.FORM); }
  function openService(animal: AnimalSummary, service: AnimalService) { setServiceSelection({ animal, service }); setTab(TutorAreaTab.SERVICE); }
  return <main className={`tutor-access-shell${tab === TutorAreaTab.FORM ? " tutor-access-shell--form" : ""}`}>
    <header className="tutor-access-header">
      <div><h1 className="tw:m-0 tw:text-2xl">Olá, {user.name}</h1><p className="tw:m-0 tw:text-ui-muted">{user.municipalityName || "Área do tutor"}</p></div>
      <Button variant="outline" onClick={onLogout}>Sair</Button>
    </header>
    <nav className="tutor-access-nav" aria-label={accredited ? "Área do credenciado" : "Área do tutor"}>
      {!accredited && <Button variant="menu" aria-current={tab === TutorAreaTab.ANIMALS || tab === TutorAreaTab.FORM || tab === TutorAreaTab.SERVICE || undefined} onClick={() => setTab(TutorAreaTab.ANIMALS)}>Meus animais</Button>}
      <Button variant="menu" aria-current={tab === TutorAreaTab.REQUESTS || undefined} onClick={() => setTab(TutorAreaTab.REQUESTS)}>Minhas solicitações</Button>
      {accredited ? <Button variant="menu" aria-current={tab === TutorAreaTab.PROFILE || undefined} onClick={() => setTab(TutorAreaTab.PROFILE)}>Meus dados</Button>
        : <Button variant="menu" aria-haspopup="dialog" onClick={(event) => setProfileTrigger(event.currentTarget)}>Meu perfil</Button>}
    </nav>
    {tab === TutorAreaTab.ANIMALS && <RegisteredAnimalsView key={listVersion} onSelect={openForm} onNew={() => openForm()} onService={openService} />}
    {tab === TutorAreaTab.SERVICE && serviceSelection && <AnimalServiceWorkspace selection={serviceSelection} onBack={() => setTab(TutorAreaTab.ANIMALS)} downloadRecordPdf={downloadRecordPdf} />}
    {tab === TutorAreaTab.FORM && <RegisteredRequestWorkspace key={animalId || "new"} animalId={animalId} municipalityId={user.municipalityId || ""} intent={intent || null} renderForm={renderForm} createRequirement={createRequirement}
      backLabel={accredited ? "Voltar às solicitações" : undefined}
      onBack={() => setTab(accredited ? TutorAreaTab.REQUESTS : TutorAreaTab.ANIMALS)} onComplete={() => { onIntentConsumed(); setListVersion((current) => current + 1); state.retry(); }} />}
    {tab === TutorAreaTab.PROFILE && <Card as="section" className="tw:grid tw:justify-items-start tw:gap-3 tw:p-5">
      <h2 className="tw:m-0">Meus dados</h2>
      <dl className="tw:m-0 tw:grid tw:grid-cols-[auto_1fr] tw:gap-x-5 tw:gap-y-2">
        <dt>Nome</dt><dd className="tw:m-0">{user.name}</dd>
        <dt>E-mail</dt><dd className="tw:m-0">{user.email}</dd>
        <dt>Município</dt><dd className="tw:m-0">{user.municipalityName}</dd>
      </dl>
      <Button variant="outline" onClick={() => setChangePassword(true)}>Alterar senha</Button>
    </Card>}
    {changePassword && <PasswordChangeForm modal external onChanged={(renewed) => { onSession(renewed); setChangePassword(false); }} onCancel={() => setChangePassword(false)} />}
    {profileTrigger && <TutorProfileDialog returnFocus={profileTrigger} onClose={() => setProfileTrigger(null)}
      onSaved={(profile, renewedUser) => onSession(renewedUser ?? { ...user, ...tutorDetailsPayload(profile) })} />}
    {tab === TutorAreaTab.REQUESTS && <>
      {accredited && <div className="tw:flex tw:justify-end"><Button onClick={() => openForm()}>Nova solicitação</Button></div>}
      {state.loading ? <p role="status">Carregando suas solicitações...</p>
        : state.error ? <Card className="tw:grid tw:justify-items-start tw:gap-3 tw:p-5">
          <p className="form-error" role="alert">{state.error}</p>
          <Button variant="outline" onClick={state.retry}>Tentar novamente</Button>
        </Card>
        : state.requests.length ? renderRequests(state.requests, state.replaceDocument)
        : <Card as="section" className="tw:grid tw:gap-2 tw:p-5">
          <h2 className="tw:m-0">Minhas solicitações</h2>
          <p className="tw:m-0">Nenhuma solicitação vinculada a este acesso.</p>
        </Card>}
    </>}
  </main>;
}
