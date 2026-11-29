import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { MapPin, Navigation, PawPrint, Mail, Phone } from "lucide-react";
import { HeroCard } from "./hero-card";
import { usePublicHomeMetrics } from "./use-public-home-metrics";
import { PUBLIC_PHONE_QUERY, REQUEST_ACCESS_SERVICE, publicHomeServices, PublicMenuButton, PublicServiceButtons, PublicServicesMenu } from "./public-services-menu";
import { useBackLayer } from "../public-navigation/use-back-layer";
import type { AnyRecord } from "../../types";
import { CONFIG_KEYS, getNextUpcomingMutirao, initialAiSettings, normalizeRequest, normalizeScheduleDay, parseScheduleDate, RequestType } from "../../domain";
import { Button } from "../../components/button";
import { useMediaQuery } from "../../components/use-media-query";
import { createRequestDocumentDataUrl } from "../municipal-documents/request-document-pdf";
import { isPubliclyTrackableRequest, normalizeRequestProtocol } from "../../../shared/request-access-contract.js";
import { useNeighborhoodCatalog } from "../neighborhoods/use-neighborhood-catalog";
import { RequestDoneCard } from "../request-requester/request-done-card";
import { AuthEntry } from "../tutor-access/auth-entry";
import { AuthEntryOrigin, authEntryKey, createAuthEntryContext } from "../tutor-access/auth-entry-context";
import type { AuthEntryContext } from "../tutor-access/auth-entry-context";
import { SharedAdoptionState } from "../adoption-share/use-shared-adoption";
import { mergeScheduleDaysWithRules } from "../schedule-picker/schedule-days";
import { MunicipalitySelectorChip, MutiraoBanner } from "./public-home-controls";
import { PublicAdoptions } from "./public-adoptions";
import { PwaInstallPrompt } from "./pwa-install-prompt";
import type { ComponentType } from "react";

const GUEST_USER = { role: "guest", name: "", email: "", cpf: "", phone: "" };

const PublicAccessRequestForm = lazy(() => import("../access-request/public-access-request-form")
  .then(({ PublicAccessRequestForm }) => ({ default: PublicAccessRequestForm })));
const PublicRequestTracking = lazy(() => import("../request-access/public-request-tracking")
  .then(({ PublicRequestTracking }) => ({ default: PublicRequestTracking })));
const PublicReportPanel = lazy(() => import("../complaint/public-report-panel")
  .then(({ PublicReportPanel }) => ({ default: PublicReportPanel })));

export function PublicHome({
  RequestForm, onLogin, accessLink = null, onProcedureIntent, onAccessRequest,
  adoptionAnimals = [], sharedAdoption = null, onInterestSent,
  municipalities = [], selectedMunicipalityId = "", onMunicipalitySelect,
  createRequest, scheduleDays = [], requestTypes = [], documentTypes = [], speciesOptions = [],
  sizeOptions = [], breeds = [], aiSettings = initialAiSettings, onRequestCreated,
}: AnyRecord & { RequestForm: ComponentType<AnyRecord> }) {
  const [authEntry, setAuthEntry] = useState<AuthEntryContext | null>(null);
  const [authEntryError, setAuthEntryError] = useState("");
  const [activePublicService, setActivePublicService] = useState<string | null>(accessLink ? REQUEST_ACCESS_SERVICE : null);
  const [trackingPrefill, setTrackingPrefill] = useState<{ municipalityId: string; protocol: string } | null>(null);
  const initialProtocol = trackingPrefill?.municipalityId === selectedMunicipalityId ? trackingPrefill.protocol : "";
  const [procedurePrefill, setProcedurePrefill] = useState<AnyRecord | null>(null);
  const [publicServiceDone, setPublicServiceDone] = useState<AnyRecord | null>(null);
  const [publicServiceScheduleDays, setPublicServiceScheduleDays] = useState(scheduleDays);
  const [publicServiceScheduleRules, setPublicServiceScheduleRules] = useState([]);
  const [publicServiceRequestTypes, setPublicServiceRequestTypes] = useState(requestTypes);
  const [publicServiceDocumentTypes, setPublicServiceDocumentTypes] = useState(documentTypes);
  const [publicServiceSpeciesOptions, setPublicServiceSpeciesOptions] = useState(speciesOptions);
  const [publicServiceSizeOptions, setPublicServiceSizeOptions] = useState(sizeOptions);
  const [publicServiceBreeds, setPublicServiceBreeds] = useState(breeds);
  const phoneLayout = useMediaQuery(PUBLIC_PHONE_QUERY);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const adoptionSectionRef = useRef(null);
  // A shared adoption link lands on the adoption section, where its animal or its notice is.
  const sharedAdoptionState = sharedAdoption?.state || SharedAdoptionState.NONE;
  useEffect(() => {
    if (sharedAdoptionState === SharedAdoptionState.NONE || sharedAdoptionState === SharedAdoptionState.LOADING) return;
    adoptionSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [sharedAdoptionState]);
  const publicMunicipalityRef = useRef(selectedMunicipalityId);
  publicMunicipalityRef.current = selectedMunicipalityId;
  useEffect(() => { setPublicServiceDone(null); setProcedurePrefill(null); setAuthEntry(null); setAuthEntryError(""); }, [selectedMunicipalityId]);
  useEffect(() => {
    if (!phoneLayout) setMenuOpen(false);
  }, [phoneLayout]);
  // The phone's back closes the ☰ menu, the sign-in and the open service before it leaves the site.
  useBackLayer(Boolean(activePublicService), closePublicService);
  useBackLayer(menuOpen, () => setMenuOpen(false));
  useBackLayer(Boolean(authEntry), closeAuthEntry);

  useEffect(() => {
    setPublicServiceScheduleDays(scheduleDays);
    setPublicServiceRequestTypes(requestTypes);
    setPublicServiceDocumentTypes(documentTypes);
    setPublicServiceSpeciesOptions(speciesOptions);
    setPublicServiceSizeOptions(sizeOptions);
    setPublicServiceBreeds(breeds);
  }, [scheduleDays, requestTypes, documentTypes, speciesOptions, sizeOptions, breeds]);

  useEffect(() => {
    if (!selectedMunicipalityId) return;
    api.getSchedule(selectedMunicipalityId)
      .then((days) => setPublicServiceScheduleDays(days.map(normalizeScheduleDay).sort((left, right) => parseScheduleDate(left.date) - parseScheduleDate(right.date))))
      .catch(console.error);
    api.getConfig(CONFIG_KEYS.scheduleRules, selectedMunicipalityId).then((value) => { if (Array.isArray(value)) setPublicServiceScheduleRules(value); }).catch(() => {});
    api.getConfig(CONFIG_KEYS.requestTypes, selectedMunicipalityId).then((value) => { if (Array.isArray(value)) setPublicServiceRequestTypes(value); }).catch(() => {});
    api.getConfig(CONFIG_KEYS.documentTypes, selectedMunicipalityId).then((value) => { if (Array.isArray(value)) setPublicServiceDocumentTypes(value); }).catch(() => {});
    api.getConfig(CONFIG_KEYS.species, selectedMunicipalityId).then((value) => { if (Array.isArray(value)) setPublicServiceSpeciesOptions(value); }).catch(() => {});
    api.getConfig(CONFIG_KEYS.sizes, selectedMunicipalityId).then((value) => { if (Array.isArray(value)) setPublicServiceSizeOptions(value); }).catch(() => {});
    api.getConfig(CONFIG_KEYS.breeds, selectedMunicipalityId).then((value) => { if (Array.isArray(value)) setPublicServiceBreeds(value); }).catch(() => {});
  }, [selectedMunicipalityId]);

  const activeMunicipality = selectedMunicipalityId ? municipalities.find((m) => m.id === selectedMunicipalityId) : null;
  const publicHomeMetrics = usePublicHomeMetrics(activePublicService ? "" : activeMunicipality?.id ?? "");
  const activePublicServiceDetails = publicHomeServices.find((service) => service.id === activePublicService) || null;
  const effectivePublicServiceScheduleDays = mergeScheduleDaysWithRules(publicServiceScheduleDays, publicServiceScheduleRules);
  const nextMutirao = getNextUpcomingMutirao(effectivePublicServiceScheduleDays);

  function openAuthEntry(origin: AuthEntryOrigin) {
    const context = createAuthEntryContext(origin, selectedMunicipalityId);
    if (!context || (origin !== AuthEntryOrigin.STAFF && (!activeMunicipality || activeMunicipality.active === false))) { setAuthEntryError("Selecione o município na página."); return; }
    setAuthEntryError("");
    if (origin === AuthEntryOrigin.REGISTERED_ANIMAL) onProcedureIntent({ municipalityId: selectedMunicipalityId, schedule: procedurePrefill?.schedule || "", requestTypeId: procedurePrefill?.requestType || "" });
    else onProcedureIntent(null);
    setAuthEntry(context);
  }

  function scrollToAdoption() {
    if (activePublicService) setActivePublicService(null);
    adoptionSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // A service opens, ends and closes at the top of the page, where its form or its confirmation is.
  function scrollPublicPageToTop() {
    window.scrollTo({ top: 0 });
  }

  function openPublicService(serviceId: string) {
    setTrackingPrefill(null);
    setProcedurePrefill(null);
    setPublicServiceDone(null);
    setActivePublicService(serviceId);
    scrollPublicPageToTop();
  }

  function joinMutirao() {
    setProcedurePrefill(nextMutirao ? { schedule: nextMutirao.date } : null);
    setPublicServiceDone(null);
    setActivePublicService("procedure_form");
    scrollPublicPageToTop();
  }

  function trackCreatedRequest(protocol: string) {
    openPublicService(REQUEST_ACCESS_SERVICE);
    setTrackingPrefill({ municipalityId: selectedMunicipalityId, protocol });
  }

  function closePublicService() {
    setActivePublicService(null);
    setTrackingPrefill(null);
    setProcedurePrefill(null);
    setPublicServiceDone(null);
    scrollPublicPageToTop();
  }

  function closeAuthEntry() {
    onProcedureIntent(null);
    setAuthEntry(null);
  }

  function selectFromMenu(serviceId: string) {
    setMenuOpen(false);
    openPublicService(serviceId);
  }

  function enterFromMenu() {
    setMenuOpen(false);
    openAuthEntry(AuthEntryOrigin.STAFF);
  }

  const publicFooterItems = [
    { label: "Contato", value: activeMunicipality?.contact, icon: Phone },
    { label: "Email", value: activeMunicipality?.email, icon: Mail },
    { label: "Endereço", value: activeMunicipality?.address, icon: MapPin },
    { label: "CEP", value: activeMunicipality?.cep, icon: Navigation },
  ].filter((item) => String(item.value || "").trim());
  const procedureService = activePublicService === "procedure_form";
  const neighborhoodCatalog = useNeighborhoodCatalog(procedureService ? selectedMunicipalityId : "");
  const requestFormOpen = procedureService && selectedMunicipalityId && !publicServiceDone;
  return (
    <main className={`login-page${requestFormOpen ? " login-page--request" : ""}`}>
      <div className="public-topbar">
        <div className="public-topbar-brand">
          {activeMunicipality?.brasao ? (
            <img src={activeMunicipality.brasao} alt={`Brasão ${activeMunicipality.name}`} className="brand-brasao" />
          ) : (
            <div className="brand-mark"><PawPrint size={20} /></div>
          )}
          <div className="tw:min-w-0">
            <strong>{activeMunicipality ? `Prefeitura de ${activeMunicipality.name}` : "Sistema municipal"}</strong>
            {activeMunicipality?.department_name && (
              <span className="public-topbar-department">{activeMunicipality.department_name}</span>
            )}
            {municipalities.length > 0 && (
              <MunicipalitySelectorChip
                municipalities={municipalities}
                selectedMunicipalityId={selectedMunicipalityId}
                onSelect={onMunicipalitySelect}
                compact={!!selectedMunicipalityId}
              />
            )}
          </div>
          {activeMunicipality?.department_logo && (
            <img src={activeMunicipality.department_logo} alt="Logo do órgão" className="public-topbar-logo" />
          )}
        </div>
        {phoneLayout ? (
          <PublicMenuButton ref={menuTriggerRef} expanded={menuOpen} onClick={() => setMenuOpen(true)} />
        ) : (
          <nav className="public-topbar-nav" aria-label="Serviços públicos">
            <PublicServiceButtons
              services={publicHomeServices}
              activeServiceId={activePublicService}
              onSelect={openPublicService}
              onEnter={() => openAuthEntry(AuthEntryOrigin.STAFF)}
            />
          </nav>
        )}
      </div>

      {authEntryError && <p className="form-error" role="alert">{authEntryError}</p>}

      {activePublicService ? (
        <section className="public-service-workspace">
          <aside className="public-service-rail">
            <HeroCard
              variant={requestFormOpen ? "request" : "service"}
              onGoToAdoption={scrollToAdoption}
              onPublicRequest={() => openPublicService("procedure_form")}
            />
          </aside>

          <section className={`public-service-panel${publicServiceDone ? " public-service-panel--success" : ""}`}>
            {(!procedureService || !selectedMunicipalityId || !neighborhoodCatalog.ready) && (
              <div className="public-service-panel-header">
                <h2>{activePublicServiceDetails?.label || "Serviço"}</h2>
                {!publicServiceDone && <Button variant="outline" className="tw:shrink-0" onClick={closePublicService}>Voltar ao início</Button>}
              </div>
            )}

            <Suspense fallback={<p role="status">Carregando serviço...</p>}>
              {publicServiceDone ? (
                <RequestDoneCard
                  protocol={publicServiceDone.protocol}
                  followUp={(publicServiceDone.workflow_data || publicServiceDone.workflowData)?.followUp}
                  createRequirement={() => createRequestDocumentDataUrl(publicServiceDone, activeMunicipality)}
                  closeLabel="Voltar ao início"
                  onClose={closePublicService}
                  onTrack={isPubliclyTrackableRequest(publicServiceDone) && normalizeRequestProtocol(publicServiceDone.protocol)
                    ? () => trackCreatedRequest(publicServiceDone.protocol) : undefined}
                />
              ) : (procedureService || activePublicService === "report") && !selectedMunicipalityId ? (
                <p role="status">Selecione o município na página para continuar.</p>
              ) : procedureService && !neighborhoodCatalog.ready ? (
                neighborhoodCatalog.failed ? (
                  <div className="tw:grid tw:justify-items-start tw:gap-2">
                    <p className="form-error" role="alert">Não foi possível carregar os bairros do município.</p>
                    <Button variant="outline" onClick={neighborhoodCatalog.retry}>Tentar novamente</Button>
                  </div>
                ) : <p role="status">Carregando os bairros do município...</p>
              ) : procedureService ? (
                <RequestForm
                  key={`public-procedure-${selectedMunicipalityId}`}
                  createRequest={createRequest}
                  currentUser={GUEST_USER}
                  selectedMunicipalityId={selectedMunicipalityId}
                  municipality={activeMunicipality}
                  onBack={closePublicService}
                  onRegisteredAnimal={() => openAuthEntry(AuthEntryOrigin.REGISTERED_ANIMAL)}
                  onDone={(request) => {
                    if (selectedMunicipalityId !== publicMunicipalityRef.current) return;
                    const normalized = onRequestCreated?.(request, { openAdmin: true }) || normalizeRequest(request);
                    setPublicServiceDone(normalized);
                    scrollPublicPageToTop();
                  }}
                  initialMunicipalityId={selectedMunicipalityId}
                  requestTypes={publicServiceRequestTypes}
                  documentTypes={publicServiceDocumentTypes}
                  aiSettings={aiSettings}
                  speciesOptions={publicServiceSpeciesOptions}
                  sizeOptions={publicServiceSizeOptions}
                  breeds={publicServiceBreeds}
                  neighborhoods={neighborhoodCatalog.items}
                  initialType={procedurePrefill?.requestType || ""}
                  initialSchedule={procedurePrefill?.schedule || ""}
                />
              ) : activePublicService === "credential" ? (
                <PublicAccessRequestForm onSubmit={onAccessRequest} municipalityId={selectedMunicipalityId} neighborhoods={neighborhoodCatalog.items} />
              ) : activePublicService === REQUEST_ACCESS_SERVICE ? (
                <PublicRequestTracking
                  key={`${activeMunicipality?.id || ""}:${initialProtocol}`}
                  municipalityId={activeMunicipality?.active === false ? "" : activeMunicipality?.id || ""}
                  municipalityName={activeMunicipality?.name}
                  initialProtocol={initialProtocol}
                  onLogin={() => openAuthEntry(AuthEntryOrigin.REQUEST_ACCESS)}
                />
              ) : activePublicService === "report" ? (
                <PublicReportPanel
                  key={selectedMunicipalityId}
                  municipalityName={activeMunicipality?.name || "Sistema municipal"}
                  onSubmit={async (payload) => {
                    const created = await createRequest({
                      ...payload,
                      request_type: RequestType.COMPLAINT,
                      municipality_id: selectedMunicipalityId,
                    });
                    if (selectedMunicipalityId !== publicMunicipalityRef.current) return;
                    setPublicServiceDone(normalizeRequest(created));
                    scrollPublicPageToTop();
                  }}
                />
              ) : null}
            </Suspense>
          </section>
        </section>
      ) : (
        <>
          <HeroCard
            metrics={publicHomeMetrics}
            onGoToAdoption={scrollToAdoption}
            onPublicRequest={() => openPublicService("procedure_form")}
          />

          {nextMutirao && <MutiraoBanner scheduleDay={nextMutirao} onJoin={joinMutirao} />}

          <section className="public-adoption-section" ref={adoptionSectionRef}>
            <PublicAdoptions adoptionAnimals={adoptionAnimals} sharedAdoption={sharedAdoption} onInterestSent={onInterestSent} />
          </section>
        </>
      )}

      <footer className="public-home-footer" aria-label="Dados do município">
        <strong>{activeMunicipality ? `Prefeitura Municipal de ${activeMunicipality.name}` : "Sistema Municipal de Proteção Animal"}</strong>
        {publicFooterItems.length > 0 && (
          <div className="public-home-footer-info">
            {publicFooterItems.map((item) => {
              const Icon = item.icon;
              return (
                <span key={item.label}>
                  <Icon size={14} />
                  <b>{item.label}</b>
                  {item.value}
                </span>
              );
            })}
          </div>
        )}
      </footer>

      {menuOpen && (
        <PublicServicesMenu
          services={publicHomeServices}
          activeServiceId={activePublicService}
          returnFocus={menuTriggerRef.current}
          onSelect={selectFromMenu}
          onEnter={enterFromMenu}
          onClose={() => setMenuOpen(false)}
        />
      )}
      <PwaInstallPrompt visible={!activePublicService} />
      {authEntry && <AuthEntry key={authEntryKey(authEntry)} audience={authEntry.audience} municipalityId={authEntry.municipalityId}
        allowFirstAccess={authEntry.origin === AuthEntryOrigin.REQUEST_ACCESS} onLogin={onLogin} onClose={closeAuthEntry} />}
    </main>
  );
}
