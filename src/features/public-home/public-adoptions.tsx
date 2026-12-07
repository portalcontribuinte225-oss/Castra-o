import { useEffect, useId, useRef, useState } from "react";
import { api, apiErrorMessage } from "../../api";
import { CheckCircle2, HeartHandshake } from "lucide-react";
import { RequestTextField } from "../request-steps/request-text-field";
import { useBackLayer } from "../public-navigation/use-back-layer";
import type { AnyRecord } from "../../types";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { Input, fieldControlStyle } from "../../components/input";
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
import { adoptionFilterGroups } from "../adoption/adoption-filters";
import type { AdoptionFilterGroup } from "../adoption/adoption-filters";

interface PublicAdoptionsProps {
  municipalityId: string;
  sharedAdoption?: SharedAdoption | null;
}

export function PublicAdoptions({ municipalityId, sharedAdoption = null }: PublicAdoptionsProps) {
  const [filters, setFilters] = useState({ species: "", sex: "", age: "" });
  const { animals, loading, failed, hasMore, loadMore, updateAnimal } = usePublicAdoptions(municipalityId, filters);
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
  const [selectedAnimal, setSelectedAnimal] = useState(null);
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
  const adoptionCloseRef = useRef<HTMLButtonElement>(null);
  const interestNameRef = useRef<HTMLInputElement>(null);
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
  const publicFilterKeys = ["species", "sex", "age"] as const satisfies readonly AdoptionFilterGroup[];
  const acceptsInterest = (animal: AnyRecord) => !animal.status || animal.status === AdoptionStatus.AVAILABLE;
  // The animal of a shared link opens on its own once it has been found.
  const sharedAnimalId = sharedAdoption?.state === SharedAdoptionState.AVAILABLE ? sharedAdoption.animal?.id || "" : "";
  useEffect(() => {
    if (sharedAnimalId) openAnimalModal(normalizeAdoptionAnimal(sharedAdoption.animal));
  }, [sharedAnimalId]);
  useEffect(() => {
    if (!adoptionOpen) return;
    const previous = document.activeElement;
    adoptionCloseRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [adoptionOpen]);
  useEffect(() => {
    if (interestSent) adoptionCloseRef.current?.focus();
  }, [interestSent]);
  useEffect(() => {
    if (showInterestForm) interestNameRef.current?.focus();
  }, [showInterestForm]);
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
        <div className="showcase-filter-pills">
          {publicFilterKeys.map((key) => <select className={fieldControlStyle} key={key} aria-label={adoptionFilterGroups[key].title}
            value={filters[key]} onChange={(event) => {
              const { value } = event.target;
              setFilters((current) => ({ ...current, [key]: value }));
            }}>
            <option value="">{adoptionFilterGroups[key].title}</option>
            {adoptionFilterGroups[key].options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>)}
        </div>
      </div>

      {sharedAdoption && <SharedAdoptionNotice shared={sharedAdoption} />}

      <div className="adoption-animal-grid">
        {animals.length === 0 && (
          <div className="adoption-filter-empty" role="status">
            {loading ? "Carregando animais para adoção..." : failed ? "Não foi possível carregar os animais para adoção." :
              Object.values(filters).some(Boolean) ? "Nenhum animal encontrado com estes filtros." : "Nenhum animal disponível para adoção no momento."}
          </div>
        )}
        {animals.map((animal) => {
          const cardKey = String(animal.id || animal.name);
          return (
            <AdoptionAnimalCard
              key={cardKey}
              animal={animal}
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
      <div className="modal-backdrop">
        <Card as="section" className={`animal-detail-modal adoption-profile-modal${compactProfile ? " adoption-profile-modal--compact" : ""}`} role="dialog" aria-modal="true" aria-labelledby={adoptionTitleId}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeAnimalModal();
            }
            if (event.key !== "Tab") return;
            const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]");
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (!first || !last) return;
            if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
              event.preventDefault();
              (event.shiftKey ? last : first).focus();
            }
          }}
        >
          <div className="tw:absolute tw:end-3 tw:top-3 tw:z-20">
            <CloseButton aria-label="Fechar detalhes do animal" ref={adoptionCloseRef} onClick={closeAnimalModal} />
          </div>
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
            </div>

            {!showInterestForm && !interestSent && acceptsInterest(selectedAnimal) && (
              <Button className="tw:w-full" onClick={() => setShowInterestForm(true)}>
                <HeartHandshake size={18} />
                Quero adotar
              </Button>
            )}

            {showInterestForm && !interestSent && (
              <form className="adoption-interest-form" aria-label="Registrar interesse" noValidate onSubmit={submitInterest}>
                <RequestTextField ref={interestNameRef} label="Nome completo" required value={interestForm.name} error={(interestAttempted && interestIssues.name) || undefined} onChange={(e) => setInterestForm((f) => ({ ...f, name: e.target.value }))} autoComplete="name" />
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
        </Card>
      </div>
    )}
    </>
  );
}

function Chip({ children }: AnyRecord) {
  return <span className="animal-status-chip">{children}</span>;
}
