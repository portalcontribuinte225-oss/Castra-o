import { useId, useRef, useState } from "react";
import { UploadCloud, X } from "lucide-react";
import { MAX_ADOPTION_PHOTO_BYTES, parseAdoptionAgeMonths } from "../../../shared/adoption-contract.js";
import { findSpeciesIdByName, getBreedOptions, UNDEFINED_BREED_TYPE } from "../../../shared/breed-options-contract.js";
import { api, apiErrorMessage } from "../../api";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { CloseButton } from "../../components/close-button";
import { Input, fieldControlStyle } from "../../components/input";
import { useModalFocus } from "../../components/modal-focus";
import { ConfigField, configFieldStyle, configTextareaStyle } from "../../components/ui";
import type { AnyRecord } from "../../types";
import { compressAdoptionPhoto } from "../adoption-share/compress-adoption-photo";
import { AnimalBreedChoice, AnimalBreedDescription, AnimalHealthFields } from "../request-procedures/animal-fields";
import { microchipIssue, RequestMicrochipField } from "../request-procedures/request-microchip-field";
import { AdoptionChoiceGroup } from "./adoption-controls";
import { adoptionAnimalKey, getAnimalPhotos } from "./adoption-model";
import { MAX_ADOPTION_PHOTOS } from "./adoption-photo-carousel";

const MAX_ADOPTION_TOTAL_BYTES = 8 * 1024 * 1024;

interface AdoptionAnimalEditorProps {
  animal: AnyRecord | null;
  speciesOptions: AnyRecord[];
  breeds: AnyRecord[];
  municipalityId: string;
  returnFocus: HTMLButtonElement;
  onClose: () => void;
  onSaved: (updated: AnyRecord, editingAnimalId?: string) => void;
}

export function AdoptionAnimalEditor({
  animal, speciesOptions, breeds, municipalityId, returnFocus, onClose, onSaved,
}: AdoptionAnimalEditorProps) {
  const editingAnimalId = animal ? adoptionAnimalKey(animal) : undefined;
  const recordedMonths = animal?.age_months ?? parseAdoptionAgeMonths(animal?.age);
  const wholeYears = recordedMonths !== null && recordedMonths > 0 && recordedMonths % 12 === 0;
  const [animalForm, setAnimalForm] = useState(() => ({
    name: animal?.name || animal?.animal_name || "",
    species: animal?.species || "",
    sex: animal?.sex || "",
    ageValue: recordedMonths === null ? "" : String(wholeYears ? recordedMonths / 12 : recordedMonths),
    ageUnit: wholeYears ? "years" : "months",
    tone: animal?.tone || animal?.description || "",
    photos: animal ? getAnimalPhotos(animal) : [],
    mainPhotoIndex: animal?.mainPhotoIndex || 0,
  }));
  const [formError, setFormError] = useState("");
  const [profile, setProfile] = useState<AnyRecord>(() => ({
    breedType: "", breedDescription: "", coat: "", hasChip: "", microchip: "",
    dewormed: "", vaccinated: "", illnessHistory: "", food: "", ...animal?.animalProfile,
  }));
  const animalProfile = { ...profile, species: animalForm.species };
  const [isSavingAnimal, setIsSavingAnimal] = useState(false);
  const editorLayer = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const editorTitle = useId();
  useModalFocus(editorLayer, true, returnFocus);

  function closeAnimalForm() {
    if (!isSavingAnimal) onClose();
  }

  function updateAnimalForm(field, value) {
    setAnimalForm((current) => ({ ...current, [field]: value }));
    setFormError("");
  }

  function updateProfile(field: string, value: string) {
    setProfile((current) => ({ ...current, [field]: value,
      ...(field === "breedType" && value === UNDEFINED_BREED_TYPE && { breedDescription: "" }) }));
    setFormError("");
  }

  function estimatePhotoBytes(photo = "") {
    if (typeof photo !== "string" || !photo) return 0;
    const commaIndex = photo.indexOf(",");
    if (photo.startsWith("data:") && commaIndex !== -1) {
      const base64 = photo.slice(commaIndex + 1);
      return Math.floor((base64.length * 3) / 4);
    }
    return photo.length;
  }

  function handlePhotoChange(event) {
    const files = Array.from(event.target.files || []) as File[];
    if (files.length === 0) return;
    const selectedInput = event.target;

    if (animalForm.photos.length >= MAX_ADOPTION_PHOTOS) {
      setFormError(`Limite de ${MAX_ADOPTION_PHOTOS} imagens por animal.`);
      selectedInput.value = "";
      return;
    }

    if (animalForm.photos.length + files.length > MAX_ADOPTION_PHOTOS) {
      setFormError(`Você pode enviar no máximo ${MAX_ADOPTION_PHOTOS} imagens.`);
      selectedInput.value = "";
      return;
    }

    if (files.some((file) => !file.type.startsWith("image/"))) {
      setFormError("Envie uma foto em formato de imagem.");
      selectedInput.value = "";
      return;
    }

    // The photos are made light first (so a link preview shows them), and the limits apply to what will be stored.
    Promise.all(files.map(compressAdoptionPhoto)).then((photos) => {
      if (photos.some((photo) => estimatePhotoBytes(photo) > MAX_ADOPTION_PHOTO_BYTES)) {
        setFormError(`Cada imagem pode ter no máximo ${Math.floor(MAX_ADOPTION_PHOTO_BYTES / (1024 * 1024))} MB.`);
        selectedInput.value = "";
        return;
      }
      const currentTotalBytes = animalForm.photos.reduce((total, photo) => total + estimatePhotoBytes(photo), 0);
      const incomingBytes = photos.reduce((total, photo) => total + estimatePhotoBytes(photo), 0);
      if (currentTotalBytes + incomingBytes > MAX_ADOPTION_TOTAL_BYTES) {
        setFormError(`Total de imagens excedido. Limite: ${Math.floor(MAX_ADOPTION_TOTAL_BYTES / (1024 * 1024))} MB.`);
        selectedInput.value = "";
        return;
      }
      setAnimalForm((current) => ({
        ...current,
        photos: [...current.photos, ...photos],
        mainPhotoIndex: current.photos.length === 0 ? 0 : current.mainPhotoIndex,
      }));
      setFormError("");
      selectedInput.value = "";
    });
  }

  function removeAnimalPhoto(indexToRemove) {
    setAnimalForm((current) => {
      const photos = current.photos.filter((_, index) => index !== indexToRemove);
      let mainPhotoIndex = current.mainPhotoIndex;

      if (indexToRemove === current.mainPhotoIndex) {
        mainPhotoIndex = 0;
      } else if (indexToRemove < current.mainPhotoIndex) {
        mainPhotoIndex = current.mainPhotoIndex - 1;
      }

      return { ...current, photos, mainPhotoIndex: photos.length === 0 ? 0 : Math.min(mainPhotoIndex, photos.length - 1) };
    });
  }

  async function publishAnimal(event) {
    event.preventDefault();
    if (isSavingAnimal) return;

    if (!animalForm.name.trim() || !animalForm.species || !animalForm.sex || !animalForm.tone.trim()) {
      setFormError("Preencha nome, espécie, sexo e descrição antes de publicar.");
      return;
    }

    if (!municipalityId) {
      setFormError("Selecione um município no topo antes de cadastrar o animal.");
      return;
    }

    const ageMonths = animalForm.ageValue === "" ? null : Number(animalForm.ageValue) * (animalForm.ageUnit === "years" ? 12 : 1);
    if (ageMonths !== null && (!Number.isInteger(ageMonths) || ageMonths < 0 || ageMonths > 1200)) {
      setFormError("Informe uma idade aproximada válida.");
      return;
    }
    const chipError = microchipIssue(profile);
    if (chipError) { setFormError(chipError); return; }
    const payload = {
      animal_name: animalForm.name.trim(),
      species: animalForm.species,
      sex: animalForm.sex,
      ...(ageMonths !== null || recordedMonths !== null || !animal ? { age_months: ageMonths } : {}),
      description: animalForm.tone.trim(),
      municipalityId,
      photos: animalForm.photos,
      main_photo_index: animalForm.mainPhotoIndex || 0,
      photo_url: animalForm.photos[animalForm.mainPhotoIndex || 0] || animalForm.photos[0] || "",
      animalProfile: profile,
    };

    try {
      setIsSavingAnimal(true);
      const updated = editingAnimalId ? await api.updateAdoption(editingAnimalId, payload, municipalityId) : await api.createAdoption(payload);
      onSaved(updated, editingAnimalId);
    } catch (error) {
      setFormError(apiErrorMessage(error, "Não foi possível salvar o animal. Tente novamente."));
    } finally {
      setIsSavingAnimal(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      ref={editorLayer}
      data-managed-dialog=""
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeAnimalForm();
      }}
    >
      <Card as="form" className="adoption-form-modal" onSubmit={publishAnimal} role="dialog" aria-modal="true" aria-labelledby={editorTitle} aria-busy={isSavingAnimal}>
        <header className="modal-header">
          <div className="modal-header-text">
            <h2 id={editorTitle}>{editingAnimalId ? "Editar animal para adoção" : "Cadastrar animal para adoção"}</h2>
          </div>
          <CloseButton onClick={() => closeAnimalForm()} disabled={isSavingAnimal} />
        </header>
        <div className="adoption-editor-grid">
          <div className="adoption-photo-column">
            <input ref={photoInput} type="file" accept="image/*" multiple hidden onChange={handlePhotoChange} />
            <Button variant="outline" className="animal-photo-uploader" aria-label="Adicionar fotos do animal" onClick={() => photoInput.current?.click()}>
              {animalForm.photos.length > 0 ? (
                <img src={animalForm.photos[animalForm.mainPhotoIndex]} alt="Prévia principal do animal" />
              ) : (
                <span>
                  <UploadCloud size={28} aria-hidden="true" />
                  Fotos do animal
                </span>
              )}
            </Button>
            <small>Máximo: 5 imagens, 2 MB por imagem, 8 MB no total.</small>
            {animalForm.photos.length > 0 && (
              <div className="animal-photo-picker">
                {animalForm.photos.map((photo, index) => (
                  <div className="animal-photo-option" key={`${photo}-${index}`}>
                    <Card as="button"
                      className="tw:w-full tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent"
                      aria-label={`Usar foto ${index + 1} como principal`}
                      aria-pressed={animalForm.mainPhotoIndex === index}
                      onClick={() => updateAnimalForm("mainPhotoIndex", index)}
                    >
                      <img src={photo} alt="" />
                      <span>{animalForm.mainPhotoIndex === index ? "Principal" : "Usar principal"}</span>
                    </Card>
                    <Button variant="iconDanger" className="tw:absolute tw:right-1 tw:top-1" onClick={() => removeAnimalPhoto(index)} aria-label={`Excluir foto ${index + 1}`}>
                      <X size={14} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="adoption-editor-fields">
            <div className="animal-main-grid">
              <ConfigField label="Nome" value={animalForm.name} onChange={(value) => updateAnimalForm("name", value)} />
              <div className="tw:grid tw:gap-1">
                <label htmlFor={`${editorTitle}-age`} className="tw:text-sm">Idade aproximada</label>
                <div className="tw:flex tw:gap-2">
                  <Input id={`${editorTitle}-age`} type="number" min={0} step={1} max={animalForm.ageUnit === "years" ? 100 : 1200}
                    value={animalForm.ageValue} onChange={(event) => updateAnimalForm("ageValue", event.target.value)} />
                  <select aria-label="Unidade da idade" className={fieldControlStyle} value={animalForm.ageUnit} onChange={(event) => updateAnimalForm("ageUnit", event.target.value)}>
                    <option value="months">Meses</option><option value="years">Anos</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="animal-choice-grid">
              <div className={configFieldStyle}>
                <span aria-hidden="true">Espécie</span>
                <AdoptionChoiceGroup label="Espécie" value={animalForm.species}
                  choices={speciesOptions.filter(({ active }) => active !== false).map(({ name }) => ({ value: name, label: name }))}
                  onChange={(value) => { if (value !== animalForm.species) updateProfile("breedDescription", ""); updateAnimalForm("species", value); }} />
              </div>
              <div className={configFieldStyle}>
                <span aria-hidden="true">Sexo</span>
                <AdoptionChoiceGroup label="Sexo" value={animalForm.sex} choices={[{ value: "Femea", label: "Fêmea" }, { value: "Macho", label: "Macho" }]} onChange={(value) => updateAnimalForm("sex", value)} />
              </div>
            </div>
            <AnimalBreedChoice animal={animalProfile} onChange={updateProfile} />
            <AnimalBreedDescription animal={animalProfile} breedOptions={getBreedOptions(breeds, {
              speciesId: findSpeciesIdByName(speciesOptions, animalForm.species),
            })} onChange={updateProfile} />
            <ConfigField label="Cor da pelagem" value={profile.coat} onChange={(value) => updateProfile("coat", value)} />
            <RequestMicrochipField animal={profile} submitAttempted={Boolean(formError)} onChange={updateProfile}
              readOnly={Boolean(profile.confirmedMicrochip)} />
            <AnimalHealthFields animal={profile} onChange={updateProfile} />
            <label className={configFieldStyle}>
              <span>Descrição para a página pública</span>
              <textarea
                className={`${configTextareaStyle} tw:min-h-24 tw:resize-y`}
                value={animalForm.tone}
                placeholder="Temperamento, história, cuidados e perfil do adotante indicado"
                onChange={(event) => updateAnimalForm("tone", event.target.value)}
              />
            </label>
          </div>
        </div>
        {formError && <p className="form-error-msg" role="alert">{formError}</p>}
        <div className="form-actions">
          <Button variant="outline" onClick={() => closeAnimalForm()} disabled={isSavingAnimal}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSavingAnimal}>
            {isSavingAnimal ? "Salvando..." : editingAnimalId ? "Salvar alterações" : "Publicar na galeria"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
