import { useEffect, useRef, useState } from "react";
import { Cat, CheckCircle2, Clock, Dog, Edit3, Eye, HeartHandshake, LayoutDashboard, ListChecks, PawPrint, Plus, RefreshCw, Users, X } from "lucide-react";
import { api } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { useModalFocus } from "../../components/modal-focus";
import { EmptyState } from "../../components/ui";
import { initialSpecies } from "../../domain";
import type { AnyRecord } from "../../types";
import { normalizeText } from "../../utils";
import { canManagePublicAnimalFlows } from "../animal-services/animal-flow-permissions";
import { AdoptionAnimalEditor } from "./adoption-animal-editor";
import { AdoptionConfirmation } from "./adoption-confirmation";
import { AdoptionChoiceGroup, adoptionIconButtonStyle, adoptionPrimaryButtonStyle, adoptionSelectedButtonStyle } from "./adoption-controls";
import { AdoptionDetailsDrawer } from "./adoption-details-drawer";
import { getAdoptionInterestCount } from "./adoption-interest-count";
import {
  adoptionAnimalKey, getAdoptionDaysInProgram, getAdoptionStatusView, getAnimalGradient, getAnimalMainPhoto,
  normalizeAdoptionAnimal, sortAdoptionsForHighlight,
} from "./adoption-model";
import { ADOPTION_STATUS_ADOPTED, ADOPTION_STATUS_AVAILABLE, ADOPTION_STATUS_IN_PROGRESS } from "./adoption-status";

const adoptionBlueButtonStyle = "tw:border-[color:var(--teal)] tw:bg-[var(--teal)] tw:text-white tw:enabled:hover:brightness-95";

// Small translucent controls over the photo of an adoption card: the dark glass keeps them readable on light and dark photos.
const adoptionPhotoControlStyle = "tw:absolute tw:top-2 tw:z-[3] tw:inline-flex tw:h-7 tw:min-w-7 tw:items-center tw:justify-center tw:gap-1 tw:rounded-full tw:border-0 tw:bg-slate-900/45 tw:px-2 tw:text-xs tw:text-white tw:backdrop-blur-sm tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-white";

// Icon actions of an adoption card without border or fill: the color stays in the icon and the hover brings a light background.
const adoptionGhostIconButtonStyle = `${adoptionIconButtonStyle} tw:border-transparent tw:bg-transparent tw:enabled:hover:bg-card-page`;

export function AdoptionView({
  adoptionAnimals,
  setAdoptionAnimals,
  currentUser,
  speciesOptions = initialSpecies,
  selectedMunicipalityId = "",
}) {
  const activeSpecies = speciesOptions.filter((item) => item.active !== false).map((item) => item.name);
  const [editor, setEditor] = useState<{ animal: AnyRecord | null; trigger: HTMLButtonElement } | null>(null);
  const [adoptionStatusFilter, setAdoptionStatusFilter] = useState(ADOPTION_STATUS_AVAILABLE);
  const [adoptionFilters, setAdoptionFilters] = useState({ species: "", sex: "" });
  const [adoptionViewMode, setAdoptionViewMode] = useState("grid");
  const [selectedAdoptionAnimal, setSelectedAdoptionAnimal] = useState<AnyRecord | null>(null);
  const [isLoadingInterests, setIsLoadingInterests] = useState(false);
  const [isRemovingInterest, setIsRemovingInterest] = useState(false);
  const [interestsError, setInterestsError] = useState("");
  const interestsRequest = useRef<{ animalId: string; controller: AbortController } | null>(null);
  const [confirmation, setConfirmation] = useState<{ animal: AnyRecord; trigger: HTMLButtonElement } | null>(null);
  const canManageAdoptions = canManagePublicAnimalFlows(currentUser.role);
  const adoptionToolbar = useRef<HTMLDivElement>(null);
  const drawerLayer = useRef<HTMLDivElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement | null>(null);
  useModalFocus(drawerLayer, Boolean(selectedAdoptionAnimal), drawerTrigger.current);
  useEffect(() => () => interestsRequest.current?.controller.abort(), []);
  const availableAnimals = adoptionAnimals.filter((animal) => !animal.status || animal.status === ADOPTION_STATUS_AVAILABLE);
  const inProgressAnimals = adoptionAnimals.filter((animal) => animal.status === ADOPTION_STATUS_IN_PROGRESS);
  const adoptedAnimals = adoptionAnimals.filter((animal) => animal.status === ADOPTION_STATUS_ADOPTED);
  const speciesFilterOptions = [...new Set(["Felino", "Canino", ...adoptionAnimals.map((animal) => animal.species).filter(Boolean)])];
  const sexFilterOptions = [...new Set(["Femea", "Macho", ...adoptionAnimals.map((animal) => animal.sex).filter(Boolean)])];
  const displayedAnimals = sortAdoptionsForHighlight(adoptionAnimals)
    .filter((animal) => {
      if (adoptionStatusFilter === ADOPTION_STATUS_AVAILABLE) return !animal.status || animal.status === ADOPTION_STATUS_AVAILABLE;
      return animal.status === adoptionStatusFilter;
    })
    .filter((animal) => !adoptionFilters.species || animal.species === adoptionFilters.species)
    .filter((animal) => !adoptionFilters.sex || animal.sex === adoptionFilters.sex);
  const activeFilterCount =
    Number(adoptionStatusFilter !== ADOPTION_STATUS_AVAILABLE) +
    Number(Boolean(adoptionFilters.species)) +
    Number(Boolean(adoptionFilters.sex));
  const statusQuickFilters = [
    { value: ADOPTION_STATUS_AVAILABLE, label: `Disponíveis (${availableAnimals.length})`, icon: HeartHandshake },
    { value: ADOPTION_STATUS_IN_PROGRESS, label: `Triagem (${inProgressAnimals.length})`, icon: Clock },
    { value: ADOPTION_STATUS_ADOPTED, label: `Adotados (${adoptedAnimals.length})`, icon: CheckCircle2 },
  ];
  const speciesQuickFilters = [
    { value: "", label: "Todas", icon: PawPrint },
    ...speciesFilterOptions.map((species) => ({
      value: species,
      label: normalizeText(species).includes("fel") ? "Gatos" : normalizeText(species).includes("can") ? "Cães" : species,
      icon: normalizeText(species).includes("fel") ? Cat : normalizeText(species).includes("can") ? Dog : PawPrint,
    })),
  ];
  const sexQuickFilters = [
    { value: "", label: "Todos", icon: Users },
    ...sexFilterOptions.map((sex) => ({ value: sex, label: sex, icon: Users })),
  ];
  function restoreAvailableAdoptionFocus(trigger: HTMLButtonElement | null) {
    requestAnimationFrame(() => {
      if (trigger?.isConnected) return;
      const fallback = drawerLayer.current?.querySelector<HTMLButtonElement>("[data-ui-close-button]")
        ?? adoptionToolbar.current?.querySelector<HTMLButtonElement>("[aria-pressed=true]");
      fallback?.focus();
    });
  }

  async function showAdoptionDrawer(animal: AnyRecord, trigger: HTMLButtonElement) {
    interestsRequest.current?.controller.abort();
    drawerTrigger.current = trigger;
    setSelectedAdoptionAnimal(canManageAdoptions ? { ...animal, interests: [] } : animal);
    setInterestsError("");
    setIsLoadingInterests(canManageAdoptions);
    if (!canManageAdoptions) return;

    const controller = new AbortController();
    interestsRequest.current = { animalId: animal.id, controller };
    try {
      const interests = await api.getInterests(animal.id, controller.signal);
      if (!controller.signal.aborted) {
        setSelectedAdoptionAnimal((current) => current && current.id === animal.id ? { ...current, interests } : current);
      }
    } catch {
      if (!controller.signal.aborted) setInterestsError("Não foi possível carregar os interessados.");
    } finally {
      if (!controller.signal.aborted) {
        interestsRequest.current = null;
        setIsLoadingInterests(false);
      }
    }
  }

  function closeAdoptionDrawer() {
    interestsRequest.current?.controller.abort();
    interestsRequest.current = null;
    restoreAvailableAdoptionFocus(drawerTrigger.current);
    setSelectedAdoptionAnimal(null);
  }

  function openAnimalForm(trigger: HTMLButtonElement) {
    setEditor({ animal: null, trigger });
  }

  function editAnimal(animal: AnyRecord, trigger: HTMLButtonElement) {
    setEditor({ animal, trigger });
  }

  function closeAnimalEditor() {
    restoreAvailableAdoptionFocus(editor?.trigger ?? null);
    setEditor(null);
  }

  function saveAnimal(updated: AnyRecord, editingAnimalId?: string) {
    const normalized = normalizeAdoptionAnimal(updated);
    setAdoptionAnimals((current) => editingAnimalId
      ? current.map((item) => adoptionAnimalKey(item) === editingAnimalId ? normalized : item)
      : [normalized, ...current]);
    closeAnimalEditor();
  }

  async function updateAnimalStatus(animal, status) {
    try {
      const patch = status === "adotado" ? { status, adopted_at: new Date().toISOString() } : { status };
      const updated = await api.updateAdoption(animal.id, patch);
      const normalized = normalizeAdoptionAnimal(updated);
      setAdoptionAnimals((current) => current.map((item) => item.id === animal.id ? { ...item, ...normalized } : item));
      setSelectedAdoptionAnimal((current) => current && current.id === animal.id ? { ...current, ...normalized, interests: current.interests } : current);
    } catch (err) {
      console.error("Erro ao atualizar status:", err);
    }
  }

  async function deleteAnimal(animal) {
    try {
      await api.deleteAdoption(animal.id);
      setAdoptionAnimals((current) => current.filter((item) => item.id !== animal.id));
      setSelectedAdoptionAnimal((current) => current && current.id === animal.id ? null : current);
    } catch (err) {
      console.error("Erro ao excluir animal:", err);
    }
  }

  async function removeInterest(animalId: string, interestId: string) {
    if (isLoadingInterests || isRemovingInterest) return;
    const trigger = drawerTrigger.current;
    setIsRemovingInterest(true);
    setInterestsError("");
    try {
      const updated = await api.removeInterest(animalId, interestId);
      const normalized = normalizeAdoptionAnimal(updated);
      if (interestsRequest.current?.animalId === animalId) {
        interestsRequest.current.controller.abort();
        interestsRequest.current = null;
        setIsLoadingInterests(false);
      }
      setAdoptionAnimals((current) => current.map((a) => a.id === animalId ? normalized : a));
      setSelectedAdoptionAnimal((current) => current && current.id === animalId ? { ...current, ...normalized } : current);
    } catch {
      if (drawerTrigger.current === trigger) setInterestsError("Não foi possível remover o interesse.");
    } finally {
      setIsRemovingInterest(false);
    }
  }

  function openAdoptionConfirmModal(animal: AnyRecord, trigger: HTMLButtonElement) {
    setConfirmation({ animal, trigger });
  }

  function closeAdoptionConfirmation() {
    restoreAvailableAdoptionFocus(confirmation?.trigger ?? null);
    setConfirmation(null);
  }

  function saveAdoptionConfirmation(animalId: string, updated: AnyRecord) {
    const normalized = normalizeAdoptionAnimal(updated);
    setAdoptionAnimals((current) => current.map((item) => item.id === animalId ? { ...item, ...normalized } : item));
    setSelectedAdoptionAnimal((current) => current && current.id === animalId ? { ...current, ...normalized, interests: current.interests } : current);
    closeAdoptionConfirmation();
  }

  return (
    <section className="content-grid adoption-workspace">
      <div className="adoption-shell">
        <div ref={adoptionToolbar} className="page-toolbar adoption-command-controls">
          {canManageAdoptions && (
            <nav className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-wrap tw:items-center tw:gap-3" aria-label="Filtros de adoção">
              <AdoptionChoiceGroup label="Filtrar por status" choices={statusQuickFilters} value={adoptionStatusFilter} onChange={setAdoptionStatusFilter} />
              <AdoptionChoiceGroup label="Filtrar por espécie" choices={speciesQuickFilters} value={adoptionFilters.species} onChange={(species) => setAdoptionFilters((current) => ({ ...current, species }))} />
              <AdoptionChoiceGroup label="Filtrar por sexo" choices={sexQuickFilters} value={adoptionFilters.sex} onChange={(sex) => setAdoptionFilters((current) => ({ ...current, sex }))} />
              {activeFilterCount > 0 && (
                <Button variant="outline" onClick={() => { setAdoptionStatusFilter(ADOPTION_STATUS_AVAILABLE); setAdoptionFilters({ species: "", sex: "" }); }}>
                  Limpar filtros
                </Button>
              )}
            </nav>
          )}

          <div className="adoption-toolbar-actions tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            <div role="group" className="tw:flex tw:gap-1.5" aria-label="Modo de visualização">
              <Button variant="custom" className={`${adoptionIconButtonStyle} ${adoptionSelectedButtonStyle}`} aria-pressed={adoptionViewMode === "grid"} onClick={() => setAdoptionViewMode("grid")} title="Grade" aria-label="Grade">
                <LayoutDashboard size={15} aria-hidden="true" />
              </Button>
              <Button variant="custom" className={`${adoptionIconButtonStyle} ${adoptionSelectedButtonStyle}`} aria-pressed={adoptionViewMode === "list"} onClick={() => setAdoptionViewMode("list")} title="Lista" aria-label="Lista">
                <ListChecks size={15} aria-hidden="true" />
              </Button>
            </div>
            {canManageAdoptions && (
              <Button variant="custom" className={adoptionPrimaryButtonStyle} onClick={(event) => openAnimalForm(event.currentTarget)}>
                <Plus size={16} aria-hidden="true" />
                Cadastrar animal
              </Button>
            )}
          </div>
        </div>

        <div className="adoption-board-layout">
          <div className="adoption-results-panel">
            {displayedAnimals.length === 0 && (
              <EmptyState
                title={adoptionStatusFilter === ADOPTION_STATUS_ADOPTED ? "Nenhum animal adotado" : "Nenhum animal encontrado"}
                text={activeFilterCount > 0 ? "Ajuste ou limpe os filtros para ver os animais do programa." : "Cadastre o primeiro animal para liberar a galeria publica."}
              />
            )}

            {displayedAnimals.length > 0 && adoptionViewMode === "grid" && (
              <div className="adoption-grid adoption-grid-modern">
                {displayedAnimals.map((animal) => {
                  const interestCount = getAdoptionInterestCount(animal);
                  const displayName = animal.name || animal.animal_name || "Animal";
                  return (
                    <Card as="article" className="adoption-card adoption-card-modern tw:relative" key={animal.id || animal.name}>
                      <Card as="button"
                        className={`animal-photo ${getAnimalGradient(animal)} tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent`}
                        onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)}
                        aria-label={`Abrir ficha de ${displayName}`}
                      >
                        {getAnimalMainPhoto(animal) ? <img src={getAnimalMainPhoto(animal)} alt="" /> : <PawPrint size={44} aria-hidden="true" />}
                        <span className="adoption-card-name">{displayName}</span>
                      </Card>

                      {canManageAdoptions && (
                        <>
                          <button type="button" className={`${adoptionPhotoControlStyle} tw:right-2 tw:hover:bg-ui-danger`} aria-label={`Excluir ${displayName}`} onClick={() => deleteAnimal(animal)}>
                            <X size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={`${adoptionPhotoControlStyle} tw:left-2 tw:hover:bg-slate-900/65`}
                            onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)}
                            title="Interessados"
                            aria-label={`Interessados em ${displayName}: ${interestCount}`}
                          >
                            <Users size={13} aria-hidden="true" />
                            <span className={interestCount > 0 ? "tw:font-semibold" : undefined}>{interestCount}</span>
                          </button>
                          <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-1.5 tw:p-2">
                            <Button variant="custom" className={`${adoptionGhostIconButtonStyle} tw:text-ui-muted tw:enabled:hover:text-ui-ink`} onClick={(event) => editAnimal(animal, event.currentTarget)} title="Editar" aria-label={`Editar ${displayName}`}>
                              <Edit3 size={15} aria-hidden="true" />
                            </Button>
                            {animal.status === ADOPTION_STATUS_ADOPTED ? (
                              <Button variant="custom" className={`${adoptionGhostIconButtonStyle} tw:text-[color:var(--teal)]`} onClick={() => updateAnimalStatus(animal, ADOPTION_STATUS_AVAILABLE)} title="Reativar" aria-label={`Reativar ${displayName}`}>
                                <RefreshCw size={15} aria-hidden="true" />
                              </Button>
                            ) : (
                              <Button variant="custom" className={`${adoptionGhostIconButtonStyle} tw:text-[color:var(--teal)]`} onClick={(event) => openAdoptionConfirmModal(animal, event.currentTarget)} title="Concluir adoção" aria-label={`Concluir adoção de ${displayName}`}>
                                <CheckCircle2 size={15} aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        </>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}

            {displayedAnimals.length > 0 && adoptionViewMode === "list" && (
              <div className="adoption-list-modern">
                {displayedAnimals.map((animal) => {
                  const statusView = getAdoptionStatusView(animal);
                  const interestCount = getAdoptionInterestCount(animal);
                  const daysInProgram = getAdoptionDaysInProgram(animal);
                  const displayName = animal.name || animal.animal_name || "Animal";
                  return (
                    <Card as="article" className="adoption-list-row" key={animal.id || animal.name}>
                      <Card as="button" className={`adoption-list-thumb ${getAnimalGradient(animal)} tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent`} onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)} aria-label={`Abrir ficha de ${displayName}`}>
                        {getAnimalMainPhoto(animal) ? <img src={getAnimalMainPhoto(animal)} alt="" /> : <PawPrint size={22} aria-hidden="true" />}
                      </Card>
                      <div className="adoption-list-info">
                        <strong>{displayName}</strong>
                        <span>{[animal.species, animal.sex, animal.age].filter(Boolean).join(" - ") || "Dados básicos não informados"}</span>
                      </div>
                      <span className={`adoption-card-status ${statusView.className}`}>{statusView.label}</span>
                      <span className="adoption-list-muted"><Users size={13} aria-hidden="true" /> {interestCount}</span>
                      <span className="adoption-list-muted">{daysInProgram !== null ? `${daysInProgram} dias` : "Sem data"}</span>
                      {canManageAdoptions && (
                        <div className="adoption-list-actions">
                          <Button variant="outline" className={adoptionIconButtonStyle} onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)} title="Ver ficha" aria-label={`Ver ficha de ${displayName}`}><Eye size={15} aria-hidden="true" /></Button>
                          <Button variant="outline" className={adoptionIconButtonStyle} onClick={(event) => editAnimal(animal, event.currentTarget)} title="Editar" aria-label={`Editar ${displayName}`}><Edit3 size={15} aria-hidden="true" /></Button>
                          {animal.status === ADOPTION_STATUS_ADOPTED ? (
                            <Button variant="custom" className={`${adoptionIconButtonStyle} ${adoptionBlueButtonStyle}`} onClick={() => updateAnimalStatus(animal, ADOPTION_STATUS_AVAILABLE)} title="Reativar" aria-label={`Reativar ${displayName}`}><RefreshCw size={15} aria-hidden="true" /></Button>
                          ) : (
                            <Button variant="custom" className={`${adoptionIconButtonStyle} ${adoptionBlueButtonStyle}`} onClick={(event) => openAdoptionConfirmModal(animal, event.currentTarget)} title="Concluir adoção" aria-label={`Concluir adoção de ${displayName}`}><CheckCircle2 size={15} aria-hidden="true" /></Button>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedAdoptionAnimal && (
        <AdoptionDetailsDrawer
          animal={selectedAdoptionAnimal}
          drawerLayer={drawerLayer}
          canManageAdoptions={canManageAdoptions}
          isLoadingInterests={isLoadingInterests}
          isRemovingInterest={isRemovingInterest}
          interestsError={interestsError}
          onClose={closeAdoptionDrawer}
          onEdit={editAnimal}
          onConfirm={openAdoptionConfirmModal}
          onStatusChange={updateAnimalStatus}
          onRemoveInterest={removeInterest}
        />
      )}
      {canManageAdoptions && editor && (
        <AdoptionAnimalEditor
          animal={editor.animal}
          activeSpecies={activeSpecies}
          municipalityId={selectedMunicipalityId || currentUser?.municipalityId || currentUser?.municipality_id || ""}
          returnFocus={editor.trigger}
          onClose={closeAnimalEditor}
          onSaved={saveAnimal}
        />
      )}

      {confirmation && (
        <AdoptionConfirmation
          animal={confirmation.animal}
          returnFocus={confirmation.trigger}
          onClose={closeAdoptionConfirmation}
          onSaved={(updated) => saveAdoptionConfirmation(confirmation.animal.id, updated)}
        />
      )}
    </section>
  );
}
