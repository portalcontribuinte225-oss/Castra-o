import { useEffect, useId, useRef, useState } from "react";
import { api } from "../../api";
import { CheckCircle2, HeartHandshake, Users } from "lucide-react";
import { RequestTextField } from "../request-steps/request-text-field";
import { useBackLayer } from "../public-navigation/use-back-layer";
import type { AnyRecord } from "../../types";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { Input } from "../../components/input";
import { formatPhone, isValidPhone, normalizeText } from "../../utils";
import { getAdoptionInterestCount } from "../adoption/adoption-interest-count";
import { ADOPTION_STATUS_ADOPTED } from "../adoption/adoption-status";
import { ShareAdoptionButton } from "../adoption-share/share-adoption-button";
import { AdoptionPhotoCarousel, AdoptionPhotoThumb, MAX_ADOPTION_PHOTOS, carouselStartIndex } from "../adoption/adoption-photo-carousel";
import { SharedAdoptionState } from "../adoption-share/use-shared-adoption";
import type { SharedAdoption } from "../adoption-share/use-shared-adoption";
import { SharedAdoptionNotice } from "../adoption-share/shared-adoption-notice";
import { getAnimalGradient, getAnimalPhotos, isAdoptionHighlighted, normalizeAdoptionAnimal, sortAdoptionsForHighlight } from "../adoption/adoption-model";
import { usePublicAdoptions } from "./use-public-adoptions";

interface PublicAdoptionsProps {
  municipalityId: string;
  limit?: number;
  sharedAdoption?: SharedAdoption | null;
}

export function PublicAdoptions({ municipalityId, limit = 24, sharedAdoption = null }: PublicAdoptionsProps) {
  const { animals, loading, failed, updateAnimal } = usePublicAdoptions(municipalityId);
  const availableAnimals = sortAdoptionsForHighlight(animals.filter((animal) => animal.status !== ADOPTION_STATUS_ADOPTED));
  const [speciesFilter, setSpeciesFilter] = useState("");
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
    phone: isValidPhone(interestForm.phone) ? "" : "Informe um WhatsApp com DDD.",
  };
  const adoptionOpen = Boolean(selectedAnimal);
  const adoptionPhotos = selectedAnimal ? getAnimalPhotos(selectedAnimal).slice(0, MAX_ADOPTION_PHOTOS) : [];
  const adoptionName = selectedAnimal ? selectedAnimal.name || selectedAnimal.animal_name || "Animal" : "";
  // With the interest form open (or sent), the photos give way to a thumbnail beside the name.
  const compactProfile = showInterestForm || interestSent;
  const speciesQuickFilters = [
    { value: "", label: "Todos" },
    { value: "canino", label: "Cães" },
    { value: "felino", label: "Gatos" },
  ];
  const filteredAnimals = availableAnimals
    .filter((animal) => !speciesFilter || normalizeText(animal.species).includes(speciesFilter))
    .slice(0, limit);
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
    setShowInterestForm(openInterestForm);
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
    if (!selectedAnimal || interestRequest.current) return;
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
    } catch {
      if (interestRequest.current === request) setInterestError("Não foi possível registrar o interesse. Tente novamente.");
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
          {speciesQuickFilters.map((filter) => (
            <Button
              key={filter.value || "all"}
              variant="custom"
              aria-pressed={speciesFilter === filter.value}
              className="tw:border-card-border tw:bg-card-surface tw:font-semibold tw:text-[#7a6f60] tw:hover:bg-[#f0e9da] tw:aria-pressed:border-ui-ink tw:aria-pressed:bg-ui-ink tw:aria-pressed:text-white"
              onClick={() => setSpeciesFilter(filter.value)}
            >
              {filter.label}
            </Button>
          ))}
        </div>
      </div>

      {sharedAdoption && <SharedAdoptionNotice shared={sharedAdoption} />}

      <div className="public-animal-grid">
        {filteredAnimals.length === 0 && (
          <div className="adoption-filter-empty" role="status">
            {loading ? "Carregando animais para adoção..." : failed ? "Não foi possível carregar os animais para adoção." :
              availableAnimals.length === 0 ? "Nenhum animal disponível para adoção no momento." : "Nenhum animal encontrado com estes filtros."}
          </div>
        )}
        {filteredAnimals.map((animal) => {
          const displayName = String(animal.name || animal.animal_name || "Animal").trim();
          const cardKey = String(animal.id || animal.name);
          const interestCount = getAdoptionInterestCount(animal);
          const highlighted = isAdoptionHighlighted(animal);
          return (
            <Card
              as="article"
              className={`public-animal-card tw:grid tw:grid-rows-[1fr_auto] tw:overflow-hidden tw:shadow-sm tw:motion-safe:transition-shadow tw:hover:shadow-md${highlighted ? " is-highlighted" : ""}`}
              key={animal.id || animal.name}
            >
              <div className={`public-animal-photo ${getAnimalGradient(animal)}`}>
                <AdoptionPhotoCarousel
                  photos={getAnimalPhotos(animal)}
                  startIndex={animal.mainPhotoIndex || 0}
                  name={displayName}
                  fallbackClassName={getAnimalGradient(animal)}
                  fallbackIconSize={24}
                  deferOtherPhotos
                  onIndexChange={(index) => cardPhotoIndex.current.set(cardKey, index)}
                  onPhotoClick={(index) => openAnimalModal(animal, false, index)}
                />
              </div>
              <div className="public-animal-footer">
                <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
                  <span className={interestCount > 0 ? "public-interest-count has-interest" : "public-interest-count"}>
                    <Users size={13} />
                    {interestCount} interessado{interestCount === 1 ? "" : "s"}
                  </span>
                  <ShareAdoptionButton animal={animal} />
                </div>
                <Button
                  className="tw:w-full"
                  onClick={() => openAnimalModal(animal, true, cardPhotoIndex.current.get(cardKey))}
                >
                  <HeartHandshake size={14} />
                  Quero adotar
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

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
              </div>
              {(selectedAnimal.tone || selectedAnimal.description) && (
                <p>{selectedAnimal.tone || selectedAnimal.description}</p>
              )}
            </div>

            {!showInterestForm && !interestSent && (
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
