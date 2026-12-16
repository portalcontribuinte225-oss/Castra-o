import { useEffect, useId, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { CheckCircle2, HeartHandshake } from "lucide-react";
import { RequestTextField } from "../request-steps/request-text-field";
import { useBackLayer } from "../public-navigation/use-back-layer";
import type { AnyRecord } from "../../types";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { Input } from "../../components/input";
import { useModalFocus } from "../../components/modal-focus";
import { formatPhone } from "../../utils";
import { isMobilePhone, MOBILE_PHONE_MESSAGE } from "../../../shared/phone-contract.js";
import { AdoptionAnimalCard } from "../adoption/adoption-animal-card";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { AdoptionPhotoCarousel, AdoptionPhotoThumb, MAX_ADOPTION_PHOTOS, carouselStartIndex } from "../adoption/adoption-photo-carousel";
import { SharedAdoptionState } from "../adoption-share/use-shared-adoption";
import type { SharedAdoption } from "../adoption-share/use-shared-adoption";
import { SharedAdoptionNotice } from "../adoption-share/shared-adoption-notice";
import { getAnimalGradient, getAnimalPhotos, normalizeAdoptionAnimal } from "../adoption/adoption-model";
import { usePublicAdoptions } from "./use-public-adoptions";

const speciesOptions = [
  { value: "", label: "Todos" },
  { value: "canino", label: "Cães" },
  { value: "felino", label: "Gatos" },
];

interface PublicAdoptionsProps {
  fundai?: boolean;
  municipalityId: string;
  sharedAdoption?: SharedAdoption | null;
}

export function PublicAdoptions({ municipalityId, sharedAdoption = null, fundai = false }: PublicAdoptionsProps) {
  const [species, setSpecies] = useState("");
  const { animals, loading, failed, hasMore, loadMore, updateAnimal } = usePublicAdoptions(municipalityId, species);
  const galleryEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!galleryEnd.current || loading || failed || !hasMore) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      loadMore();
    }, { rootMargin: "0px 0px 320px 0px" });
    observer.observe(galleryEnd.current);
    return () => observer.disconnect();
  }, [failed, hasMore, loadMore, loading]);
  const [selectedAnimal, setSelectedAnimal] = useState<AnyRecord | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  // The photo each card is showing, so the window opens on it.
  const cardPhotoIndex = useRef(new Map<string, number>());
  const [showInterestForm, setShowInterestForm] = useState(false);
  const [interestSent, setInterestSent] = useState(false);
  const [interestForm, setInterestForm] = useState({ name: "", phone: "", visit_date: "" });
  const [interestError, setInterestError] = useState("");
  const [interestSaving, setInterestSaving] = useState(false);
  const interestRequest = useRef<symbol | null>(null);
  const adoptionTitleId = useId();
  const adoptionLayerRef = useRef<HTMLDivElement>(null);
  const adoptionCloseRef = useRef<HTMLButtonElement>(null);
  const [interestAttempted, setInterestAttempted] = useState(false);
  // The name and the WhatsApp are required: the field that is missing turns red once the visitor tries to send.
  const interestIssues = {
    name: interestForm.name.trim() ? "" : "Informe seu nome completo.",
    phone: isMobilePhone(interestForm.phone) ? "" : MOBILE_PHONE_MESSAGE,
  };
  const adoptionOpen = Boolean(selectedAnimal);
  const adoptionPhotos = selectedAnimal ? getAnimalPhotos(selectedAnimal).slice(0, MAX_ADOPTION_PHOTOS) : [];
  const adoptionName = selectedAnimal ? selectedAnimal.name || selectedAnimal.animal_name || "Animal" : "";
  // With the interest form open (or sent), the photos give way to a thumbnail beside the name.
  const compactProfile = showInterestForm || interestSent;
  const acceptsInterest = (animal: AnyRecord) => !animal.status || animal.status === AdoptionStatus.AVAILABLE;
  // The animal of a shared link opens on its own once it has been found.
  const sharedAnimalId = sharedAdoption?.state === SharedAdoptionState.AVAILABLE ? sharedAdoption.animal?.id || "" : "";
  useEffect(() => {
    if (sharedAnimalId) openAnimalModal(normalizeAdoptionAnimal(sharedAdoption.animal));
  }, [sharedAnimalId]);
  useModalFocus(adoptionLayerRef, adoptionOpen);
  useEffect(() => {
    const layer = adoptionLayerRef.current;
    const viewport = window.visualViewport;
    if (!adoptionOpen || !layer || !viewport) return;

    const fitVisibleViewport = () => {
      layer.style.setProperty("--adoption-viewport-height", `${viewport.height}px`);
      layer.style.setProperty("--adoption-viewport-top", `${viewport.offsetTop}px`);
    };

    fitVisibleViewport();
    viewport.addEventListener("resize", fitVisibleViewport);
    viewport.addEventListener("scroll", fitVisibleViewport);
    return () => {
      viewport.removeEventListener("resize", fitVisibleViewport);
      viewport.removeEventListener("scroll", fitVisibleViewport);
    };
  }, [adoptionOpen]);
  useEffect(() => {
    if (showInterestForm || interestSent) adoptionCloseRef.current?.focus({ preventScroll: true });
  }, [showInterestForm, interestSent]);
  // The phone's back closes the animal's window instead of leaving the page.
  useBackLayer(adoptionOpen, closeAnimalModal);

  function openAnimalModal(animal, openInterestForm = false, startPhoto?: number) {
    interestRequest.current = null;
    setSelectedAnimal(animal);
    setPhotoIndex(startPhoto ?? (animal.mainPhotoIndex || 0));
    setShowInterestForm(openInterestForm && acceptsInterest(animal));
    setInterestSent(false);
    setInterestSaving(false);
    setInterestError("");
    setInterestAttempted(false);
    setInterestForm({ name: "", phone: "", visit_date: "" });
  }

  function closeAnimalModal() {
    interestRequest.current = null;
    setSelectedAnimal(null);
    setShowInterestForm(false);
    setInterestSent(false);
    setInterestSaving(false);
    setInterestError("");
    setInterestAttempted(false);
    setInterestForm({ name: "", phone: "", visit_date: "" });
  }

  async function submitInterest(e) {
    e.preventDefault();
    if (!selectedAnimal || !acceptsInterest(selectedAnimal) || interestRequest.current) return;
    setInterestAttempted(true);
    if (interestIssues.name || interestIssues.phone) return;
    const request = Symbol();
    interestRequest.current = request;
    setInterestError("");
    setInterestSaving(true);
    try {
      const updated = await api.registerInterest(selectedAnimal.id, interestForm, selectedAnimal.municipality_id);
      if (interestRequest.current === request) setInterestSent(true);
      updateAnimal(updated);
    } catch (error) {
      if (interestRequest.current === request) setInterestError(apiErrorMessage(error, "Não foi possível registrar o interesse. Tente novamente."));
    } finally {
      if (interestRequest.current === request) {
        interestRequest.current = null;
        setInterestSaving(false);
      }
    }
  }

  return (
    <>
    <section className="adoption-showcase">
      <div className="showcase-header adoption-showcase-header">
        <div>
          <h2>Quem está esperando por você</h2>
          <p className="adoption-showcase-subtitle">Cada adoção abre espaço para salvar outro animal</p>
        </div>
        <div className="showcase-filter-pills" role="group" aria-label="Espécie do animal">
          {speciesOptions.map(({ value, label }) => (
            <Button
              key={value}
              variant="custom"
              aria-pressed={species === value}
              className="tw:border-card-border tw:bg-card-surface tw:font-semibold tw:text-[#7a6f60] tw:hover:bg-[#f0e9da] tw:aria-pressed:border-ui-ink tw:aria-pressed:bg-ui-ink tw:aria-pressed:text-white"
              onClick={() => setSpecies(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {sharedAdoption && <SharedAdoptionNotice shared={sharedAdoption} />}

      <div className="public-adoption-grid">
        {animals.length === 0 && (
          <div className="adoption-filter-empty" role="status">
            {loading ? "Carregando animais para adoção..." : failed ? "Não foi possível carregar os animais para adoção." :
              species ? "Nenhum animal encontrado para esta espécie." : "Nenhum animal disponível para adoção no momento."}
          </div>
        )}
        {animals.map((animal) => {
          const cardKey = String(animal.id || animal.name);
          return (
            <AdoptionAnimalCard
              key={cardKey}
              animal={animal}
              showNameInFooter
              shareable
              onPhotoIndexChange={(index) => cardPhotoIndex.current.set(cardKey, index)}
              onPhotoClick={(index) => openAnimalModal(animal, false, index)}
            >
              {acceptsInterest(animal) ? <Button className="tw:w-full" onClick={() => openAnimalModal(animal, true, cardPhotoIndex.current.get(cardKey))}>
                <HeartHandshake size={14} />
                Quero adotar
              </Button> : <Chip>Em processo de adoção</Chip>}
            </AdoptionAnimalCard>
          );
        })}
      </div>
      {hasMore && <div ref={galleryEnd} className="tw:h-px" aria-hidden="true" />}
      {loading && animals.length > 0 && <p className="tw:text-center" role="status">Carregando animais para adoção...</p>}
      {failed && <div className="tw:mt-4 tw:flex tw:justify-center">
        <Button variant="outline" onClick={loadMore}>Tentar novamente</Button>
      </div>}
    </section>

    {selectedAnimal && (
      <div className="modal-backdrop adoption-profile-backdrop" ref={adoptionLayerRef} data-managed-dialog="">
        <Card as="section" className={`adoption-profile-modal${compactProfile ? " adoption-profile-modal--compact" : ""}`} role="dialog" aria-modal="true" aria-labelledby={adoptionTitleId}>
          <div className="adoption-profile-close">
            <CloseButton aria-label="Fechar detalhes do animal" ref={adoptionCloseRef} onClick={closeAnimalModal} />
          </div>
          <div className="adoption-profile-body">
            {!compactProfile && (
              <div className="adoption-profile-media">
                <AdoptionPhotoCarousel
                  key={selectedAnimal.id || adoptionName}
                  photos={adoptionPhotos}
                  startIndex={photoIndex}
                  name={adoptionName}
                  fallbackClassName={getAnimalGradient(selectedAnimal)}
                  onIndexChange={setPhotoIndex}
                />
              </div>
            )}
            <div className="adoption-profile-info">
              <div className="adoption-profile-identity">
                <div className={compactProfile ? "tw:flex tw:min-w-0 tw:items-center tw:gap-3" : "tw:contents"}>
                  {compactProfile && (
                    <AdoptionPhotoThumb
                      photo={adoptionPhotos[carouselStartIndex(photoIndex, adoptionPhotos.length)] || ""}
                      fallbackClassName={getAnimalGradient(selectedAnimal)}
                    />
                  )}
                  <h2 id={adoptionTitleId}>{adoptionName}</h2>
                </div>
                <div className="adoption-profile-tags">
                  {selectedAnimal.species && <Chip>{selectedAnimal.species}</Chip>}
                  {selectedAnimal.sex && <Chip>{selectedAnimal.sex}</Chip>}
                  {selectedAnimal.age && <Chip>{selectedAnimal.age}</Chip>}
                  {selectedAnimal.status === AdoptionStatus.IN_PROGRESS && <Chip>Em processo de adoção</Chip>}
                </div>
                {(selectedAnimal.tone || selectedAnimal.description) && (
                  <p>{selectedAnimal.tone || selectedAnimal.description}</p>
                )}
                <PublicAdoptionFacts breed={selectedAnimal.breed} vaccinated={selectedAnimal.vaccinated} dewormed={selectedAnimal.dewormed} />
              </div>

              {!showInterestForm && !interestSent && acceptsInterest(selectedAnimal) && (
                <Button className="tw:w-full" onClick={() => setShowInterestForm(true)}>
                  <HeartHandshake size={18} />
                  Quero adotar
                </Button>
              )}

              {showInterestForm && !interestSent && (
                <form className="adoption-interest-form" aria-label="Registrar interesse" noValidate onSubmit={submitInterest}>
                  <RequestTextField label="Nome completo" required value={interestForm.name} error={(interestAttempted && interestIssues.name) || undefined} onChange={(e) => setInterestForm((f) => ({ ...f, name: e.target.value }))} autoComplete="name" />
                  {fundai && <p>Esta é uma demonstração da Aether. Use dados fictícios. Ao enviar, você autoriza a Aether a falar com você pelo WhatsApp sobre esta visita. Para cancelar os avisos, digite PARAR no WhatsApp.</p>}
                  <RequestTextField label="WhatsApp" required type="tel" value={interestForm.phone} error={(interestAttempted && interestIssues.phone) || undefined} onChange={(e) => setInterestForm((f) => ({ ...f, phone: formatPhone(e.target.value) }))} placeholder="(00) 00000-0000" autoComplete="tel" />
                  <label className="tw:grid tw:gap-1.5 tw:text-sm tw:font-medium">Data da visita
                    <Input type="date" value={interestForm.visit_date} onChange={(e) => setInterestForm((f) => ({ ...f, visit_date: e.target.value }))} />
                  </label>
                  {interestError && <p className="form-error" role="alert">{interestError}</p>}
                  <div className="form-actions">
                    <Button type="submit" className="tw:ml-auto" disabled={interestSaving}>
                      <HeartHandshake size={15} />
                      {interestSaving ? "Enviando..." : "Enviar interesse"}
                    </Button>
                  </div>
                </form>
              )}

              {interestSent && (
                <div className="adoption-interest-success" role="status">
                  <CheckCircle2 size={40} />
                  <strong>Interesse registrado!</strong>
                  <p>Em breve entraremos em contato pelo WhatsApp informado.</p>
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    )}
    </>
  );
}

interface PublicAdoptionFactsProps {
  breed?: string;
  vaccinated?: boolean;
  dewormed?: boolean;
}

export function PublicAdoptionFacts({ breed, vaccinated, dewormed }: PublicAdoptionFactsProps) {
  const facts = [
    { label: "Raça", value: breed },
    { label: "Vacinas em dia", value: vaccinated },
    { label: "Já tomou vermífugo", value: dewormed },
  ].filter(({ value }) => typeof value === "boolean" || (typeof value === "string" && value.trim()));
  if (!facts.length) return null;

  return (
    <dl className="adoption-profile-facts">
      {facts.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{typeof value === "boolean" ? (value ? "Sim" : "Não") : value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Chip({ children }: AnyRecord) {
  return <span className="animal-status-chip">{children}</span>;
}
