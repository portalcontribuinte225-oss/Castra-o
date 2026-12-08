import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Edit3, Eye, HeartHandshake, LayoutDashboard, ListChecks, PawPrint, Plus, Trash2 } from "lucide-react";
import { api, apiErrorMessage } from "../../api";
import { useMunicipalAdoptions } from "./use-municipal-adoptions";
import { Button } from "../../components/button";
import type { ToastNotice } from "../../components/toast-container";
import { DataGrid } from "../../components/data-grid";
import { FilterGroup, FiltersDrawer } from "../../components/filters-drawer";
import { ClearFiltersButton, OpenFiltersButton } from "../../components/filters-toolbar";
import { fieldFrameStyle } from "../../components/input";
import { useModalFocus } from "../../components/modal-focus";
import { EmptyState } from "../../components/ui";
import { initialSpecies } from "../../domain";
import type { AnyRecord } from "../../types";
import { isGlobalRole, normalizeText } from "../../utils";
import { AdoptionAnimalCard } from "./adoption-animal-card";
import { AdoptionAnimalEditor } from "./adoption-animal-editor";
import { AdoptionConfirmation } from "./adoption-confirmation";
import { adoptionPrimaryButtonStyle } from "./adoption-controls";
import { adoptionFilterGroups, adoptionFilterKeys, adoptionFilterResults, adoptionSortOptions, defaultAdoptionFilters, sortAdoptionResults } from "./adoption-filters";
import type { AdoptionFilterGroup } from "./adoption-filters";
import { AdoptionDetailsDrawer } from "./adoption-details-drawer";
import { getAdoptionInterestCount } from "./adoption-interest-count";
import {
  adoptionAnimalKey, getAdoptionDaysInProgram, getAdoptionStatusView, getAnimalGradient, getAnimalMainPhoto,
  normalizeAdoptionAnimal,
} from "./adoption-model";
import { ADOPTION_OPERATOR_ROLES, AdoptionProcessAction, AdoptionStatus } from "../../../shared/adoption-contract.js";
import { submissionRequestTypes } from "../../../shared/request-procedure-contract.js";
import { AdoptionScheduleDialog } from "./adoption-schedule-dialog";
import type { AdoptionScheduleSelection } from "./adoption-visit-data";
import { useAdoptionVisit } from "./use-adoption-visits";

type AdoptionSchedule = { animal: AnyRecord; trigger: HTMLButtonElement };

export function AdoptionView({
  currentUser,
  speciesOptions = initialSpecies,
  breeds = [],
  requestTypes = [],
  canScheduleAdoptionProcedure = false,
  adoptionFromAgenda = "",
  onAdoptionOpened = () => {},
  showToast = null as ((notice: ToastNotice) => void) | null,
  selectedMunicipalityId = "",
}) {
  const { adoptionAnimals, setAdoptionAnimals, loading, loadError, retry } = useMunicipalAdoptions(selectedMunicipalityId);
  const [editor, setEditor] = useState<{ animal: AnyRecord | null; trigger: HTMLButtonElement } | null>(null);
  const [adoptionFilters, setAdoptionFilters] = useState(defaultAdoptionFilters);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState("recent");
  const [adoptionViewMode, setAdoptionViewMode] = useState("grid");
  const [selectedAdoptionAnimal, setSelectedAdoptionAnimal] = useState<AnyRecord | null>(null);
  const [isLoadingInterests, setIsLoadingInterests] = useState(false);
  const [isRemovingInterest, setIsRemovingInterest] = useState(false);
  const [interestsError, setInterestsError] = useState("");
  const [processBusy, setProcessBusy] = useState(false);
  const interestsRequest = useRef<{ animalId: string; controller: AbortController } | null>(null);
  const [confirmation, setConfirmation] = useState<{ animal: AnyRecord; trigger: HTMLButtonElement } | null>(null);
  const [schedule, setSchedule] = useState<AdoptionSchedule | null>(null);
  const [procedureReceipt, setProcedureReceipt] = useState<{ animalId: string; protocol: string } | null>(null);
  const canManageAdoptions = isGlobalRole(currentUser.role) || ADOPTION_OPERATOR_ROLES.includes(normalizeText(currentUser.role));
  const visit = useAdoptionVisit(canManageAdoptions ? selectedAdoptionAnimal?.id || "" : "", selectedMunicipalityId);
  const adoptionToolbar = useRef<HTMLDivElement>(null);
  const drawerLayer = useRef<HTMLDivElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement | null>(null);
  const resultsPanel = useRef<HTMLDivElement>(null);
  useModalFocus(drawerLayer, Boolean(selectedAdoptionAnimal), drawerTrigger.current);
  useEffect(() => () => interestsRequest.current?.controller.abort(), []);
  const { matching, counts } = adoptionFilterResults(adoptionAnimals, adoptionFilters);
  useEffect(() => {
    const results = resultsPanel.current;
    if (results) (results.querySelector<HTMLElement>(".data-grid-scroll") || results).scrollTop = 0;
  }, [adoptionFilters, sortOrder, adoptionViewMode, selectedMunicipalityId]);
  const displayedAnimals = sortAdoptionResults(matching, sortOrder);
  const activeFilterCount = adoptionFilterKeys.reduce((total, key) => {
    const values = adoptionFilters[key];
    const defaults = defaultAdoptionFilters[key];
    return total + (values.length === defaults.length && values.every((value) => defaults.includes(value)) ? 0 : Math.max(1, values.length));
  }, 0);
  function toggleFilter(key: AdoptionFilterGroup, value: string) {
    setAdoptionFilters((current) => ({ ...current, [key]: current[key].includes(value) ? current[key].filter((item) => item !== value) : [...current[key], value] }));
  }

  function restoreAvailableAdoptionFocus(trigger: HTMLButtonElement | null) {
    requestAnimationFrame(() => {
      if (trigger?.isConnected) return;
      const fallback = drawerLayer.current?.querySelector<HTMLButtonElement>("[data-ui-close-button]")
        ?? adoptionToolbar.current?.querySelector<HTMLButtonElement>("[aria-pressed=true]");
      fallback?.focus();
    });
  }

  async function showAdoptionDrawer(animal: AnyRecord, trigger: HTMLButtonElement | null) {
    interestsRequest.current?.controller.abort();
    drawerTrigger.current = trigger;
    setSelectedAdoptionAnimal(animal);
    setInterestsError("");
    setIsLoadingInterests(canManageAdoptions);
    if (!canManageAdoptions) return;

    const controller = new AbortController();
    interestsRequest.current = { animalId: animal.id, controller };
    try {
      const interests = await api.getInterests(animal.id, controller.signal, selectedMunicipalityId);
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

  useEffect(() => {
    if (!adoptionFromAgenda || loading || loadError) return;
    const animal = adoptionAnimals.find(({ id }) => id === adoptionFromAgenda);
    if (animal) void showAdoptionDrawer(animal, adoptionToolbar.current?.querySelector("button") ?? null);
    onAdoptionOpened?.();
  }, [adoptionFromAgenda, adoptionAnimals, loading, loadError]);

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

  function updateAdoption(animalId: string, updated: AnyRecord) {
    const normalized = normalizeAdoptionAnimal(updated);
    setAdoptionAnimals((current) => current.map((item) => item.id === animalId ? { ...item, ...normalized } : item));
    setSelectedAdoptionAnimal((current) => current && current.id === animalId ? { ...current, ...normalized } : current);
    return normalized;
  }

  async function startAdoption(animal: AnyRecord, interestId: string, trigger: HTMLButtonElement) {
    if (processBusy || isLoadingInterests || isRemovingInterest) return;
    const drawer = drawerLayer.current;
    setProcessBusy(true);
    setInterestsError("");
    try {
      const updated = await api.updateAdoption(animal.id, {
        process_action: AdoptionProcessAction.START, interest_id: interestId,
      }, selectedMunicipalityId);
      updateAdoption(animal.id, updated);
      if (drawerLayer.current === drawer) restoreAvailableAdoptionFocus(trigger);
    } catch (error) {
      if (drawerLayer.current === drawer) setInterestsError(apiErrorMessage(error, "Não foi possível aceitar o interessado."));
    } finally {
      setProcessBusy(false);
    }
  }

  async function cancelProcess(animal: AnyRecord, reason: string, outcome: string) {
    if (processBusy) return;
    const drawer = drawerLayer.current;
    setProcessBusy(true);
    setInterestsError("");
    try {
      const updated = await api.updateAdoption(animal.id, { process_action: AdoptionProcessAction.CANCEL, reason, visit_outcome: outcome }, selectedMunicipalityId);
      updateAdoption(animal.id, updated);
      visit.refresh();
    } catch (error) {
      if (drawerLayer.current === drawer) setInterestsError(apiErrorMessage(error, "Não foi possível atualizar o processo de adoção."));
    } finally {
      setProcessBusy(false);
    }
  }

  async function resendInvitation(animal: AnyRecord, visitId: string) {
    if (processBusy) return;
    setProcessBusy(true);
    setInterestsError("");
    try {
      visit.setData(await api.resendAdoptionInvitation(animal.id, visitId, selectedMunicipalityId));
    } catch (error) {
      setInterestsError(apiErrorMessage(error, "Não foi possível reenviar o convite."));
      visit.refresh();
    } finally {
      setProcessBusy(false);
    }
  }

  function closeSchedule() {
    restoreAvailableAdoptionFocus(schedule?.trigger ?? null);
    setSchedule(null);
  }

  async function saveSchedule(selection: AdoptionScheduleSelection, procedureId: string) {
    if (!schedule) return;
    const { animal } = schedule;
    const request = await api.scheduleAdoptionProcedure(animal.id, { ...selection, procedureId }, selectedMunicipalityId);
    setProcedureReceipt({ animalId: animal.id, protocol: request.protocol });
    showToast?.({ title: `Procedimento agendado · Solicitação #${request.protocol}`, tone: "success" });
    closeSchedule();
  }

  async function deleteAnimal(animal) {
    try {
      await api.deleteAdoption(animal.id, selectedMunicipalityId);
      setAdoptionAnimals((current) => current.filter((item) => item.id !== animal.id));
      setSelectedAdoptionAnimal((current) => current && current.id === animal.id ? null : current);
    } catch (error) {
      showToast?.({ title: apiErrorMessage(error, "Não foi possível excluir o animal."), tone: "warning" });
    }
  }

  async function removeInterest(animalId: string, interestId: string) {
    if (isLoadingInterests || isRemovingInterest) return;
    const trigger = drawerTrigger.current;
    setIsRemovingInterest(true);
    setInterestsError("");
    try {
      const updated = await api.removeInterest(animalId, interestId, selectedMunicipalityId);
      const normalized = normalizeAdoptionAnimal(updated);
      if (interestsRequest.current?.animalId === animalId) {
        interestsRequest.current.controller.abort();
        interestsRequest.current = null;
        setIsLoadingInterests(false);
      }
      setAdoptionAnimals((current) => current.map((a) => a.id === animalId ? { ...a, ...normalized } : a));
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

  function saveAdoptionConfirmation(updated: AnyRecord, shouldSchedule: boolean) {
    if (!confirmation) return;
    const animal = updateAdoption(confirmation.animal.id, updated);
    visit.refresh();
    if (shouldSchedule) setSchedule({ animal, trigger: confirmation.trigger });
    closeAdoptionConfirmation();
  }

  if (loading) return <p role="status">Carregando adoções...</p>;
  if (loadError) return <div><p role="alert">{loadError}</p><Button variant="outline" onClick={retry}>Tentar novamente</Button></div>;

  return (
    <section className="data-grid-page adoption-workspace">
      <div ref={adoptionToolbar} className="page-toolbar">
        {canManageAdoptions && (
          <Button variant="custom" className={`${adoptionPrimaryButtonStyle} tw:whitespace-nowrap`} onClick={(event) => openAnimalForm(event.currentTarget)}>
            <Plus size={16} aria-hidden="true" />
            Cadastrar animal
          </Button>
        )}
        <nav aria-label="Filtros de adoção" className="tw:ml-auto tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:justify-end tw:gap-2 tw:max-[760px]:w-full">
          <select className={`${fieldFrameStyle} tw:h-10 tw:max-w-full`} aria-label="Ordenar adoções" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
            {adoptionSortOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <div role="group" className="tw:flex tw:gap-1.5" aria-label="Modo de visualização">
            <Button variant="icon" aria-pressed={adoptionViewMode === "grid"} onClick={() => setAdoptionViewMode("grid")} title="Grade" aria-label="Grade">
              <LayoutDashboard size={15} aria-hidden="true" />
            </Button>
            <Button variant="icon" aria-pressed={adoptionViewMode === "list"} onClick={() => setAdoptionViewMode("list")} title="Lista" aria-label="Lista">
              <ListChecks size={15} aria-hidden="true" />
            </Button>
          </div>
          {canManageAdoptions && (
            <>
              {activeFilterCount > 0 && <ClearFiltersButton onClick={() => setAdoptionFilters(defaultAdoptionFilters)} />}
              <OpenFiltersButton activePillCount={activeFilterCount} drawerOpen={drawerOpen} onOpenDrawer={() => setDrawerOpen(true)} />
            </>
          )}
        </nav>
      </div>

      <div ref={resultsPanel} className={`data-grid-pane${adoptionViewMode === "grid" ? " adoption-results-cards" : ""}`}
        role={adoptionViewMode === "grid" ? "region" : undefined}
        aria-label={adoptionViewMode === "grid" ? "Animais para adoção" : undefined}
        tabIndex={adoptionViewMode === "grid" ? 0 : undefined}>
        {displayedAnimals.length === 0 && (
          <EmptyState
            title="Nenhum animal encontrado"
            text={activeFilterCount > 0 ? "Ajuste ou limpe os filtros para ver os animais do programa." : "Cadastre o primeiro animal para liberar a galeria publica."}
          />
        )}

        {displayedAnimals.length > 0 && adoptionViewMode === "grid" && (
          <div className="adoption-animal-grid">
            {displayedAnimals.map((animal) => {
              const displayName = animal.name || animal.animal_name || "Animal";
              const adopted = animal.status === AdoptionStatus.ADOPTED;
              return (
                <AdoptionAnimalCard
                  key={animal.id || animal.name}
                  animal={animal}
                  showName
                  // The share link is the public one: it only fits the animals the public list shows.
                  shareable={!adopted}
                  onPhotoClick={(_index, trigger) => showAdoptionDrawer(animal, trigger)}
                  onInterestsClick={(trigger) => showAdoptionDrawer(animal, trigger)}
                >
                  {canManageAdoptions && (
                    <div className="tw:flex tw:items-center tw:justify-end tw:gap-1.5">
                      {!adopted && (animal.status === AdoptionStatus.IN_PROGRESS ? (
                        <Button variant="icon" onClick={(event) => openAdoptionConfirmModal(animal, event.currentTarget)} title="Concluir adoção" aria-label={`Concluir adoção de ${displayName}`}>
                          <CheckCircle2 size={15} aria-hidden="true" />
                        </Button>
                      ) : <Button variant="icon" onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)} title="Iniciar adoção" aria-label={`Iniciar adoção de ${displayName}`}>
                        <HeartHandshake size={15} aria-hidden="true" />
                      </Button>)}
                      <Button variant="icon" onClick={(event) => editAnimal(animal, event.currentTarget)} title="Editar" aria-label={`Editar ${displayName}`}>
                        <Edit3 size={15} aria-hidden="true" />
                      </Button>
                      <Button
                        variant="iconDanger"
                        onClick={() => deleteAnimal(animal)}
                        title="Excluir"
                        aria-label={`Excluir ${displayName}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </AdoptionAnimalCard>
              );
            })}
          </div>
        )}

        {displayedAnimals.length > 0 && adoptionViewMode === "list" && (
          <DataGrid label="Adoção" stickyHeader columns={["Animal", "Situação", "Interessados", "Tempo no programa", ...(canManageAdoptions ? ["Ações"] : [])]}><tbody>
            {displayedAnimals.map((animal) => {
              const statusView = getAdoptionStatusView(animal);
              const interestCount = getAdoptionInterestCount(animal);
              const daysInProgram = getAdoptionDaysInProgram(animal);
              const displayName = animal.name || animal.animal_name || "Animal";
              return (
                <tr key={animal.id || animal.name}>
                  <td><div className="data-grid-identity">
                    <span className={`adoption-list-thumb ${getAnimalGradient(animal)}`} aria-hidden="true">
                      {getAnimalMainPhoto(animal) ? <img src={getAnimalMainPhoto(animal)} alt="" /> : <PawPrint size={20} />}
                    </span>
                    <div>
                      <button type="button" className="data-grid-link" aria-label={`Abrir ficha de ${displayName}`} onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)}>{displayName}</button>
                      <div className="tw:text-ui-muted">{[animal.species, animal.sex, animal.age].filter(Boolean).join(" · ") || "Dados básicos não informados"}</div>
                    </div>
                  </div></td>
                  <td><span className={`adoption-card-status ${statusView.className}`}>{statusView.label}</span></td>
                  <td>{interestCount}</td><td>{daysInProgram !== null ? `${daysInProgram} dias` : "Sem data"}</td>
                  {canManageAdoptions && (
                    <td><div className="data-grid-actions">
                      <Button variant="icon" onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)} title="Ver ficha" aria-label={`Ver ficha de ${displayName}`}><Eye size={15} aria-hidden="true" /></Button>
                      <Button variant="icon" onClick={(event) => editAnimal(animal, event.currentTarget)} title="Editar" aria-label={`Editar ${displayName}`}><Edit3 size={15} aria-hidden="true" /></Button>
                      {animal.status !== AdoptionStatus.ADOPTED && (animal.status === AdoptionStatus.IN_PROGRESS ? (
                        <Button variant="icon" onClick={(event) => openAdoptionConfirmModal(animal, event.currentTarget)} title="Concluir adoção" aria-label={`Concluir adoção de ${displayName}`}><CheckCircle2 size={15} aria-hidden="true" /></Button>
                      ) : <Button variant="icon" onClick={(event) => showAdoptionDrawer(animal, event.currentTarget)} title="Iniciar adoção" aria-label={`Iniciar adoção de ${displayName}`}><HeartHandshake size={15} aria-hidden="true" /></Button>)}
                    </div></td>
                  )}
                </tr>
              );
            })}
          </tbody></DataGrid>
        )}
      </div>
      {drawerOpen && <FiltersDrawer sectionLabel="Adoção" onClose={() => setDrawerOpen(false)}>
        {adoptionFilterKeys.map((key) => <FilterGroup key={key} {...adoptionFilterGroups[key]} selected={adoptionFilters[key]} counts={counts[key]}
          onToggle={(value) => toggleFilter(key, value)} />)}
      </FiltersDrawer>}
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
          processBusy={processBusy}
          visit={visit.data}
          visitError={visit.error}
          canScheduleProcedure={canScheduleAdoptionProcedure}
          procedureProtocol={procedureReceipt?.animalId === selectedAdoptionAnimal.id ? procedureReceipt.protocol : ""}
          onStart={startAdoption}
          onCancel={cancelProcess}
          onResend={resendInvitation}
          onScheduleProcedure={(animal, trigger) => setSchedule({ animal, trigger })}
          onRemoveInterest={removeInterest}
        />
      )}
      {canManageAdoptions && editor && (
        <AdoptionAnimalEditor
          animal={editor.animal}
          speciesOptions={speciesOptions}
          breeds={breeds}
          municipalityId={selectedMunicipalityId || currentUser?.municipalityId || currentUser?.municipality_id || ""}
          returnFocus={editor.trigger}
          onClose={closeAnimalEditor}
          onSaved={saveAnimal}
        />
      )}

      {confirmation && (
        <AdoptionConfirmation
          municipalityId={selectedMunicipalityId}
          animal={confirmation.animal}
          returnFocus={confirmation.trigger}
          canScheduleProcedure={canScheduleAdoptionProcedure}
          onClose={closeAdoptionConfirmation}
          onSaved={saveAdoptionConfirmation}
        />
      )}
      {schedule && <AdoptionScheduleDialog
        detail={[schedule.animal.name, schedule.animal.adoption_tutor?.tutor].filter(Boolean).join(" · ")}
        procedures={submissionRequestTypes(requestTypes, selectedMunicipalityId, true)
          .map(({ id, name }) => ({ value: id, label: name }))}
        municipalityId={selectedMunicipalityId}
        returnFocus={schedule.trigger}
        onClose={closeSchedule}
        onSave={saveSchedule} />}
    </section>
  );
}
